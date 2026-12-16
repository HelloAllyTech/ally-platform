import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import { recipeEnabled } from './recipe-switch';
import {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_MODELS,
  EmbeddingModel,
  parseRecipe,
  Recipe,
} from './recipe.types';
import { updatedRows } from './updated-rows';

/** OpenAI's list price per 1M input tokens (micros), checked 16 Dec 2026; Costs bills the real one. */
export const EMBEDDING_PRICE_PER_1M_MICROS: Record<EmbeddingModel, number> = {
  'text-embedding-3-small': 20_000,
  'text-embedding-3-large': 130_000,
};

export interface RereadEstimate {
  model: EmbeddingModel;
  current: EmbeddingModel;
  documents: number;
  passages: number;
  tokens: number;
  /** About this much, once (micros). */
  costMicros: number;
  pricedOn: string;
  /** False: this bot can't be re-read (it searches the organisation's whole library). */
  allowed: boolean;
  reason: string | null;
}

/** The part of the indexer the re-read drives (`KbIngestService.reindexForModel`). */
export interface ModelIndexer {
  reindexForModel(
    documentId: string,
    model: string,
    chatbotId?: string,
  ): Promise<{ passages: number; failed: number }>;
}

/**
 * The models other than 3-small that read a document now, so the indexer writes every new or
 * edited passage there too (the mirror). Pure SQL, so the knowledge module needs no router import.
 * Empty while `MESH_RECIPE_ENABLED` is off.
 */
export async function embeddingMirrorsFor(
  manager: Pick<EntityManager, 'query'>,
  documentId: string,
): Promise<string[]> {
  if (!recipeEnabled()) return [];
  const rows: Array<{ model: string }> = await manager.query(
    `SELECT DISTINCT m.model FROM chatbots c,
            LATERAL (VALUES (c.recipe->'embedding'->>'model'),
                            (c.recipe->'embedding'->'pending'->>'model')) AS m(model)
      WHERE (c.recipe->'embedding'->'documents' ? $1
             OR (c.recipe->'embedding'->'pending' IS NOT NULL
                 AND EXISTS (SELECT 1 FROM chatbot_documents cd
                              WHERE cd.chatbot_id = c.id AND cd.document_id = $1::uuid)))
        AND m.model IS NOT NULL AND m.model <> $2`,
    [documentId, DEFAULT_EMBEDDING_MODEL],
  );
  return rows
    .map((r) => r.model)
    .filter((m) => (EMBEDDING_MODELS as readonly string[]).includes(m));
}

/**
 * A mirror write failed: every bot reading `documentId` with `model` reads 3-small again until the
 * document is re-read (its next run finds it missing and re-reads it).
 */
export async function markEmbeddingStale(
  manager: Pick<EntityManager, 'query'>,
  documentId: string,
  model: string,
): Promise<void> {
  await manager.query(
    `UPDATE chatbots
        SET recipe = jsonb_set(recipe, '{embedding,documents}',
              (recipe->'embedding'->'documents') - $1::text)
      WHERE recipe->'embedding'->>'model' = $2
        AND recipe->'embedding'->'documents' ? $1`,
    [documentId, model],
  );
}

/**
 * The embedding model a run reads knowledge with: the bot's own, only once every document it
 * reads has been re-read with it. Otherwise 3-small (always kept current) and the missing
 * documents to re-read. Pure.
 */
export function embeddingForRun(
  recipe: Recipe | null,
  documentIds: readonly string[],
): { model: EmbeddingModel | null; missing: string[] } {
  const embedding = recipe?.embedding;
  if (!embedding || embedding.model === DEFAULT_EMBEDDING_MODEL)
    return { model: null, missing: [] };
  const have = new Set(embedding.documents ?? []);
  const missing = documentIds.filter((id) => !have.has(id));
  return missing.length
    ? { model: null, missing }
    : { model: embedding.model, missing: [] };
}

/**
 * MESH3: reading a bot's knowledge with a different embedding model (decision 6: OpenAI 3-small or
 * 3-large, direct). 3-small passages are never touched: every document stays indexed with it, so
 * going back is instant and costs nothing. The re-read embeds each document the bot reads into the
 * model's own collection (ally-ai migration 012), the bot answering from 3-small meanwhile, then
 * flips `recipe.embedding`. New and edited passages reach it through the indexer's mirror; a document
 * added later is re-read on the bot's next run that finds it missing (and that run reads 3-small).
 *
 * The cost is shown before it starts (Ally admin and the builder's AI and cost block) and is the
 * bot's creator's indexing spend, as re-indexing is today (CR1).
 */
@Injectable()
export class KnowledgeRereadService {
  private readonly logger = LoggerService.getInstance(
    KnowledgeRereadService.name,
  );
  /** Documents being re-read now, per bot, so a run doesn't start a second copy. */
  private readonly syncing = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    private readonly moduleRef: ModuleRef,
  ) {}

  private async indexer(): Promise<ModelIndexer> {
    const { KbIngestService } =
      await import('src/knowledge-base/service/kb-ingest.service');
    return this.moduleRef.get(KbIngestService, { strict: false });
  }

  private async bot(chatbotId: string) {
    const rows: Array<{
      recipe: unknown;
      knowledge_source: string | null;
    }> = await this.dataSource.query(
      `SELECT recipe, knowledge_source FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  private async documentIds(chatbotId: string): Promise<string[]> {
    const rows: Array<{ document_id: string }> = await this.dataSource.query(
      `SELECT DISTINCT cd.document_id FROM chatbot_documents cd
         JOIN kb_documents d ON d.id = cd.document_id
        WHERE cd.chatbot_id = $1 AND d.archived_at IS NULL`,
      [chatbotId],
    );
    return rows.map((r) => r.document_id);
  }

  async estimate(
    chatbotId: string,
    model: EmbeddingModel,
  ): Promise<RereadEstimate> {
    if (!recipeEnabled()) throw new NotFoundException();
    if (!(EMBEDDING_MODELS as readonly string[]).includes(model)) {
      throw new BadRequestException({
        errorCode: 'model_not_allowed',
        message: 'That embedding model isn’t on Ally’s list.',
      });
    }
    const row = await this.bot(chatbotId);
    const current =
      parseRecipe(row.recipe).embedding?.model ?? DEFAULT_EMBEDDING_MODEL;
    const pricedOn = new Date().toISOString().slice(0, 10);
    const organisation = row.knowledge_source === 'organisation';
    const ids = organisation ? [] : await this.documentIds(chatbotId);
    const [sum] = ids.length
      ? await this.dataSource.query(
          `SELECT count(*)::int AS passages, coalesce(sum(token_count), 0)::int AS tokens
             FROM kb_document_chunks WHERE document_id = ANY($1::uuid[]) AND state = 'live'`,
          [ids],
        )
      : [{ passages: 0, tokens: 0 }];
    // Back to 3-small reads passages that are already there: nothing to pay.
    const costMicros =
      model === DEFAULT_EMBEDDING_MODEL
        ? 0
        : Math.ceil((sum.tokens * EMBEDDING_PRICE_PER_1M_MICROS[model]) / 1e6);
    return {
      model,
      current,
      documents: ids.length,
      passages: sum.passages,
      tokens: sum.tokens,
      costMicros,
      pricedOn,
      allowed: !organisation,
      reason: organisation ? 'organisation_library' : null,
    };
  }

  /**
   * Start the re-read (returns at once; `run` does the work). Back to 3-small is immediate.
   * Refused while one is running.
   */
  async start(
    chatbotId: string,
    model: EmbeddingModel,
  ): Promise<{ estimate: RereadEstimate; jobId: string | null }> {
    const estimate = await this.estimate(chatbotId, model);
    if (!estimate.allowed) {
      throw new BadRequestException({
        errorCode: 'organisation_library',
        message:
          'This bot searches the organisation’s whole library, so it reads with Ally’s model.',
      });
    }
    if (model === DEFAULT_EMBEDDING_MODEL) {
      await this.dataSource.query(
        `UPDATE chatbots SET recipe = recipe - 'embedding' WHERE id = $1`,
        [chatbotId],
      );
      this.settings.forget(chatbotId);
      return { estimate, jobId: null };
    }
    const jobId = randomUUID();
    const pending = {
      model,
      started_at: new Date().toISOString(),
      job_id: jobId,
      done: 0,
      total: estimate.documents,
    };
    const result: unknown = await this.dataSource.query(
      `UPDATE chatbots
          SET recipe = jsonb_set(
                jsonb_set(coalesce(recipe, '{}'::jsonb), '{v}', '1'::jsonb),
                '{embedding}',
                jsonb_build_object(
                  'model', coalesce(recipe->'embedding'->>'model', $2::text),
                  'documents', coalesce(recipe->'embedding'->'documents', '[]'::jsonb),
                  'pending', $3::jsonb))
        WHERE id = $1 AND (recipe->'embedding'->'pending') IS NULL
        RETURNING id`,
      [chatbotId, DEFAULT_EMBEDDING_MODEL, JSON.stringify(pending)],
    );
    if (!updatedRows(result)) {
      throw new ConflictException({
        errorCode: 'running',
        message: 'A re-read is already running for this bot.',
      });
    }
    void this.run(chatbotId, model, jobId).catch((error) =>
      this.logger.warn(
        `Re-read of ${chatbotId} with ${model} stopped: ${error instanceof Error ? error.message : 'unknown'}`,
      ),
    );
    return { estimate, jobId };
  }

  /** Every document, one at a time; progress on the recipe; the flip only if still this job. */
  async run(chatbotId: string, model: EmbeddingModel, jobId: string) {
    const ids = await this.documentIds(chatbotId);
    const indexer = await this.indexer();
    const read: string[] = [];
    let failed = 0;
    for (const id of ids) {
      const result = await indexer
        .reindexForModel(id, model, chatbotId)
        .catch(() => ({ passages: 0, failed: 1 }));
      if (result.failed) failed += 1;
      else read.push(id);
      await this.dataSource.query(
        `UPDATE chatbots
            SET recipe = jsonb_set(recipe, '{embedding,pending,done}', to_jsonb($3::int))
          WHERE id = $1 AND recipe->'embedding'->'pending'->>'job_id' = $2`,
        [chatbotId, jobId, read.length + failed],
      );
    }
    if (failed) {
      // Nothing flips: it keeps reading with what it read before.
      await this.dataSource.query(
        `UPDATE chatbots
            SET recipe = jsonb_set(recipe #- '{embedding,pending}', '{embedding,failed_at}',
                                   to_jsonb(now()::text))
          WHERE id = $1 AND recipe->'embedding'->'pending'->>'job_id' = $2`,
        [chatbotId, jobId],
      );
      return;
    }
    await this.dataSource.query(
      `UPDATE chatbots
          SET recipe = jsonb_set(recipe, '{embedding}',
                jsonb_build_object('model', $3::text, 'documents', $4::jsonb))
        WHERE id = $1 AND recipe->'embedding'->'pending'->>'job_id' = $2`,
      [chatbotId, jobId, model, JSON.stringify(read)],
    );
    this.settings.forget(chatbotId);
  }

  /**
   * A run found documents not yet read with the bot's model (added after the re-read): read them
   * in the background and add them, so a later run reads the bot's model again.
   */
  syncMissing(chatbotId: string, model: EmbeddingModel, missing: string[]) {
    const fresh = missing.filter(
      (id) => !this.syncing.has(`${chatbotId}:${id}`),
    );
    if (!fresh.length) return;
    for (const id of fresh) this.syncing.add(`${chatbotId}:${id}`);
    void (async () => {
      const indexer = await this.indexer();
      for (const id of fresh) {
        try {
          const result = await indexer.reindexForModel(id, model, chatbotId);
          if (result.failed) continue;
          await this.dataSource.query(
            `UPDATE chatbots
                SET recipe = jsonb_set(recipe, '{embedding,documents}',
                      (recipe->'embedding'->'documents') || to_jsonb($2::text))
              WHERE id = $1 AND recipe->'embedding'->>'model' = $3
                AND NOT (recipe->'embedding'->'documents' ? $2)`,
            [chatbotId, id, model],
          );
          this.settings.forget(chatbotId);
        } catch (error) {
          this.logger.warn(
            `Re-read of document ${id} for ${chatbotId} failed: ${error instanceof Error ? error.message : 'unknown'}`,
          );
        } finally {
          this.syncing.delete(`${chatbotId}:${id}`);
        }
      }
    })();
  }

  /** A mirror write failed: every bot reading this document with `model` reads 3-small until re-read. */
  markStale(documentId: string, model: string): Promise<void> {
    return markEmbeddingStale(this.dataSource.manager, documentId, model);
  }
}

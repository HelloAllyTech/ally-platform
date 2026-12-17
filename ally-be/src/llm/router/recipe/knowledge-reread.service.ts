import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { KbIngestService } from 'src/knowledge-base/service/kb-ingest.service';
import { LoggerService } from 'src/logger/logger.service';
import { ModelRouterSettingsService } from '../model-router-settings.service';
import { markEmbeddingStale } from './embedding-mirrors';
import {
  latestRereadJob,
  passageCount,
  REREAD_LEASE_MS,
  REREAD_SWEEP_MS,
  RereadFailure,
  RereadJobState,
  RereadJobView,
  rereadJob,
  sweepExpiredRereads,
} from './reread-jobs';
import { recipeEnabled } from './recipe-switch';
import { updatedRows } from './updated-rows';
import {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_MODELS,
  EmbeddingModel,
  parseRecipe,
} from './recipe.types';

/** OpenAI's list price per 1M input tokens (micros), checked 16 Dec 2026; Costs bills the real one. */
export const EMBEDDING_PRICE_PER_1M_MICROS: Record<EmbeddingModel, number> = {
  'text-embedding-3-small': 20_000,
  'text-embedding-3-large': 130_000,
};

export interface RereadEstimate {
  model: EmbeddingModel;
  current: EmbeddingModel;
  documents: number;
  /** Live passages: the same count the progress line counts (`passageCount`). */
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

/** The constraint that allows one queued-or-running re-read per bot. */
const ACTIVE_UNIQUE = 'uq_chatbot_reread_jobs_active';

/**
 * MESH3: reading a bot's knowledge with a different embedding model (decision 6: OpenAI 3-small or
 * 3-large, direct). 3-small passages are never touched: every document stays indexed with it, so
 * going back is instant and costs nothing. The re-read embeds each document the bot reads into the
 * model's own collection (ally-ai migration 012), the bot answering from 3-small meanwhile, then
 * flips `recipe.embedding`. New and edited passages reach it through the indexer's mirror; a document
 * added later is re-read on the bot's next run that finds it missing (and that run reads 3-small).
 *
 * MESH3-FX B: each re-read is a job (`chatbot_reread_jobs`, see `reread-jobs.ts`). Its worker holds
 * a lease and renews it; whatever way `run` ends, its `finally` writes the outcome; the sweeper
 * fails a job whose worker died. The 409, the progress and the mirror read the job.
 *
 * The cost is shown before it starts (Ally admin and the builder's AI and cost block) and is the
 * bot's creator's indexing spend, as re-indexing is today (CR1).
 */
@Injectable()
export class KnowledgeRereadService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = LoggerService.getInstance(
    KnowledgeRereadService.name,
  );
  /** Documents being re-read now, per bot, so a run doesn't start a second copy. */
  private readonly syncing = new Set<string>();
  private sweeper?: NodeJS.Timeout;
  /** The indexer, through `RecipeKnowledgeModule`'s import of the knowledge module. */
  private readonly indexer: ModelIndexer;

  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: ModelRouterSettingsService,
    indexer: KbIngestService,
  ) {
    this.indexer = indexer;
  }

  /** The sweeper: once at start-up (jobs a deploy or crash left running), then every minute. */
  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    void this.sweep();
    this.sweeper = setInterval(() => void this.sweep(), REREAD_SWEEP_MS);
    this.sweeper.unref();
  }

  onModuleDestroy(): void {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  /** Fail every job whose worker stopped renewing its lease. Never throws. */
  async sweep(): Promise<number> {
    try {
      const bots = await sweepExpiredRereads(this.dataSource.manager);
      for (const id of bots) this.settings.forget(id);
      if (bots.length) {
        this.logger.warn(
          `Re-read sweeper: ${bots.length} job(s) whose worker stopped were marked failed`,
        );
      }
      return bots.length;
    } catch (error) {
      this.logger.warn(
        `Re-read sweeper failed: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return 0;
    }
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

  /** The bot's latest re-read job (the builder's block and Ally admin show it). */
  latest(chatbotId: string): Promise<RereadJobView | null> {
    return latestRereadJob(this.dataSource.manager, chatbotId);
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
    const sum = await passageCount(this.dataSource.manager, ids);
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
   * Start the re-read (returns at once; `run` does the work). Back to 3-small is immediate and
   * cancels a re-read in progress. Refused (409) while one is queued or running.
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
      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE chatbot_reread_jobs
              SET state = 'cancelled', lease_expires_at = NULL, finished_at = now(),
                  updated_at = now()
            WHERE chatbot_id = $1 AND state IN ('queued', 'running')`,
          [chatbotId],
        );
        await manager.query(
          `UPDATE chatbots SET recipe = recipe - 'embedding' WHERE id = $1`,
          [chatbotId],
        );
      });
      this.settings.forget(chatbotId);
      return { estimate, jobId: null };
    }
    let jobId: string;
    try {
      const rows: Array<{ id: string }> = await this.dataSource.query(
        `INSERT INTO chatbot_reread_jobs (chatbot_id, model, state, passages_total)
         VALUES ($1, $2, 'queued', $3) RETURNING id`,
        [chatbotId, model, estimate.passages],
      );
      jobId = rows[0].id;
    } catch (error) {
      if (
        (
          error as {
            constraint?: string;
            driverError?: { constraint?: string };
          }
        )?.driverError?.constraint === ACTIVE_UNIQUE ||
        (error as { constraint?: string })?.constraint === ACTIVE_UNIQUE
      ) {
        throw new ConflictException({
          errorCode: 'running',
          message: 'A re-read is already running for this bot.',
        });
      }
      throw error;
    }
    this.settings.forget(chatbotId);
    // `run` writes its own outcome in `finally`; this catch only keeps an unexpected throw from
    // being unhandled.
    void this.run(chatbotId, model, jobId).catch((error) =>
      this.logger.warn(
        `Re-read ${jobId} of ${chatbotId} threw after recording its outcome: ${error instanceof Error ? error.message : 'unknown'}`,
      ),
    );
    return { estimate, jobId };
  }

  /**
   * Every document, one at a time. Claims the job (queued → running) with a lease it renews while it
   * works; progress is the live passages of the documents done, counted as the estimate counts them.
   * The flip to the new model and `succeeded` are one transaction. Any other exit (a document that
   * failed, an error anywhere, including before the loop) is written as `failed` with its reason in
   * `finally`; a job cancelled meanwhile stays cancelled.
   */
  async run(
    chatbotId: string,
    model: EmbeddingModel,
    jobId: string,
  ): Promise<RereadJobState> {
    let outcome: { state: RereadJobState; reason: RereadFailure | null } = {
      state: 'failed',
      reason: 'error',
    };
    const renew = () =>
      this.dataSource
        .query(
          `UPDATE chatbot_reread_jobs
              SET lease_expires_at = now() + make_interval(secs => $2::double precision),
                  updated_at = now()
            WHERE id = $1 AND state = 'running'`,
          [jobId, REREAD_LEASE_MS / 1000],
        )
        .catch(() => undefined);
    const lease = setInterval(
      () => void renew(),
      Math.floor(REREAD_LEASE_MS / 3),
    );
    lease.unref();
    try {
      const claimed: unknown = await this.dataSource.query(
        `UPDATE chatbot_reread_jobs
            SET state = 'running', started_at = now(), updated_at = now(),
                lease_expires_at = now() + make_interval(secs => $2::double precision)
          WHERE id = $1 AND state = 'queued'
          RETURNING id`,
        [jobId, REREAD_LEASE_MS / 1000],
      );
      if (!updatedRows(claimed)) {
        outcome = { state: 'cancelled', reason: null };
        return outcome.state;
      }
      const ids = await this.documentIds(chatbotId);
      const total = await passageCount(this.dataSource.manager, ids);
      await this.dataSource.query(
        `UPDATE chatbot_reread_jobs SET passages_total = $2, updated_at = now() WHERE id = $1`,
        [jobId, total.passages],
      );
      const read: string[] = [];
      const done: string[] = [];
      let failed = 0;
      for (const id of ids) {
        const job = await rereadJob(this.dataSource.manager, jobId);
        if (job?.state !== 'running') {
          outcome = { state: job?.state ?? 'cancelled', reason: null };
          return outcome.state;
        }
        const result = await this.indexer
          .reindexForModel(id, model, chatbotId)
          .catch(() => ({ passages: 0, failed: 1 }));
        if (result.failed) failed += 1;
        else read.push(id);
        done.push(id);
        const progress = await passageCount(this.dataSource.manager, done);
        await this.dataSource.query(
          `UPDATE chatbot_reread_jobs
              SET passages_done = $2, documents_read = $3::jsonb, updated_at = now(),
                  lease_expires_at = now() + make_interval(secs => $4::double precision)
            WHERE id = $1 AND state = 'running'`,
          [
            jobId,
            progress.passages,
            JSON.stringify(read),
            REREAD_LEASE_MS / 1000,
          ],
        );
      }
      if (failed) {
        // Nothing flips: it keeps reading with what it read before.
        outcome = { state: 'failed', reason: 'documents_failed' };
        return outcome.state;
      }
      const flipped = await this.dataSource.transaction(async (manager) => {
        const finished: unknown = await manager.query(
          `UPDATE chatbot_reread_jobs
              SET state = 'succeeded', lease_expires_at = NULL, finished_at = now(),
                  updated_at = now()
            WHERE id = $1 AND state = 'running'
            RETURNING id`,
          [jobId],
        );
        if (!updatedRows(finished)) return false;
        await manager.query(
          `UPDATE chatbots
              SET recipe = jsonb_set(
                    jsonb_set(coalesce(recipe, '{}'::jsonb), '{v}', '1'::jsonb),
                    '{embedding}',
                    jsonb_build_object('model', $2::text, 'documents', $3::jsonb))
            WHERE id = $1`,
          [chatbotId, model, JSON.stringify(read)],
        );
        return true;
      });
      outcome = flipped
        ? { state: 'succeeded', reason: null }
        : { state: 'cancelled', reason: null };
      return outcome.state;
    } catch (error) {
      this.logger.warn(
        `Re-read ${jobId} of ${chatbotId} with ${model} stopped: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      outcome = { state: 'failed', reason: 'error' };
      return outcome.state;
    } finally {
      clearInterval(lease);
      if (outcome.state === 'failed') {
        await this.dataSource
          .query(
            `UPDATE chatbot_reread_jobs
                SET state = 'failed', failure_reason = $2, lease_expires_at = NULL,
                    finished_at = now(), updated_at = now()
              WHERE id = $1 AND state IN ('queued', 'running')`,
            [jobId, outcome.reason ?? 'error'],
          )
          .catch((error) =>
            // The sweeper fails it when the lease runs out.
            this.logger.warn(
              `Re-read ${jobId}: couldn't record its failure (${error instanceof Error ? error.message : 'unknown'})`,
            ),
          );
      }
      this.settings.forget(chatbotId);
    }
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
      for (const id of fresh) {
        try {
          const result = await this.indexer.reindexForModel(
            id,
            model,
            chatbotId,
          );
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

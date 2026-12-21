import { EntityManager } from 'typeorm';
import { recipeEnabled } from './recipe-switch';
import {
  DEFAULT_EMBEDDING_MODEL,
  EMBEDDING_MODELS,
  EmbeddingModel,
  Recipe,
} from './recipe.types';

/*
 * MESH3-FX A: the embedding helpers the indexer (kb-ingest), the agent runner and the re-read all
 * use. They lived in knowledge-reread.service.ts, which needs KbIngestService while kb-ingest needed
 * them back: a file cycle that the re-read dodged with a dynamic `import('src/…')`, which `nest build`
 * never rewrites, so it failed under `node dist/main`. Here they import nothing from either side.
 */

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
  // MESH3-FX B: a re-read in progress is a queued or running job (`chatbot_reread_jobs`), never a
  // marker in the recipe, so a re-read that died stops the mirror as soon as the sweeper fails it.
  const rows: Array<{ model: string }> = await manager.query(
    `SELECT DISTINCT m.model FROM (
        SELECT c.recipe->'embedding'->>'model' AS model FROM chatbots c
         WHERE c.recipe->'embedding'->'documents' ? $1
        UNION
        SELECT j.model FROM chatbot_reread_jobs j
          JOIN chatbot_documents cd ON cd.chatbot_id = j.chatbot_id AND cd.document_id = $1::uuid
         WHERE j.state IN ('queued', 'running')
      ) m
      WHERE m.model IS NOT NULL AND m.model <> $2`,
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

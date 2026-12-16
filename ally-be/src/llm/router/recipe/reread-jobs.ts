import { EntityManager } from 'typeorm';

/**
 * MESH3-FX B: a re-read is a row in `chatbot_reread_jobs` (migration `MeshRereadJobs`), never a
 * marker in the recipe. Pure SQL, so the indexer's mirror, the builder's view and the re-read
 * service read the same record without importing each other.
 */

export type RereadJobState =
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled';

/** Why a re-read stopped. A code for the screen; the error's own text stays in the log. */
export type RereadFailure =
  | 'documents_failed'
  | 'lease_expired'
  | 'error'
  | 'interrupted';

export const ACTIVE_REREAD_STATES: readonly RereadJobState[] = [
  'queued',
  'running',
];

/** How long a running job's claim lasts without a renewal. The worker renews it every third. */
export const REREAD_LEASE_MS = 2 * 60_000;
/** How often the sweeper looks for jobs whose worker died. */
export const REREAD_SWEEP_MS = 60_000;

export interface RereadJobView {
  id: string;
  model: string;
  state: RereadJobState;
  /** Live passages read so far and in all (the estimate's count). */
  done: number;
  total: number;
  failureReason: RereadFailure | null;
  startedAt: string | null;
  finishedAt: string | null;
}

type Query = Pick<EntityManager, 'query'>;

/** TypeORM answers an UPDATE … RETURNING with `[rows, count]`, a SELECT with rows. */
function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result) && Array.isArray(result[0]))
    return result[0] as T[];
  return (result as T[]) ?? [];
}

/**
 * The live passages (and their tokens) in these documents: the one count behind both the estimate
 * ("re-read N passages") and the progress ("N of M passages").
 */
export async function passageCount(
  manager: Query,
  documentIds: readonly string[],
): Promise<{ passages: number; tokens: number }> {
  if (!documentIds.length) return { passages: 0, tokens: 0 };
  const [row] = rowsOf<{ passages: number; tokens: number }>(
    await manager.query(
      `SELECT count(*)::int AS passages, coalesce(sum(token_count), 0)::int AS tokens
         FROM kb_document_chunks WHERE document_id = ANY($1::uuid[]) AND state = 'live'`,
      [documentIds],
    ),
  );
  return { passages: row?.passages ?? 0, tokens: row?.tokens ?? 0 };
}

const VIEW_COLUMNS = `id, model, state, passages_done AS done, passages_total AS total,
  failure_reason AS "failureReason", started_at AS "startedAt", finished_at AS "finishedAt"`;

function toView(
  row: Record<string, unknown> | undefined,
): RereadJobView | null {
  if (!row) return null;
  const at = (v: unknown) =>
    v instanceof Date ? v.toISOString() : typeof v === 'string' ? v : null;
  return {
    id: String(row.id),
    model: String(row.model),
    state: row.state as RereadJobState,
    done: Number(row.done ?? 0),
    total: Number(row.total ?? 0),
    failureReason: (row.failureReason as RereadFailure | null) ?? null,
    startedAt: at(row.startedAt),
    finishedAt: at(row.finishedAt),
  };
}

/** The bot's latest re-read, whatever its state; null when it never had one. */
export async function latestRereadJob(
  manager: Query,
  chatbotId: string,
): Promise<RereadJobView | null> {
  const rows = rowsOf<Record<string, unknown>>(
    await manager.query(
      `SELECT ${VIEW_COLUMNS} FROM chatbot_reread_jobs
        WHERE chatbot_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [chatbotId],
    ),
  );
  return toView(rows[0]);
}

export async function rereadJob(
  manager: Query,
  jobId: string,
): Promise<RereadJobView | null> {
  const rows = rowsOf<Record<string, unknown>>(
    await manager.query(
      `SELECT ${VIEW_COLUMNS} FROM chatbot_reread_jobs WHERE id = $1`,
      [jobId],
    ),
  );
  return toView(rows[0]);
}

/**
 * Fail every running job whose lease ran out (its worker died: a deploy, a crash, a kill), and every
 * queued job never claimed within a lease. Returns the bots whose job it failed.
 */
export async function sweepExpiredRereads(manager: Query): Promise<string[]> {
  const rows = rowsOf<{ chatbot_id: string }>(
    await manager.query(
      `UPDATE chatbot_reread_jobs
          SET state = 'failed', failure_reason = 'lease_expired', lease_expires_at = NULL,
              finished_at = now(), updated_at = now()
        WHERE (state = 'running' AND lease_expires_at < now())
           OR (state = 'queued' AND created_at < now() - make_interval(secs => $1::double precision))
        RETURNING chatbot_id`,
      [REREAD_LEASE_MS / 1000],
    ),
  );
  return rows.map((r) => r.chatbot_id);
}

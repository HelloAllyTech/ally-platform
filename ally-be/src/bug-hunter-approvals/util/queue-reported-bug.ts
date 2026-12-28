import { BUG_HUNTER_V2_APPS } from '../dto/board.dto';

export interface ReportedBug {
  opportunityId: string;
  description: string;
  repo?: string | null;
  reporterUserId?: number | null;
  /** When it was reported, for one brought in later (now when left out). */
  reportedAt?: Date | null;
}

/**
 * Puts a filed bug report in Bug Hunter's queue. True when the row is new, false when the queue
 * already had it: one report is never queued twice.
 */
export async function queueReportedBug(
  db: { query: (sql: string, params: unknown[]) => Promise<unknown> },
  input: ReportedBug,
): Promise<boolean> {
  const app = (BUG_HUNTER_V2_APPS as readonly string[]).includes(
    input.repo ?? '',
  )
    ? input.repo
    : null;
  const title =
    input.description.trim().split('\n')[0].slice(0, 200) || 'Reported bug';
  const rows = await db.query(
    `INSERT INTO bughunter.bugs
           (source, signal_key, app, title, description, payload, reported_by, created_at)
         VALUES ('reported', $1, $2, $3, $4, $5, 'user', COALESCE($6::timestamptz, now()))
         ON CONFLICT (signal_key) DO NOTHING
         RETURNING id`,
    [
      `reported:${input.opportunityId}`,
      app,
      title,
      input.description.slice(0, 20000),
      JSON.stringify({
        ref: input.opportunityId,
        ...(input.reporterUserId != null
          ? { reporterUserId: input.reporterUserId }
          : {}),
      }),
      input.reportedAt ?? null,
    ],
  );
  return Array.isArray(rows) && rows.length > 0;
}

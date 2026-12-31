import {
  DEFAULT_JUDGE_LANGUAGE,
  JUDGE_MAX_ATTEMPTS,
  JUDGE_RETRY_AFTER_MINUTES,
  JudgeAttemptFamily,
} from '../constants/judge-scheduling.constants';

/**
 * How a SCHEDULED judge run narrows its selection. Admin-triggered backfills
 * (the analytics controller's `.../backfill` endpoints) pass none of this, and
 * that is deliberate — see `honourAttemptLedger`.
 */
export interface ScheduledSelection {
  /**
   * Skip subjects the attempt ledger has given up on (JUDGE_MAX_ATTEMPTS) or
   * is still backing off (JUDGE_RETRY_AFTER_MINUTES).
   *
   * Only the 30-minute catch-ups and the backlog drainer set it. A manual
   * backfill leaves it off, so an operator can recover subjects that hit the
   * cap during a provider outage just by re-running the backfill — a success
   * then clears their ledger rows. Failures on a manual run are still
   * recorded: they cost the same.
   */
  honourAttemptLedger?: boolean;
  /**
   * Leave sessions created within the last N hours alone, because a live
   * catch-up owns them. See CATCHUP_HANDOFF_MARGIN_HOURS.
   */
  excludeCreatedWithinHours?: number | null;
  /**
   * Judge only this share of sessions. Every scheduled path of a family must
   * pass the same value: a session one path samples out reads as unjudged, so
   * another path without it would judge it anyway.
   */
  sample?: JudgeSample | null;
}

export interface JudgeSample {
  /** 0-100. */
  percent: number;
  /**
   * Sample a language only when it had at least this many sessions the
   * calendar month before; otherwise judge all of it. Omitted: every language
   * is sampled.
   */
  minMonthlySessions?: number;
}

/**
 * Predicate that keeps a stable sample of sessions.
 *
 * The draw hashes the session id, so a session is in or out for good: the same
 * answer on every tick, on every replica, in every judge, and a higher percent
 * keeps everyone a lower one kept.
 *
 * `languageAlias` is the calling query's LEFT JOIN on `languages`. A session
 * that names no language counts as the platform's default, whatever the caller
 * reports it as, so the judges agree on who is in.
 */
export function judgeSampleGate(
  sample: JudgeSample,
  alias: string,
  languageAlias: string,
  p: (v: unknown) => string,
): string {
  const drawn = `mod(('x' || substr(md5(${alias}.id::text), 1, 8))::bit(32)::bigint, 100) < ${p(sample.percent)}`;
  if (sample.minMonthlySessions == null) return drawn;
  const fallback = `'${DEFAULT_JUDGE_LANGUAGE}'`;
  return `(${drawn}
           OR (COALESCE(${languageAlias}.value, ${fallback}), date_trunc('month', ${alias}."createdAt")) NOT IN (
             SELECT COALESCE(vl.value, ${fallback}),
                    date_trunc('month', v."createdAt") + interval '1 month'
               FROM scenario_sessions v
               LEFT JOIN languages vl
                 ON vl.id = NULLIF(v.metadata->>'languageId', '')::int
              WHERE v."roomId" NOT LIKE 'preview-%'
              GROUP BY 1, 2
             HAVING count(*) >= ${p(sample.minMonthlySessions)}))`;
}

/**
 * `NOT EXISTS` fragment that drops subjects the ledger says not to try yet:
 * attempts exhausted, or the last failure too recent to retry.
 *
 * `subjectExpr` is the uuid the family's ledger rows are keyed by — the
 * session id, or the recall selection id for the per-turn family. `p` is the
 * caller's positional-parameter helper, so the fragment numbers its own
 * placeholders in line with the rest of the query.
 *
 * Probed through the unique (family, subjectId) index, so it costs one index
 * lookup per candidate.
 */
export function judgeAttemptGate(
  family: JudgeAttemptFamily,
  subjectExpr: string,
  p: (v: unknown) => string,
): string {
  return `NOT EXISTS (
             SELECT 1 FROM judge_attempts ja
              WHERE ja.family = ${p(family)}
                AND ja."subjectId" = ${subjectExpr}
                AND (ja.attempts >= ${p(JUDGE_MAX_ATTEMPTS)}
                     OR ja."lastAttemptAt" > now() - make_interval(mins => ${p(
                       JUDGE_RETRY_AFTER_MINUTES,
                     )})))`;
}

/**
 * A short, PHI-free label for why a judge call failed — what the ledger
 * stores in `lastError`.
 *
 * Built from the error's SHAPE, never its message. Most messages are harmless
 * ("timeout of 600000ms exceeded"), but a driver error can echo the value it
 * rejected, and that value can be transcript text or a model's quote of it.
 * The full message still goes to the service log line that already records
 * each failure; the table only needs enough to group failures by cause.
 */
export function describeJudgeFailure(e: unknown): string {
  const err = (e ?? {}) as {
    isAxiosError?: boolean;
    code?: unknown;
    name?: unknown;
    response?: { status?: unknown };
    driverError?: { code?: unknown };
  };
  const code = typeof err.code === 'string' ? err.code : undefined;
  if (err.isAxiosError) {
    const status = err.response?.status;
    if (typeof status === 'number') return `http ${status}`;
    if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
      return `timeout (${code})`;
    }
    return `network ${code ?? 'error'}`;
  }
  const name = typeof err.name === 'string' && err.name ? err.name : 'Error';
  // Postgres SQLSTATE (e.g. 23505) — a code, never data.
  const sqlState =
    typeof err.driverError?.code === 'string' ? err.driverError.code : code;
  return (sqlState ? `${name} ${sqlState}` : name).slice(0, 120);
}

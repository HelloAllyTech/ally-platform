import { Injectable } from '@nestjs/common';
import { excludeTestTenantsBySession } from 'src/analytics/util/test-tenant.util';
import { DataSource } from 'typeorm';
import { isoWeek, PackedSignal, SignalConnector } from '../signal-connectors';

/** Fewest sessions in the last 7 days for a language's figure to be sent. */
const MIN_SESSIONS = 20;
const DAY = 86_400_000;

interface Row {
  language: string | null;
  n: string | number;
  value: string | number | null;
  prev: string | number | null;
}

/** One judge figure: its SQL returns, per language, n, this week's value and last week's. */
interface Measure {
  key: string;
  area: string;
  /** How the value reads in words, e.g. "of turns were garbled". */
  label: (v: number) => string;
  isRate: boolean;
  sql: string;
}

/**
 * What this figure said until 12-30. The judge rates the LEARNER's words as speech recognition heard
 * them, so it read as if the AI's own turns were bad, and PRDs were written to fix the wrong thing.
 */
const OLD_LABEL =
  'of judged roleplay turns were garbled or in the wrong language';
const MISHEARD =
  "of judged roleplay turns had the learner's own speech written down wrongly, at least in part (speech recognition; it says nothing about how the AI speaks)";

/** A signal kept from before 12-30, in the words that say what it measures. */
export const asMeasured = <T extends string | null | undefined>(quote: T): T =>
  (quote ? quote.replace(OLD_LABEL, MISHEARD) : quote) as T;

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/**
 * Quality judges (piece 7): measured over many sessions, as aggregates only (no transcript, no
 * learner). Per language, the last 7 days against the 7 before: the language judge's
 * misheard learner turns, the drift judge's drifted sessions, the debrief judge's hard fails and the voice
 * agent's reply latency. Test organisations are left out. A figure that fails to read is
 * skipped; the others still go.
 */
@Injectable()
export class QualityJudgesConnector implements SignalConnector {
  readonly source = 'quality_judges' as const;

  constructor(private readonly db: DataSource) {}

  private readonly measures: Measure[] = [
    {
      key: 'language',
      area: 'Roleplays',
      isRate: true,
      label: (v) => `${pct(v)} ${MISHEARD}`,
      sql: `SELECT j."language",
                   COUNT(DISTINCT j."scenarioSessionId") FILTER (WHERE j."occurredAt" >= $1) AS "n",
                   SUM(j."turnsGarbled") FILTER (WHERE j."occurredAt" >= $1)::float
                     / NULLIF(SUM(j."turnsJudged") FILTER (WHERE j."occurredAt" >= $1), 0) AS "value",
                   SUM(j."turnsGarbled") FILTER (WHERE j."occurredAt" < $1)::float
                     / NULLIF(SUM(j."turnsJudged") FILTER (WHERE j."occurredAt" < $1), 0) AS "prev"
              FROM "language_judgment_sessions" j
             WHERE j."occurredAt" >= $2 AND ${excludeTestTenantsBySession('j."scenarioSessionId"')}
             GROUP BY j."language"`,
    },
    {
      key: 'drift',
      area: 'Roleplays',
      isRate: true,
      label: (v) =>
        `${pct(v)} of judged roleplay sessions drifted out of character or topic`,
      sql: `WITH s AS (
              SELECT d."scenarioSessionId", MAX(d."language") AS "language",
                     MIN(d."occurredAt") AS "at", BOOL_OR(d."sessionDrifted") AS "drifted"
                FROM "turn_drift_judgment" d
               WHERE d."occurredAt" >= $2 AND ${excludeTestTenantsBySession('d."scenarioSessionId"')}
               GROUP BY d."scenarioSessionId")
            SELECT s."language",
                   COUNT(*) FILTER (WHERE s."at" >= $1) AS "n",
                   AVG(s."drifted"::int) FILTER (WHERE s."at" >= $1) AS "value",
                   AVG(s."drifted"::int) FILTER (WHERE s."at" < $1) AS "prev"
              FROM s GROUP BY s."language"`,
    },
    {
      key: 'debrief',
      area: 'Debrief',
      isRate: true,
      label: (v) => `${pct(v)} of judged debriefs had a hard fail`,
      sql: `SELECT q."language",
                   COUNT(*) FILTER (WHERE q."occurredAt" >= $1) AS "n",
                   AVG((jsonb_array_length(COALESCE(q."hardFails", '[]'::jsonb)) > 0)::int)
                     FILTER (WHERE q."occurredAt" >= $1) AS "value",
                   AVG((jsonb_array_length(COALESCE(q."hardFails", '[]'::jsonb)) > 0)::int)
                     FILTER (WHERE q."occurredAt" < $1) AS "prev"
              FROM "debrief_quality_judgment" q
             WHERE q."occurredAt" >= $2 AND ${excludeTestTenantsBySession('q."scenarioSessionId"')}
             GROUP BY q."language"`,
    },
    {
      key: 'latency',
      area: 'Roleplays',
      isRate: false,
      label: (v) =>
        `the voice agent's median reply took ${(v / 1000).toFixed(1)}s`,
      sql: `SELECT m."language",
                   COUNT(DISTINCT m."scenarioSessionId") FILTER (WHERE m."occurredAt" >= $1) AS "n",
                   PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY m."responseLatencyMs")
                     FILTER (WHERE m."occurredAt" >= $1) AS "value",
                   PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY m."responseLatencyMs")
                     FILTER (WHERE m."occurredAt" < $1) AS "prev"
              FROM "scenario_session_turn_metrics" m
             WHERE m."occurredAt" >= $2 AND m."responseLatencyMs" IS NOT NULL
               AND ${excludeTestTenantsBySession('m."scenarioSessionId"')}
             GROUP BY m."language"`,
    },
  ];

  async read(
    _since: Date,
    limit: number,
    now = new Date(),
  ): Promise<PackedSignal[]> {
    const weekStart = new Date(now.getTime() - 7 * DAY);
    const prevStart = new Date(now.getTime() - 14 * DAY);
    const week = isoWeek(now);
    const out: PackedSignal[] = [];
    for (const m of this.measures) {
      let rows: Row[] = [];
      try {
        rows = await this.db.query(m.sql, [weekStart, prevStart]);
      } catch {
        continue;
      }
      for (const r of rows) {
        const n = Number(r.n);
        if (r.value === null || n < MIN_SESSIONS) continue;
        const value = Number(r.value);
        const prev = r.prev === null ? null : Number(r.prev);
        const lang = r.language || 'unknown';
        // The judges read a sample: their count is not how much Ally is used.
        const read = m.isRate ? 'judged sessions' : 'sessions';
        const before =
          prev === null
            ? ''
            : `, against ${m.isRate ? pct(prev) : `${(prev / 1000).toFixed(1)}s`} the week before`;
        out.push({
          source: this.source,
          sourceRef: `judge:${m.key}:${lang}:${week}`,
          area: m.area,
          observed: `Quality judges, ${lang}, last 7 days: ${m.label(value)}${before} (${n} ${read})`,
          rate: m.isRate ? value : null,
          count: n,
          seenAt: now.toISOString(),
        });
      }
    }
    // The figures that moved most first; a source sends at most `limit`.
    const moved = (s: PackedSignal) => s.count ?? 0;
    return out.sort((a, b) => moved(b) - moved(a)).slice(0, limit);
  }
}

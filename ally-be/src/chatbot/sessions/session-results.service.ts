import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { LoggerService } from '../../logger/logger.service';
import { OPT_IN_SWITCHES, optInSwitchOn } from '../safety/switches';
import type { SessionEvent } from './session-progress';

/** The metrics `chatbot_session_results.metric` may hold (its CHECK constraint lists the same). */
export const SESSION_RESULT_METRICS = [
  'started',
  'reached',
  'finished',
  'stopped',
  'rating_before',
  'rating_after',
  'rating_change',
  'asked_help',
] as const;

/** Results are shown only from this many started sessions (S9), so no count points to a person. */
export const MIN_SESSIONS_SHOWN = 10;

export interface SessionResultsSummary {
  /** Too few sessions to show anything yet: only `started` is set. */
  hidden: boolean;
  started: number;
  finished?: number;
  stopped?: number;
  /** Shown where to get help during a session. */
  askedHelp?: number;
  /** How many reached each waiting step, by step id, in the script's order when known. */
  reached?: Record<string, number>;
  /** Average "before" and "after" ratings, and the average change, of those who gave both. */
  ratings?: {
    before: number | null;
    after: number | null;
    change: number | null;
    pairs: number;
  };
  /** Always shown beside the numbers. */
  label: string;
}

export const RESULTS_LABEL =
  'Change during the session, not proof that it worked.';

/**
 * SS1 S9: anonymous session results. One row per assistant, session, day, metric and bucket, with
 * a count: no conversation, contact or message id, so no count can be traced to a person. Written
 * only with `ASSISTANT_SESSION_RESULTS_ENABLED` on; a failure never touches the reply.
 */
@Injectable()
export class SessionResultsService {
  private readonly logger = LoggerService.getInstance(
    SessionResultsService.name,
  );

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService,
  ) {}

  enabled(): boolean {
    return optInSwitchOn(this.config, OPT_IN_SWITCHES.sessionResults);
  }

  async record(
    chatbotId: string,
    sessionKey: string,
    events: SessionEvent[],
    now: Date = new Date(),
  ): Promise<void> {
    if (!events.length || !this.enabled()) return;
    const day = now.toISOString().slice(0, 10);
    try {
      for (const event of events) {
        await this.dataSource.query(
          `INSERT INTO chatbot_session_results
             (chatbot_id, session_key, day, metric, bucket, count, updated_at)
           VALUES ($1, $2, $3, $4, $5, 1, now())
           ON CONFLICT (chatbot_id, session_key, day, metric, bucket)
           DO UPDATE SET count = chatbot_session_results.count + 1, updated_at = now()`,
          [
            chatbotId,
            sessionKey.slice(0, 64),
            day,
            event.metric,
            ('bucket' in event ? event.bucket : '').slice(0, 64),
          ],
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not record session results for chatbot ${chatbotId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  /** The Scorecard's numbers for one session over the last `days`; hidden under 10 sessions. */
  async summary(
    chatbotId: string,
    sessionKey: string,
    stepOrder: string[] = [],
    days = 90,
  ): Promise<SessionResultsSummary> {
    const rows: { metric: string; bucket: string; count: string }[] =
      await this.dataSource.query(
        `SELECT metric, bucket, SUM(count)::text AS count
           FROM chatbot_session_results
          WHERE chatbot_id = $1 AND session_key = $2
            AND day >= (CURRENT_DATE - $3::int)
          GROUP BY metric, bucket`,
        [chatbotId, sessionKey, days],
      );
    return summarise(rows, stepOrder);
  }
}

/** Pure: the summary from the grouped counts. */
export function summarise(
  rows: { metric: string; bucket: string; count: string | number }[],
  stepOrder: string[] = [],
): SessionResultsSummary {
  const total = (metric: string) =>
    rows
      .filter((r) => r.metric === metric)
      .reduce((sum, r) => sum + Number(r.count), 0);
  const started = total('started');
  if (started < MIN_SESSIONS_SHOWN) {
    return { hidden: true, started, label: RESULTS_LABEL };
  }
  const mean = (metric: string): { value: number | null; n: number } => {
    const values = rows.filter((r) => r.metric === metric);
    const n = values.reduce((s, r) => s + Number(r.count), 0);
    if (!n) return { value: null, n: 0 };
    const sum = values.reduce(
      (s, r) => s + Number(r.bucket) * Number(r.count),
      0,
    );
    return { value: Math.round((sum / n) * 10) / 10, n };
  };
  const reached: Record<string, number> = {};
  const order = [
    ...stepOrder,
    ...rows
      .filter((r) => r.metric === 'reached' && !stepOrder.includes(r.bucket))
      .map((r) => r.bucket),
  ];
  for (const step of order) {
    const n = rows
      .filter((r) => r.metric === 'reached' && r.bucket === step)
      .reduce((s, r) => s + Number(r.count), 0);
    if (n) reached[step] = n;
  }
  const change = mean('rating_change');
  return {
    hidden: false,
    started,
    finished: total('finished'),
    stopped: total('stopped'),
    askedHelp: total('asked_help'),
    reached,
    ratings: {
      before: mean('rating_before').value,
      after: mean('rating_after').value,
      change: change.value,
      pairs: change.n,
    },
    label: RESULTS_LABEL,
  };
}

import { Injectable } from '@nestjs/common';
import { computeServiceCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { DataSource } from 'typeorm';
import { isoWeek, PackedSignal, SignalConnector } from '../signal-connectors';

const DAY = 86_400_000;
/** A job is sent only when one of the two weeks cost at least this. */
const MIN_USD = 5;
/** ...and it moved by at least this share, or it is one of the biggest. */
const MIN_CHANGE = 0.3;
const BIGGEST = 3;

interface UsageRow {
  task: string | null;
  service: string | null;
  provider: string;
  model: string;
  recent: boolean;
  prompt: string;
  completion: string;
  total: string;
  cached: string;
  audio: string;
  chars: string;
}

/**
 * What each AI job costs to run (12-30, from the PM Agent's cost lane): the last 7 days against the
 * 7 before, priced as the PM Agent priced it. The three biggest are always sent, and any other that
 * moved sharply. Totals only: `llm_usage` holds no text. A job with a call no price is known for is
 * marked "at least".
 */
@Injectable()
export class AiCostsConnector implements SignalConnector {
  readonly source = 'ai_costs' as const;

  constructor(private readonly db: DataSource) {}

  async read(
    _since: Date,
    limit: number,
    now = new Date(),
  ): Promise<PackedSignal[]> {
    const weekStart = new Date(now.getTime() - 7 * DAY);
    const rows: UsageRow[] = await this.db.query(
      `SELECT u."task", u."service", u."provider", u."model",
              (u."occurredAt" >= $2) AS "recent",
              COALESCE(SUM(u."promptTokens"), 0) AS "prompt",
              COALESCE(SUM(u."completionTokens"), 0) AS "completion",
              COALESCE(SUM(u."totalTokens"), 0) AS "total",
              COALESCE(SUM(u."cachedTokens"), 0) AS "cached",
              COALESCE(SUM(u."audioMs"), 0) AS "audio",
              COALESCE(SUM(u."characters"), 0) AS "chars"
         FROM "llm_usage" u
        WHERE u."occurredAt" >= $1 AND u."occurredAt" < $3
        GROUP BY 1, 2, 3, 4, 5`,
      [new Date(now.getTime() - 14 * DAY), weekStart, now],
    );
    const jobs = new Map<
      string,
      { week: number; prev: number; whole: boolean }
    >();
    for (const r of rows) {
      if (!r.task) continue;
      const { costUsd, priced } = computeServiceCostUsd(
        (r.service || 'llm') as never,
        r.provider,
        r.model,
        {
          promptTokens: Number(r.prompt),
          completionTokens: Number(r.completion),
          totalTokens: Number(r.total),
          cachedTokens: Number(r.cached),
          audioMs: Number(r.audio),
          characters: Number(r.chars),
        },
        r.task,
      );
      const job = jobs.get(r.task) ?? { week: 0, prev: 0, whole: true };
      job[r.recent ? 'week' : 'prev'] += costUsd;
      job.whole &&= priced;
      jobs.set(r.task, job);
    }
    const week = isoWeek(now);
    return [...jobs]
      .map(([task, j]) => ({ task, ...j, change: j.week - j.prev }))
      .filter((j) => Math.max(j.week, j.prev) >= MIN_USD)
      .sort((a, b) => b.week - a.week)
      .filter(
        (j, i) =>
          i < BIGGEST || Math.abs(j.change) / Math.max(j.prev, 1) >= MIN_CHANGE,
      )
      .slice(0, limit)
      .map((j) => ({
        source: this.source,
        sourceRef: `ai_cost:${j.task}:${week}`,
        area: 'AI costs',
        observed:
          `AI running cost: "${j.task.replace(/_/g, ' ')}" cost ${j.whole ? '' : 'at least '}` +
          `$${j.week.toFixed(2)} in the last 7 days, against $${j.prev.toFixed(2)} the week before`,
        count: Math.round(j.week * 100) / 100,
        rate: j.prev > 0 ? j.change / j.prev : null,
        seenAt: now.toISOString(),
      }));
  }
}

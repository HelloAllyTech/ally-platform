import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { computeServiceCostUsd } from 'src/analytics/constants/llm-pricing.constants';

/** Who the money goes to: the Hub (PRDs, chats, interviews), the PM Agent, the Strategy Agent. */
export const BUDGET_AGENTS = ['hub', 'pm', 'strategy'] as const;
export type BudgetAgent = (typeof BUDGET_AGENTS)[number];

export const AGENTS_BUDGET = {
  /** From this share of the total, only PRD writing and people's own answers go on. */
  BACKGROUND_STOPS_AT: 0.8,
  /** A model the pricing table does not know counts at this high rate, never as nothing. */
  UNPRICED_USD_PER_1M: { input: 5, output: 25 },
  /** A page that only shows the figure may be this old. */
  SHOWN_FOR_MS: 30_000,
} as const;

export interface AgentsSpend {
  /** The total for all of them; null: each keeps its own limit. */
  limitUsd: number | null;
  /** Spent, plus what runs still going hold. */
  committedUsd: number;
  by: Record<BudgetAgent, number>;
}

const IST_OFFSET_MS = 330 * 60_000;
export const istMonthStartOf = (at: Date): Date => {
  const d = new Date(+at + IST_OFFSET_MS);
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - IST_OFFSET_MS,
  );
};

/** What is left for a kind of work: background work stops short of the total. Null: no total set. */
export function roomUsd(
  s: AgentsSpend,
  work: 'background' | 'main',
): number | null {
  if (s.limitUsd === null) return null;
  const most =
    s.limitUsd *
    (work === 'background' ? AGENTS_BUDGET.BACKGROUND_STOPS_AT : 1);
  return Math.max(0, Math.round((most - s.committedUsd) * 1e4) / 1e4);
}

/**
 * 12-30 (owner): one monthly budget for every product agent. The total is Settings › Agent's
 * `sharedMonthlyUsd` (0: none, each agent keeps to its own limit as before). It is an upper limit
 * over the PM and Strategy agents' own, and replaces the Hub agent's.
 *
 * Spend is every `llm_usage` row under an agent's label, priced when read, plus what is billed
 * outside it and what running runs hold. Where two records may cover the same money the larger
 * figure or both are counted, so it can read slightly high and never low.
 */
@Injectable()
export class AgentsBudgetService {
  private shown: { at: number; spend: AgentsSpend } | null = null;

  constructor(private readonly db: DataSource) {}

  /** The total, or null when none is set. */
  async limitUsd(): Promise<number | null> {
    const [row] = await this.db.query(
      `SELECT "hubAgent" ->> 'sharedMonthlyUsd' AS "usd" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const n = Number(row?.usd);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  /** What is left under the total for this work; null when no total is set (nothing is summed). */
  async room(
    work: 'background' | 'main',
    now = new Date(),
  ): Promise<number | null> {
    const limitUsd = await this.limitUsd();
    return limitUsd === null
      ? null
      : roomUsd({ limitUsd, ...(await this.sum(now)) }, work);
  }

  async spend(now = new Date()): Promise<AgentsSpend> {
    const [limitUsd, sum] = await Promise.all([this.limitUsd(), this.sum(now)]);
    const spend = { limitUsd, ...sum };
    this.shown = { at: +now, spend };
    return spend;
  }

  /** For a page: a figure from the last half minute will do. */
  async shownSpend(now = new Date()): Promise<AgentsSpend> {
    return this.shown && +now - this.shown.at < AGENTS_BUDGET.SHOWN_FOR_MS
      ? this.shown.spend
      : this.spend(now);
  }

  private async sum(now: Date): Promise<Omit<AgentsSpend, 'limitUsd'>> {
    const since = istMonthStartOf(now);
    const [usage, [other]] = await Promise.all([
      this.db.query(
        `SELECT CASE WHEN task LIKE 'pm\\_agent%' OR task = 'product_hub_pm_agent_shadow' THEN 'pm'
                     WHEN task LIKE 'strategy\\_agent%' THEN 'strategy' ELSE 'hub' END AS agent,
                service, provider, model, task,
                COALESCE(SUM("promptTokens"), 0) AS prompt,
                COALESCE(SUM("completionTokens"), 0) AS completion,
                COALESCE(SUM("totalTokens"), 0) AS total,
                COALESCE(SUM("cachedTokens"), 0) AS cached,
                COALESCE(SUM("audioMs"), 0) AS audio,
                COALESCE(SUM(characters), 0) AS chars
           FROM llm_usage
          WHERE "occurredAt" >= $1::timestamp
            AND (task LIKE 'product\\_hub%' OR task LIKE 'pm\\_agent%' OR task LIKE 'strategy\\_agent%')
            -- Evals are run by hand, not by an agent.
            AND task NOT LIKE '%\\_eval%'
          GROUP BY 1, service, provider, model, task`,
        [since],
      ) as Promise<Record<string, string>[]>,
      this.db.query(
        `SELECT
           (SELECT COALESCE(SUM("toolSpendUsd"), 0) FROM "product_hub_generation_runs"
             WHERE "startedAt" >= $1)::float AS "hubTools",
           -- The watch list's searches, billed by Google on top of the tokens.
           (SELECT COALESCE(SUM(("metadata"->'grounding'->>'feeUsd')::float), 0) FROM llm_usage
             WHERE "occurredAt" >= $1::timestamp AND task = 'product_hub_generator'
               AND "metadata"->>'aiTaskId' = 'product-hub-watch-search')::float AS "watchFees",
           ((SELECT COALESCE(SUM("capUsd"), 0) FROM "product_hub_generation_runs"
              WHERE "status" = 'running')
            + (SELECT COALESCE(SUM("capUsd"), 0) FROM "product_hub_idea_pages"
                WHERE "status" = 'working'))::float AS "hubHeld",
           ((SELECT COALESCE(SUM("spendUsd"), 0) FROM "product_hub_generation_runs"
              WHERE "startedAt" >= $1 AND "status" NOT IN ('running', 'skipped'))
            + (SELECT COALESCE(SUM("costUsd"), 0) FROM "product_hub_idea_pages"
                WHERE "createdAt" >= $1 AND "status" <> 'working'))::float AS "hubRuns",
           ((SELECT COALESCE(SUM(GREATEST("reservedUsd" - "spentUsd", 0)), 0)
               FROM "pm_agent_runs" WHERE status = 'running')
            + (SELECT COALESCE(SUM("capUsd"), 0) FROM "pm_agent_shadow_runs"
                WHERE "status" = 'running' AND ("inputs"->>'primary') = 'true'))::float AS "pmHeld",
           ((SELECT COALESCE(SUM("externalSpentUsd"), 0) FROM "strategy_runs"
              WHERE "createdAt" >= $1)
            + (SELECT COALESCE(SUM(GREATEST("reservedUsd" - "spentUsd" - "externalSpentUsd", 0)), 0)
                 FROM "strategy_runs" WHERE status = 'running'))::float AS "strategyOther"`,
        [since],
      ) as Promise<Record<string, number>[]>,
    ]);
    const by: Record<BudgetAgent, number> = { hub: 0, pm: 0, strategy: 0 };
    for (const r of usage) by[r.agent as BudgetAgent] += costOf(r);
    // A Hub run reports its own spend too: whichever record is larger.
    by.hub =
      Math.max(by.hub, Number(other.hubRuns)) +
      Number(other.hubTools) +
      Number(other.watchFees) +
      Number(other.hubHeld);
    by.pm += Number(other.pmHeld);
    by.strategy += Number(other.strategyOther);
    for (const a of BUDGET_AGENTS) by[a] = Math.round(by[a] * 1e4) / 1e4;
    return {
      by,
      committedUsd: Math.round((by.hub + by.pm + by.strategy) * 1e4) / 1e4,
    };
  }
}

function costOf(r: Record<string, string>): number {
  const service = r.service || 'llm';
  const { costUsd, priced } = computeServiceCostUsd(
    service as never,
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
  if (priced || service !== 'llm') return costUsd;
  const rate = AGENTS_BUDGET.UNPRICED_USD_PER_1M;
  return (
    (Number(r.prompt) * rate.input + Number(r.completion) * rate.output) / 1e6
  );
}

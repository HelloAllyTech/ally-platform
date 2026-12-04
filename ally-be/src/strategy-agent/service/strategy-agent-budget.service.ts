import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { computeServiceCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import {
  STRATEGY_BUDGET,
  STRATEGY_USAGE_PREFIX,
} from '../constants/strategy-agent.constants';
import {
  StrategyBudgetLevel,
  StrategyJobClass,
  StrategyRunKind,
} from '../enum/strategy-agent.enum';
import {
  budgetLevel,
  jobAllowed,
  runCapUsd,
} from '../util/strategy-budget.util';
import { istMonthStart, istNextMonthStart } from '../util/strategy-ist.util';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';

export interface StrategyBudgetState {
  monthlyLimitUsd: number;
  spentUsd: number;
  reservedUsd: number;
  committedUsd: number;
  level: StrategyBudgetLevel;
  /** Straight-line forecast of the month's spend at the current pace. */
  forecastUsd: number;
  /** Spend ÷ answers processed this month; null before the first answer. */
  costPerAnswerUsd: number | null;
  approximate: boolean;
  monthStart: string;
  monthEnd: string;
}

/**
 * The month's spend (spec §9): every `llm_usage` row labelled `strategy_agent*`, priced with the
 * shared pricing table at read time, plus spend billed outside llm_usage (analytics_ask, web
 * search fees) that runs record as externalSpentUsd. Committed = spent + open reservations of
 * running runs. An unpriced model counts at the deliberately high rate, never as $0.
 */
@Injectable()
export class StrategyAgentBudgetService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly settings: StrategyAgentSettingsService,
  ) {}

  async spentThisMonthUsd(
    now: Date = new Date(),
  ): Promise<{ spentUsd: number; approximate: boolean }> {
    const since = istMonthStart(now);
    const rows: Array<Record<string, string>> = await this.dataSource.query(
      `SELECT service, provider, model, task,
              COALESCE(SUM("promptTokens"), 0) AS prompt,
              COALESCE(SUM("completionTokens"), 0) AS completion,
              COALESCE(SUM("totalTokens"), 0) AS total,
              COALESCE(SUM("cachedTokens"), 0) AS cached,
              COALESCE(SUM("audioMs"), 0) AS audio,
              COALESCE(SUM(characters), 0) AS chars
         FROM llm_usage
        WHERE "occurredAt" >= $1::timestamp
          AND (task = $2::varchar OR task LIKE $3::varchar)
        GROUP BY service, provider, model, task`,
      [since, STRATEGY_USAGE_PREFIX, `${STRATEGY_USAGE_PREFIX}\\_%`],
    );
    let spentUsd = 0;
    let approximate = false;
    for (const row of rows ?? []) {
      const { costUsd, priced } = computeServiceCostUsd(
        (row.service || 'llm') as never,
        row.provider,
        row.model,
        {
          promptTokens: Number(row.prompt),
          completionTokens: Number(row.completion),
          totalTokens: Number(row.total),
          cachedTokens: Number(row.cached),
          audioMs: Number(row.audio),
          characters: Number(row.chars),
        },
        row.task,
      );
      if (!priced && (row.service || 'llm') === 'llm') {
        approximate = true;
        spentUsd +=
          (Number(row.prompt) / 1_000_000) *
            STRATEGY_BUDGET.UNPRICED_USD_PER_1M.input +
          (Number(row.completion) / 1_000_000) *
            STRATEGY_BUDGET.UNPRICED_USD_PER_1M.output;
        continue;
      }
      spentUsd += costUsd;
    }
    const external: Array<{ external: string | null }> =
      await this.dataSource.query(
        `SELECT COALESCE(SUM("externalSpentUsd"), 0) AS external
         FROM "strategy_runs" WHERE "createdAt" >= $1::timestamp`,
        [since],
      );
    spentUsd += Number(external?.[0]?.external ?? 0);
    return { spentUsd: Number(spentUsd.toFixed(4)), approximate };
  }

  async reservedUsd(): Promise<number> {
    const rows: Array<{ reserved: string | null }> =
      await this.dataSource.query(
        `SELECT COALESCE(SUM(GREATEST("reservedUsd" - "spentUsd" - "externalSpentUsd", 0)), 0) AS reserved
         FROM "strategy_runs" WHERE status = 'running'`,
      );
    return Number(Number(rows?.[0]?.reserved ?? 0).toFixed(4));
  }

  async state(now: Date = new Date()): Promise<StrategyBudgetState> {
    const [settings, spent, reservedUsd, answers] = await Promise.all([
      this.settings.get(),
      this.spentThisMonthUsd(now),
      this.reservedUsd(),
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM "strategy_answers" WHERE "createdAt" >= $1::timestamp`,
        [istMonthStart(now)],
      ) as Promise<Array<{ n: number }>>,
    ]);
    const limit = Number(settings.monthlyBudgetUsd);
    const committed = Number((spent.spentUsd + reservedUsd).toFixed(4));
    const start = istMonthStart(now);
    const end = istNextMonthStart(now);
    const elapsed = Math.max(1, now.getTime() - start.getTime());
    const total = end.getTime() - start.getTime();
    const answerCount = Number(answers?.[0]?.n ?? 0);
    return {
      monthlyLimitUsd: limit,
      spentUsd: spent.spentUsd,
      reservedUsd,
      committedUsd: committed,
      level: budgetLevel(limit, committed),
      forecastUsd: Number(((spent.spentUsd / elapsed) * total).toFixed(2)),
      costPerAnswerUsd: answerCount
        ? Number((spent.spentUsd / answerCount).toFixed(4))
        : null,
      approximate: spent.approximate,
      monthStart: start.toISOString(),
      monthEnd: end.toISOString(),
    };
  }

  /** Whether a job class may run now, and the cap a run of this kind may reserve. */
  async admit(
    job: StrategyJobClass,
    kind: StrategyRunKind,
  ): Promise<{ allowed: boolean; capUsd: number; level: StrategyBudgetLevel }> {
    const state = await this.state();
    const allowed = jobAllowed(state.level, job);
    const capUsd = allowed
      ? runCapUsd(
          state.monthlyLimitUsd,
          state.committedUsd,
          STRATEGY_BUDGET.RUN_CAP_SHARE[kind] ?? 0.01,
        )
      : 0;
    return { allowed: allowed && capUsd > 0, capUsd, level: state.level };
  }
}

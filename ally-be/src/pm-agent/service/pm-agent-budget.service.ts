import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { computeServiceCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { PM_UNPRICED_MODEL_USD } from '../constants/pm-agent-pipeline.constants';
import { istMonthStart } from '../util/ist.util';

/**
 * What the agent has spent this IST calendar month: every `llm_usage` row labelled
 * `pm_agent` (or a finer `pm_agent_*` per-lane label), priced with the shared pricing
 * table. `llm_usage` stores quantities, not money, so pricing happens at read time,
 * exactly as the AI-usage analytics do. A model the pricing table does not know is counted at
 * the conservative PM_UNPRICED_MODEL_USD rate (the same one a run reserves at), never as $0, and
 * marks the figure approximate: switching to an unpriced model used to make spend read as $0
 * while every run still reserved $5/$25 per million tokens, so the cap silently stopped
 * capping (US-61). Every model call the agent makes counts: lanes, the critic, the lessons job
 * and the filing-time re-grade (`pm_agent` rows in `llm_usage`). The roadmap's own duplicate
 * check at filing is a Roadmap call, labelled with its own task, and is not in this figure.
 */
@Injectable()
export class PmAgentBudgetService {
  constructor(
    private readonly dataSource: DataSource,
    /** 12-30: the one budget for every agent (absent in older specs: none). */
    @Optional() private readonly agents?: AgentsBudgetService,
  ) {}

  /**
   * What the budget for every agent leaves this one, on top of its own limit. Its work is all
   * background, so it stops while there is still money to write PRDs. Infinity: no such budget.
   */
  async sharedRoomUsd(now: Date = new Date()): Promise<number> {
    return (await this.agents?.room('background', now)) ?? Infinity;
  }

  async spentThisMonthUsd(
    now: Date = new Date(),
  ): Promise<{ spentUsd: number; approximate: boolean }> {
    const rows: {
      service: string;
      provider: string;
      model: string;
      task: string;
      prompt: string;
      completion: string;
      total: string;
      cached: string;
      audio: string;
      chars: string;
    }[] = await this.dataSource.query(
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
      [istMonthStart(now), LlmTask.PM_AGENT, `${LlmTask.PM_AGENT}\\_%`],
    );
    let spentUsd = 0;
    let approximate = false;
    for (const row of rows) {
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
      if (!priced) {
        approximate = true;
        if ((row.service || 'llm') === 'llm') {
          spentUsd +=
            (Number(row.prompt) / 1_000_000) * PM_UNPRICED_MODEL_USD.input +
            (Number(row.completion) / 1_000_000) * PM_UNPRICED_MODEL_USD.output;
          continue;
        }
      }
      spentUsd += costUsd;
    }
    return { spentUsd: Number(spentUsd.toFixed(4)), approximate };
  }

  /**
   * What the month has already committed: priced `llm_usage` spend plus the open
   * reservations of running runs (their reserved cap minus what they have recorded as
   * spent). The run guard subtracts this from the monthly budget before reserving a new
   * run's cap — reserve-before-spend at month level (plan §10).
   */
  async committedThisMonthUsd(now: Date = new Date()): Promise<number> {
    const [{ spentUsd }, rows] = await Promise.all([
      this.spentThisMonthUsd(now),
      this.dataSource.query(
        `SELECT COALESCE(SUM(GREATEST("reservedUsd" - "spentUsd", 0)), 0) AS reserved
           FROM "pm_agent_runs" WHERE status = 'running'`,
      ) as Promise<{ reserved: string | null }[]>,
    ]);
    return Number((spentUsd + Number(rows?.[0]?.reserved ?? 0)).toFixed(4));
  }

  /**
   * The cap one run may reserve: what is left of the month, and never more than
   * monthly ÷ `divisor` (≈ 20 runs a month). Zero when the month is used up.
   */
  static runCapUsd(
    monthlyBudgetUsd: number,
    committedUsd: number,
    divisor: number,
    sharedRoomUsd: number = Infinity,
  ): number {
    const cap = Math.min(
      monthlyBudgetUsd - committedUsd,
      monthlyBudgetUsd / divisor,
      sharedRoomUsd,
    );
    return Number(Math.max(0, cap).toFixed(4));
  }
}

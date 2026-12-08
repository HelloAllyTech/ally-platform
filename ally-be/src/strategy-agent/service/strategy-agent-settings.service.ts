import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  STRATEGY_DEFAULTS,
  STRATEGY_TARGETS,
} from '../constants/strategy-agent.constants';
import { StrategyModelRole } from '../enum/strategy-agent.enum';
import { StrategyAgentSettings } from '../entity/strategy-agent-settings.entity';
import type {
  StrategyEngine,
  StrategyEngines,
  StrategyModelChoices,
} from '../type/strategy-agent.type';

export interface StrategySettingsPatch {
  monthlyBudgetUsd?: number;
  models?: StrategyModelChoices;
  answersPerDeepPass?: number;
  nightlyHourIst?: number;
  driftWeekday?: number;
  digestWeekday?: number;
  digestHourIst?: number;
  recheckDays?: number;
  paused?: boolean;
  targetResearchShare?: number;
  /** Port chunk 15: run kind → engine. Only kinds with an `ai` handler may move to `ai`. */
  engines?: Record<string, string>;
}

/**
 * The run kinds the LangGraph engine can run so far (chunk 15: fast; chunk 16: deep, discovery;
 * chunk 17: drift and the two target kinds). Each stays `be` until someone sets it on purpose.
 */
export const STRATEGY_AI_ENGINE_KINDS: readonly string[] = [
  'fast',
  'deep',
  'discovery',
  'drift',
  'targets_sort',
  'targets_research',
];

const ROLES = new Set<string>(Object.values(StrategyModelRole));

/** The singleton settings row (seeded by the migration; recreated here if it ever goes missing). */
@Injectable()
export class StrategyAgentSettingsService {
  constructor(
    @InjectRepository(StrategyAgentSettings)
    private readonly repo: Repository<StrategyAgentSettings>,
  ) {}

  async get(): Promise<StrategyAgentSettings> {
    const row = await this.repo.findOne({ where: { id: 1 } });
    if (row) return row;
    await this.repo
      .insert({ id: 1 } as StrategyAgentSettings)
      .catch(() => undefined);
    return this.repo.findOneOrFail({ where: { id: 1 } });
  }

  /** The engine a run kind runs on: `ai` only where set, `be` otherwise. */
  async engineFor(kind: string): Promise<StrategyEngine> {
    const row = await this.get();
    return row.engines?.[kind] === 'ai' ? 'ai' : 'be';
  }

  async update(
    patch: StrategySettingsPatch,
    userId: number,
  ): Promise<StrategyAgentSettings> {
    const row = await this.get();
    if (patch.monthlyBudgetUsd !== undefined) {
      const value = Number(patch.monthlyBudgetUsd);
      if (
        !Number.isFinite(value) ||
        value < STRATEGY_DEFAULTS.MIN_MONTHLY_BUDGET_USD ||
        value > STRATEGY_DEFAULTS.MAX_MONTHLY_BUDGET_USD
      ) {
        throw new BadRequestException(
          `The spending limit must be between $${STRATEGY_DEFAULTS.MIN_MONTHLY_BUDGET_USD} and $${STRATEGY_DEFAULTS.MAX_MONTHLY_BUDGET_USD} a month.`,
        );
      }
      row.monthlyBudgetUsd = value.toFixed(2);
    }
    if (patch.models !== undefined) {
      const clean: StrategyModelChoices = {};
      for (const [role, choice] of Object.entries(patch.models ?? {})) {
        if (!ROLES.has(role)) {
          throw new BadRequestException(`Unknown model role "${role}".`);
        }
        if (!choice || !String(choice.model ?? '').trim()) continue;
        clean[role] = {
          model: String(choice.model).trim().slice(0, 100),
          ...(choice.provider
            ? { provider: String(choice.provider).trim().slice(0, 40) }
            : {}),
        };
      }
      row.models = clean;
    }
    const ints: Array<[keyof StrategySettingsPatch, number, number]> = [
      ['answersPerDeepPass', 1, 50],
      ['nightlyHourIst', 0, 23],
      ['driftWeekday', 0, 6],
      ['digestWeekday', 0, 6],
      ['digestHourIst', 0, 23],
      ['recheckDays', 7, 730],
    ];
    for (const [key, min, max] of ints) {
      const value = patch[key];
      if (value === undefined) continue;
      const n = Number(value);
      if (!Number.isInteger(n) || n < min || n > max) {
        throw new BadRequestException(
          `${key} must be a whole number from ${min} to ${max}.`,
        );
      }
      (row as any)[key] = n;
    }
    if (patch.engines !== undefined) {
      const next: StrategyEngines = { ...(row.engines ?? {}) };
      for (const [kind, engine] of Object.entries(patch.engines ?? {})) {
        if (engine !== 'be' && engine !== 'ai') {
          throw new BadRequestException(
            `An engine is be or ai, not ${engine}.`,
          );
        }
        if (engine === 'ai' && !STRATEGY_AI_ENGINE_KINDS.includes(kind)) {
          throw new BadRequestException(
            `${kind} runs can't use the ai engine yet.`,
          );
        }
        if (engine === 'be') delete next[kind];
        else next[kind] = 'ai';
      }
      row.engines = next;
    }
    if (patch.paused !== undefined) row.paused = Boolean(patch.paused);
    if (patch.targetResearchShare !== undefined) {
      const share = Number(patch.targetResearchShare);
      if (
        !Number.isFinite(share) ||
        share < 0 ||
        share > STRATEGY_TARGETS.MAX_RESEARCH_SHARE
      ) {
        throw new BadRequestException(
          'Target research can use from 0% to 50% of the monthly limit.',
        );
      }
      row.targetResearchShare = share.toFixed(2);
    }
    row.updatedBy = userId;
    row.ownerUserId = userId;
    return this.repo.save(row);
  }

  /** Remember who the owner is, so background tools that need a user can act as them. */
  async touchOwner(userId: number): Promise<void> {
    await this.get();
    await this.repo.update({ id: 1 }, { ownerUserId: userId });
  }

  async patchInternal(values: Partial<StrategyAgentSettings>): Promise<void> {
    await this.get();
    await this.repo.update({ id: 1 }, values);
  }

  /**
   * Claim a timed run for an IST date. One conditional UPDATE, so when several replicas tick in
   * the same minute only one gets `true` and queues the run.
   */
  async claimDate(
    column: 'lastNightlyDate' | 'lastDriftDate' | 'lastDigestDate',
    date: string,
  ): Promise<boolean> {
    await this.get();
    const rows: unknown = await this.repo.query(
      `UPDATE "strategy_agent_settings" SET "${column}" = $1::date
        WHERE "id" = 1 AND "${column}" IS DISTINCT FROM $1::date RETURNING "id"`,
      [date],
    );
    const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows[0] : rows;
    return Array.isArray(list) && list.length > 0;
  }

  /** Atomically add one answer to the deep-pass counter and return the new count. */
  async countAnswer(): Promise<number> {
    await this.get();
    const rows: Array<{ answersSinceDeepPass: number }> = await this.repo.query(
      `UPDATE "strategy_agent_settings" SET "answersSinceDeepPass" = "answersSinceDeepPass" + 1
        WHERE "id" = 1 RETURNING "answersSinceDeepPass"`,
    );
    const first = Array.isArray(rows?.[0]) ? (rows as any)[0][0] : rows?.[0];
    return Number(first?.answersSinceDeepPass ?? 0);
  }
}

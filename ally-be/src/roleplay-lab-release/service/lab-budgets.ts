import { computeServiceCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import type { RoleplayLabRoleplay } from 'src/roleplay-lab/type/roleplay-lab.types';
import { pausedSeconds } from './lab-score';

/**
 * A Lab roleplay's budgets, measured (ING-037): its manifest promises a reply
 * time (`first_audio_p95_s`), model calls per counselor turn and AI cost per
 * minute of call. ally-be measures them over the roleplay's last
 * {@link LAB_BUDGET_CALLS} Lab voice calls on its current version, staff and
 * counselor calls alike. Over any of them blocks release like a failing case;
 * with fewer calls the scorecard warns and does not block.
 */
export const LAB_BUDGET_CALLS = 10;
/** A p95 budget allows this share of replies over it. */
export const LAB_P95_SHARE = 0.05;

/** One finished Lab call, as the measurement reads it. */
export interface LabBudgetRun {
  roomName: string;
  durationS: number | null;
  /** The run's signals: `turns.player`, `replies.count` and `overBudget`. */
  signals: object | null;
  activity: Array<{ agent?: unknown; kind?: unknown; t?: unknown }> | null;
}

/** One `llm_usage` aggregate for a room. */
export interface LabBudgetUsage {
  roomId: string;
  service: string;
  provider: string;
  model: string;
  task: string;
  calls: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
  audioMs: number;
  characters: number;
}

export interface LabBudgetLine {
  /** What was measured; null when nothing could be (no replies, no minutes). */
  measured: number | null;
  limit: number | null;
  over: boolean;
}

export interface LabBudgetCheck {
  /** Calls measured (at most {@link LAB_BUDGET_CALLS}). */
  calls: number;
  needed: number;
  /** True once there are enough calls for the budgets to count. */
  measured: boolean;
  /** Share of replies over the reply-time budget (p95 holds while ≤ 5%). */
  replies: LabBudgetLine & { count: number; overCount: number };
  modelCallsPerTurn: LabBudgetLine;
  costPerMinuteUsd: LabBudgetLine;
  /** Plain words for each budget it is over; empty when within all (or too few calls). */
  over: string[];
}

const num = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

/**
 * The budgets of `roleplay` measured over `runs` (newest first, at most
 * {@link LAB_BUDGET_CALLS}) and the model and speech usage of their rooms.
 */
export function measureBudgets(
  roleplay: Pick<RoleplayLabRoleplay, 'budgets'>,
  runs: LabBudgetRun[],
  usage: LabBudgetUsage[],
): LabBudgetCheck {
  const budgets = roleplay.budgets ?? ({} as RoleplayLabRoleplay['budgets']);
  const rooms = new Set(runs.map((r) => r.roomName));
  let replyCount = 0;
  let overCount = 0;
  let turns = 0;
  let minutes = 0;
  for (const run of runs) {
    const signals = obj(run.signals);
    const replies = obj(signals.replies);
    replyCount += num(replies.count);
    overCount += num(replies.overBudget);
    turns += num(obj(signals.turns).player);
    const duration = num(run.durationS);
    minutes +=
      Math.max(0, duration - pausedSeconds(run.activity, duration)) / 60;
  }
  let modelCalls = 0;
  let cost = 0;
  for (const row of usage) {
    if (!rooms.has(row.roomId)) continue;
    if (row.service === 'llm') modelCalls += num(row.calls);
    cost += computeServiceCostUsd(
      (row.service as 'llm' | 'stt' | 'tts') ?? 'llm',
      row.provider,
      row.model,
      {
        promptTokens: num(row.promptTokens),
        completionTokens: num(row.completionTokens),
        totalTokens: num(row.totalTokens),
        cachedTokens: num(row.cachedTokens),
        audioMs: num(row.audioMs),
        characters: num(row.characters),
      },
      row.task,
    ).costUsd;
  }
  const measured = runs.length >= LAB_BUDGET_CALLS;
  const share = replyCount ? overCount / replyCount : null;
  const perTurn = turns ? modelCalls / turns : null;
  const perMinute = minutes > 0 ? cost / minutes : null;
  const p95 = num(budgets.first_audio_p95_s) || null;
  const callsLimit = num(budgets.model_calls_per_learner_turn) || null;
  const costLimit = num(budgets.cost_per_minute_usd) || null;
  const replies = {
    measured: share === null ? null : round(share, 3),
    limit: p95,
    over: measured && share !== null && share > LAB_P95_SHARE,
    count: replyCount,
    overCount,
  };
  const modelCallsPerTurn = {
    measured: perTurn === null ? null : round(perTurn, 2),
    limit: callsLimit,
    over:
      measured &&
      perTurn !== null &&
      callsLimit !== null &&
      perTurn > callsLimit,
  };
  const costPerMinuteUsd = {
    measured: perMinute === null ? null : round(perMinute, 4),
    limit: costLimit,
    over:
      measured &&
      perMinute !== null &&
      costLimit !== null &&
      perMinute > costLimit,
  };
  const over: string[] = [];
  if (replies.over) {
    over.push(
      `${Math.round(share! * 100)}% of replies took longer than ${p95}s (5% allowed)`,
    );
  }
  if (modelCallsPerTurn.over) {
    over.push(
      `${modelCallsPerTurn.measured} model calls per counselor turn (budget ${callsLimit})`,
    );
  }
  if (costPerMinuteUsd.over) {
    over.push(
      `$${costPerMinuteUsd.measured} per minute (budget $${costLimit})`,
    );
  }
  return {
    calls: runs.length,
    needed: LAB_BUDGET_CALLS,
    measured,
    replies,
    modelCallsPerTurn,
    costPerMinuteUsd,
    over,
  };
}

const round = (v: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(v * f) / f;
};

import { STRATEGY_BUDGET } from '../constants/strategy-agent.constants';
import {
  StrategyBudgetLevel,
  StrategyJobClass,
} from '../enum/strategy-agent.enum';

/**
 * The month's level (decision D7): normal below 80% of the limit, degraded from 80%, exhausted
 * once nothing is left. A zero limit is exhausted.
 */
export function budgetLevel(
  monthlyLimitUsd: number,
  committedUsd: number,
): StrategyBudgetLevel {
  if (monthlyLimitUsd <= 0 || committedUsd >= monthlyLimitUsd) {
    return StrategyBudgetLevel.EXHAUSTED;
  }
  if (committedUsd >= monthlyLimitUsd * STRATEGY_BUDGET.DEGRADED_AT) {
    return StrategyBudgetLevel.DEGRADED;
  }
  return StrategyBudgetLevel.NORMAL;
}

/**
 * Which job classes may run at a level (spec §9 priority order). Degraded keeps the feed alive:
 * answers are interpreted and the bench refilled, but research, deep revisions and drift wait.
 * Exhausted runs nothing; answers queue until the month turns or the limit is raised.
 */
export function jobAllowed(
  level: StrategyBudgetLevel,
  job: StrategyJobClass,
): boolean {
  if (level === StrategyBudgetLevel.EXHAUSTED) return false;
  if (level === StrategyBudgetLevel.NORMAL) return true;
  return (
    job === StrategyJobClass.FAST_PASS || job === StrategyJobClass.QUESTIONS
  );
}

/** Whether every role should drop one model tier (degraded level). */
export function useCheaperModels(level: StrategyBudgetLevel): boolean {
  return level !== StrategyBudgetLevel.NORMAL;
}

/**
 * The cap one run may reserve: its kind's share of the monthly limit, never more than what is
 * left of the month. Zero when the month is used up.
 */
export function runCapUsd(
  monthlyLimitUsd: number,
  committedUsd: number,
  share: number,
): number {
  const left = monthlyLimitUsd - committedUsd;
  const cap = Math.min(left, monthlyLimitUsd * share);
  return Number(Math.max(0, cap).toFixed(4));
}

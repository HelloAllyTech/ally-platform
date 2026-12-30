/**
 * What happens to accepted proposals (12-25, owner): why work stopped, the figure before it, and
 * whether it solved the problem. 12-30: with a bet, the metric's own values say
 * whether it paid off (`bet-result.rules.ts`) and the agent reads that. The migration
 * 1996660000000-AddProductHubAskLearnOutcomes repeats the lists in its CHECKs.
 */
export const STOP_REASONS = [
  'no_time',
  'priorities_changed',
  'solved_another_way',
  'not_right_idea',
] as const;
export type StopReason = (typeof STOP_REASONS)[number];

export const OUTCOME_ANSWERS = ['yes', 'partly', 'no', 'too_early'] as const;
export type OutcomeAnswer = (typeof OUTCOME_ANSWERS)[number];

export const OUTCOME_CHECK_STATUSES = ['open', 'answered', 'closed'] as const;
export type OutcomeCheckStatus = (typeof OUTCOME_CHECK_STATUSES)[number];

export const OUTCOME_LIMITS = {
  /** Weeks after release before the leader is asked, and again after "Too early to tell". */
  ASK_AFTER_WEEKS: 4,
  ROUNDS_MAX: 2,
  NOTE_MAX: 1000,
} as const;

/** A figure for the success signal. `value` null: we looked and there is none (`why` says so). */
export interface OutcomeFigure {
  value: string | null;
  source: string | null;
  at: string;
  why: string | null;
  /** The query behind the figure before, run again after release. Never sent to a page. */
  sql?: string;
}

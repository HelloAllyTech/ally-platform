import type { HubMetric } from './metrics.rules';
import {
  metricShown,
  onePageFault,
  ONE_PAGE_LIMITS,
  type OnePage,
} from './one-page.rules';

/** What takes an approved PRD back to the product owner (12-29, owner). Anything else is the builder's. */
export const BET_PARTS = ['who', 'goal', 'metric', 'size'] as const;
export type BetPart = (typeof BET_PARTS)[number];

export interface BetChangeInput {
  who?: string;
  metricId?: string;
  to?: number;
  by?: string;
  size?: string;
  /** Given with another metric that nobody has measured yet. */
  collect?: string;
  because?: string;
  sizeWhy?: string;
  why?: string;
}

export interface BetChange {
  page: OnePage;
  changed: BetPart[];
  why: string;
}

const line = (v: unknown): string =>
  typeof v === 'string'
    ? v.replace(/\s+/g, ' ').trim().slice(0, ONE_PAGE_LIMITS.TEXT_MAX)
    : '';

/** The page with the change made, or why it can't be asked for. */
export function changeBet(
  p: OnePage,
  input: BetChangeInput,
  metrics: readonly HubMetric[],
  now = new Date(),
): BetChange | string {
  const bet = { ...p.bet };
  const r = p.bet.result;
  let metric = p.metric;
  if (input.metricId && input.metricId !== p.metric.id) {
    const other = metrics.find((m) => m.id === input.metricId);
    if (!other) return 'That metric is no longer on the list.';
    metric = metricShown(other);
    bet.metricId = other.id;
    bet.from = other.value;
    // A target belongs to its metric, so the old one never carries over.
    bet.to = null;
  }
  if (input.who !== undefined) bet.who = line(input.who);
  if (input.by !== undefined) bet.by = line(input.by);
  if (input.because !== undefined) bet.because = line(input.because);
  // A bet on its own number keeps it when it is to help another metric.
  if (r)
    bet.result = {
      ...r,
      to:
        input.to !== undefined && r.from !== null && Number.isFinite(input.to)
          ? input.to
          : r.to,
      collect: input.collect !== undefined ? line(input.collect) : r.collect,
    };
  else if (input.collect !== undefined) bet.collect = line(input.collect);
  if (!r && input.to !== undefined && metric.value !== null)
    bet.to = Number.isFinite(input.to) ? input.to : null;
  const size = (['small', 'medium', 'large'] as const).find(
    (s) => s === input.size,
  );
  const effort = {
    size: size ?? p.effort.size,
    why: input.sizeWhy === undefined ? p.effort.why : line(input.sizeWhy),
  };
  const changed = BET_PARTS.filter(
    (k) =>
      ({
        who: bet.who !== p.bet.who,
        goal:
          bet.to !== p.bet.to ||
          bet.result?.to !== r?.to ||
          bet.by !== p.bet.by,
        metric: metric.id !== p.metric.id,
        size: effort.size !== p.effort.size,
      })[k],
  );
  if (!changed.length)
    return 'Change the users, goal, metric or size first. Anything else needs no yes.';
  const why = line(input.why);
  if (why.length < 3) return 'Say why it changes.';
  // The critic read the old bet, so its words no longer hold.
  const page: OnePage = { ...p, bet, metric, effort, critic: null };
  return onePageFault(page, now) ?? { page, changed, why };
}

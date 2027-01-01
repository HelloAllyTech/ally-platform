import type { StrategyStatement } from '../interview/interview.rules';

/**
 * The product manager's run (01-01): ally-ai reads the owner's strategy, keeps it as one page with a
 * few measured goals, reviews each goal and chooses what to work on (`manager.py`). What it found is
 * stored with the run (`report.plan`); each opportunity it chose is a candidate that carries why.
 * All of it is Hub content: it lives in the database only.
 */

/** What a goal's review found about a chosen opportunity. */
export interface GoalOpportunity {
  /** The Hub metric it serves. */
  measureId: string;
  who: string;
  need: string;
  cause: string;
  way: string;
  effect: string;
  effort: string;
  riskiest: string;
  against: string;
  brief: string;
  why: string;
}

const PARTS = [
  'who',
  'need',
  'cause',
  'way',
  'effect',
  'effort',
  'riskiest',
  'against',
  'brief',
  'why',
] as const;

const PART_MAX = 1500;
/** The most of a plan that is kept, as JSON. */
export const PLAN_MAX = 120_000;
/** Opportunities one run may choose: a day's sessions, not a backlog. */
export const MANAGE_ROOM = 4;

const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
const words = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/** The opportunity of a submitted candidate; null when it serves no metric the run was given. */
export function opportunityOf(
  raw: unknown,
  metricIds: ReadonlySet<string>,
): GoalOpportunity | null {
  const o = record(raw);
  const measureId = words(o?.measureId, 64);
  if (!o || !metricIds.has(measureId)) return null;
  return {
    measureId,
    ...(Object.fromEntries(
      PARTS.map((k) => [k, words(o[k], PART_MAX)]),
    ) as Omit<GoalOpportunity, 'measureId'>),
  };
}

/** The strategy page as the sessions read it. */
export interface StrategyPage {
  challenge: string;
  approach: string;
  limits: string[];
}

export function strategyPageOf(plan: unknown): StrategyPage | null {
  const s = record(record(plan)?.strategy);
  const challenge = words(s?.challenge, 2000);
  if (!s || !challenge) return null;
  return {
    challenge,
    approach: words(s.approach, 3000),
    limits: (Array.isArray(s.limits) ? s.limits : [])
      .map((l) => words(l, 500))
      .filter(Boolean)
      .slice(0, 20),
  };
}

/** A submitted plan as it is stored: a page with a strategy, within its size, or nothing. */
export function planOf(raw: unknown): Record<string, unknown> | null {
  const plan = record(raw);
  return plan && strategyPageOf(plan) && JSON.stringify(plan).length <= PLAN_MAX
    ? plan
    : null;
}

/** What the run is given: the owner's statements, and its own last page with what it taught. */
export function manageInput(
  statements: readonly StrategyStatement[],
  last: Record<string, unknown> | null,
) {
  return {
    statements: statements.map((s) => ({
      id: s.id,
      section: s.section,
      status: s.status,
      says: s.statement,
      ownersOwnEdit: !!s.ownersOwnEdit,
    })),
    room: MANAGE_ROOM,
    ...(last?.strategy ? { last: last.strategy } : {}),
    ...(Array.isArray(last?.learned) ? { learned: last.learned } : {}),
  };
}

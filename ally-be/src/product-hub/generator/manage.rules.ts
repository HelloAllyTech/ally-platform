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
/** How many of what earlier plans chose the next one reads. */
export const TRIED_READ = 20;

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

/** An opportunity an earlier plan chose, and what became of it. */
export interface TriedOpportunity {
  title: string;
  /** The draft's state: `dropped` (its session closed), `with_owner`, `accepted`, `declined`… */
  state: string;
  measureId: string | null;
  why: string | null;
}

/** What the run is given: the owner's statements, its own last page, and what was learned since. */
export function manageInput(
  statements: readonly StrategyStatement[],
  last: Record<string, unknown> | null,
  since: {
    tried?: readonly TriedOpportunity[];
    results?: readonly unknown[];
    ownerSaid?: readonly unknown[];
  } = {},
) {
  const learned = [
    ...(Array.isArray(last?.learned) ? last.learned : []),
    ...(since.results ?? []).map((result) => ({ result })),
    ...(since.ownerSaid ?? []).map((ownerSaid) => ({ ownerSaid })),
  ];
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
    ...(learned.length ? { learned } : {}),
    ...(since.tried?.length
      ? {
          tried: since.tried.map((t) => ({
            title: t.title,
            became: t.state,
            goal: t.measureId,
            ...(t.why ? { why: words(t.why, 600) } : {}),
          })),
        }
      : {}),
  };
}

/** The last plan as it is stored, with the work it started. */
export interface PlanRow {
  at: Date;
  plan: Record<string, unknown>;
  work: {
    id: string;
    title: string;
    state: string;
    started: boolean;
    measureId: string | null;
    why: string | null;
  }[];
}

/** Where a chosen piece of work stands, for a reader. */
export type PlanWorkStage = 'next' | 'working' | 'proposed' | 'yes' | 'ended';

const STAGES: Record<string, PlanWorkStage> = {
  asking: 'working',
  waiting: 'working',
  with_owner: 'proposed',
  accepted: 'yes',
};

/** The plan for the page (Strategy › Plan): each goal with its number today. */
export function planView(
  row: PlanRow,
  metrics: readonly {
    id: string;
    name: string;
    unit: string;
    value: number | null;
    measuredOn: string | null;
  }[],
) {
  const page = strategyPageOf(row.plan);
  const strategy = record(row.plan.strategy);
  if (!page || !strategy) return null;
  const rows = (v: unknown): Record<string, unknown>[] =>
    (Array.isArray(v) ? v : []).flatMap((x) => {
      const r = record(x);
      return r ? [r] : [];
    });
  return {
    at: new Date(row.at).toISOString(),
    challenge: page.challenge,
    approach: page.approach,
    limits: page.limits,
    // A metric removed since is no goal any more.
    goals: rows(strategy.goals).flatMap((g) => {
      const m = metrics.find((x) => x.id === g.measureId);
      return m
        ? [
            {
              id: m.id,
              name: m.name,
              unit: m.unit,
              value: m.value,
              measuredOn: m.measuredOn,
              why: words(g.why, 600),
            },
          ]
        : [];
    }),
    together: words(row.plan.plan, 1500),
    work: row.work.map((w) => ({
      id: w.id,
      title: w.title,
      goalId: w.measureId,
      why: w.why ?? '',
      stage:
        w.state === 'candidate'
          ? w.started
            ? ('working' as const)
            : ('next' as const)
          : (STAGES[w.state] ?? ('ended' as const)),
    })),
    tasks: rows(row.plan.tasks)
      .map((t) => ({ what: words(t.what, 500), why: words(t.why, 600) }))
      .filter((t) => t.what),
    learned: rows(row.plan.learned)
      .map((l) => ({
        what: words(l.what, 800),
        suggest: words(l.suggest, 600),
      }))
      .filter((l) => l.what),
    conflicts: rows(strategy.conflicts)
      .map((c) => ({
        question: words(c.question, 300),
        reading: words(c.readingForNow, 500),
      }))
      .filter((c) => c.question),
  };
}

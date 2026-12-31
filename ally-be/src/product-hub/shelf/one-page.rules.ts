import { hubDateWords } from '../hub-day';
import { createHash } from 'node:crypto';
import type { MiniPrd } from '../generator/mini-prd.rules';
import type { HubMetric } from './metrics.rules';

/**
 * 12-29 (owner): the page the product owner reads first. "If we build X for Y, metric Z should go
 * from A to B by D, because C", the strongest objection and its answer, what it takes, what people
 * would see and how the result is checked. ally-ai writes and criticises it (generator/one_page.py);
 * code here checks it again, and today's value is always the metric's own.
 */
/**
 * The number the work itself moves, which its bet is judged on. The company metric is only named:
 * with a handful of organisations and learners behind it, every target for one was invented.
 */
export interface DirectResult {
  what: string;
  unit: string;
  better: 'up' | 'down';
  /** Today's number, as `sourceRef` says it. Null: nobody has counted it, and `collect` says how. */
  from: number | null;
  to: number | null;
  sourceRef: string;
  collect: string;
}

export interface OnePage {
  /** The rules an agent's page was written under (`ONE_PAGE_LIMITS.RULES`). Absent before the third. */
  rules?: number;
  bet: {
    build: string;
    who: string;
    metricId: string;
    from: number | null;
    to: number | null;
    by: string;
    because: string;
    becauseRefs: string[];
    collect: string;
    /** Absent on a person's own page, and on the agent's from before 12-30: `to` is the metric's. */
    result?: DirectResult;
  };
  objection: { text: string; answer: string };
  effort: { size: 'small' | 'medium' | 'large'; why: string };
  sees: string[];
  check: { kind: 'ab_test' | 'before_after'; why: string; how: string };
  /** What the critic said of each check. */
  critic: {
    model: string;
    believable: string;
    objectionAnswered: string;
    notBuilt: string;
    checkable: string;
    /** What it still wanted better after the writer's one rewrite: the product owner decides on it. */
    open: string[];
    /** It doubts the bet itself: shown after the ones it believes. */
    doubted: boolean;
  } | null;
  /** The metric as it stood when this was written, so a later change to it never rewrites the bet. */
  metric: Pick<
    HubMetric,
    'id' | 'name' | 'unit' | 'direction' | 'how' | 'value' | 'measuredOn'
  >;
}

export const ONE_PAGE_LIMITS = {
  TEXT_MAX: 400,
  SEES_MAX: 4,
  BET_DAYS_MAX: 366,
  /**
   * Raise it when the agent's PRDs should all be written again: those under older rules go back in line,
   * except one a person edited (`ShelfStore.recheckOld`). Release ally-ai first. 1: a bet on a
   * company metric. 2: on what the work moves. 3: the critic tells polish from doubt.
   * 4: researched in depth first, one idea a session.
   */
  RULES: 4,
} as const;

const DAY_MS = 24 * 60 * 60_000;
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const line = (v: unknown): string =>
  typeof v === 'string'
    ? v.replace(/\s+/g, ' ').trim().slice(0, ONE_PAGE_LIMITS.TEXT_MAX)
    : '';
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;
const lines = (v: unknown): string[] =>
  (Array.isArray(v) ? v : []).map(line).filter(Boolean);

const CRITIC_CHECKS = [
  'believable',
  'objectionAnswered',
  'notBuilt',
  'checkable',
] as const;

/** The number a bet names, whichever kind it is. */
export function goalOf(p: Pick<OnePage, 'bet' | 'metric'>) {
  const { bet, metric } = p;
  const r = bet.result;
  return r
    ? {
        name: r.what,
        unit: r.unit,
        direction: r.better,
        from: r.from,
        to: r.to,
      }
    : {
        name: `“${metric.name}”`,
        unit: metric.unit,
        direction: metric.direction,
        from: bet.from,
        to: bet.to,
      };
}

function resultFault(r: DirectResult): string | null {
  if (!r.what || !r.better)
    return 'The bet does not say what number this work moves, and which way.';
  if (r.from === null)
    return r.collect
      ? null
      : `Nobody has counted “${r.what}” yet, and the page does not say how we will.`;
  if (r.to === null)
    return `The bet does not say where “${r.what}” should get to.`;
  if (r.to === r.from || r.to > r.from !== (r.better === 'up'))
    return `“${r.what}” should go ${r.better} from ${r.from}.`;
  if (r.unit === '%' && [r.from, r.to].some((n) => n < 0 || n > 100))
    return `“${r.what}” is a percentage, so it stays between 0 and 100.`;
  return null;
}

/** Why this page can't stand, in words the person who wrote or edited it can act on; else null. */
export function onePageFault(p: OnePage, now = new Date()): string | null {
  const said: [string, unknown][] = [
    ['what we build', p.bet.build],
    ['who it is for', p.bet.who],
    ['why the metric should move', p.bet.because],
    ['the strongest objection', p.objection.text],
    ['the answer to it', p.objection.answer],
    ['the effort', p.effort.size],
    ['what people would see', p.sees.length],
    ['how the result is checked', p.check.kind && p.check.how],
  ];
  const missing = said.filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) return `The page is missing: ${missing.join(', ')}.`;
  const by = /^\d{4}-\d{2}-\d{2}$/.test(p.bet.by)
    ? Date.parse(`${p.bet.by}T00:00:00Z`)
    : NaN;
  const ahead = (by - now.getTime()) / DAY_MS;
  if (!(ahead > -1 && ahead <= ONE_PAGE_LIMITS.BET_DAYS_MAX))
    return 'The bet needs a date in the next year.';
  if (p.bet.result) return resultFault(p.bet.result);
  if (p.metric.value === null)
    return p.bet.collect
      ? null
      : `“${p.metric.name}” has no value yet, and the page does not say how we will get one.`;
  if (p.bet.to === null)
    return 'The bet does not say where the metric should get to.';
  const moved = p.bet.to - p.metric.value;
  if (!moved || moved > 0 !== (p.metric.direction === 'up'))
    return `“${p.metric.name}” should go ${p.metric.direction} from ${p.metric.value}.`;
  return null;
}

/**
 * The page a run sent, or why it can't be shown. Only metrics that run was given count. `direct`: the
 * run was asked for a bet on the number its work moves.
 */
export function parseOnePage(
  raw: unknown,
  metrics: readonly HubMetric[],
  now = new Date(),
  direct = false,
): OnePage | string {
  const page = readOnePage(raw, metrics);
  if (typeof page === 'string') return page;
  if (direct && !page.bet.result)
    return 'the bet names no number that the work itself moves';
  if (!page.critic) return 'no critic has read it';
  return (
    onePageFault(page, now) ??
    (direct ? { rules: ONE_PAGE_LIMITS.RULES, ...page } : page)
  );
}

/** The page as it is, even one with a fault or that no critic has read; a string when it bets on nothing. */
export function readOnePage(
  raw: unknown,
  metrics: readonly HubMetric[],
): OnePage | string {
  const r = obj(raw);
  const [bet, objection, effort, check, critic] = [
    'bet',
    'objection',
    'effort',
    'check',
    'critic',
  ].map((k) => obj(r[k]));
  const metric = metrics.find((m) => m.id === bet.metricId);
  if (!metric) return 'the bet names no metric from the list';
  const result = bet.result ? readResult(obj(bet.result)) : null;
  const read = CRITIC_CHECKS.every((k) => typeof critic[k] === 'string');
  return {
    bet: {
      build: line(bet.build),
      who: line(bet.who),
      metricId: metric.id,
      from: metric.value,
      to: metric.value === null || result ? null : num(bet.to),
      by: line(bet.by),
      because: line(bet.because),
      becauseRefs: (Array.isArray(bet.becauseRefs) ? bet.becauseRefs : [])
        .filter((x): x is string => typeof x === 'string')
        .slice(0, 20),
      collect: line(bet.collect),
      ...(result ? { result } : {}),
    },
    objection: { text: line(objection.text), answer: line(objection.answer) },
    effort: { size: sizeOf(effort.size)!, why: line(effort.why) },
    sees: lines(r.sees).slice(0, ONE_PAGE_LIMITS.SEES_MAX),
    check: {
      kind: kindOf(check.kind)!,
      why: line(check.why),
      how: line(check.how),
    },
    critic: read
      ? {
          model: line(critic.model),
          believable: line(critic.believable),
          objectionAnswered: line(critic.objectionAnswered),
          notBuilt: line(critic.notBuilt),
          checkable: line(critic.checkable),
          // One for each check, and one for what a person's note asked for.
          open: lines(critic.open).slice(0, CRITIC_CHECKS.length + 1),
          doubted: critic.doubted === true,
        }
      : null,
    metric: metricShown(metric),
  };
}

const readResult = (r: Record<string, unknown>): DirectResult => ({
  what: line(r.what),
  unit: line(r.unit).slice(0, 40),
  better: (['up', 'down'] as const).find((x) => x === r.better)!,
  from: num(r.from),
  to: num(r.from) === null ? null : num(r.to),
  sourceRef: line(r.sourceRef),
  collect: line(r.collect),
});

const sizeOf = (v: unknown) =>
  (['small', 'medium', 'large'] as const).find((x) => x === v) ?? null;
const kindOf = (v: unknown) =>
  (['ab_test', 'before_after'] as const).find((x) => x === v) ?? null;

export const metricShown = (m: HubMetric): OnePage['metric'] => ({
  id: m.id,
  name: m.name,
  unit: m.unit,
  direction: m.direction,
  how: m.how,
  value: m.value,
  measuredOn: m.measuredOn,
});

/** "45%" or "1200 minutes": a percent sits on its number. */
export const withUnit = (value: number, unit: string): string =>
  !unit ? `${value}` : unit === '%' ? `${value}%` : `${value} ${unit}`;

const stop = (s: string) => s.replace(/[.\s]+$/, '');

/** The bet as one sentence, for the accepted PRD. */
export function betSentence(p: OnePage): string {
  const { bet, metric } = p;
  const g = goalOf(p);
  const goes =
    g.from === null || g.to === null
      ? `${g.name} should go ${g.direction} by ${hubDateWords(bet.by)}`
      : `${g.name} should go from ${withUnit(g.from, g.unit)} to ${withUnit(g.to, g.unit)} by ${hubDateWords(bet.by)}`;
  const first = `If we build ${stop(bet.build)} for ${stop(bet.who)}, ${goes}, because ${stop(bet.because)}.`;
  if (bet.result)
    return [
      first,
      g.from === null
        ? `Nobody has counted it yet: ${stop(bet.result.collect)}.`
        : '',
      `It should help “${metric.name}”.`,
    ]
      .filter(Boolean)
      .join(' ');
  return bet.collect && bet.from === null
    ? `${first} It has no value yet: ${stop(bet.collect)}.`
    : first;
}

/** How the result is checked, in one line. */
export const checkSentence = (p: OnePage): string =>
  p.check.kind === 'ab_test'
    ? `A/B test: ${stop(p.check.how)}. ${TEST_ENDS(p.bet.by)}`
    : `Before and after: ${p.check.how}`;

/** 12-30 (owner): a yes to a test is a yes to its end, so nobody is asked again. */
const TEST_ENDS = (by: string) =>
  `It ends by ${hubDateWords(by)}. A clear winner stays on for everyone by itself. Otherwise the test and its code are removed.`;

/** The accepted PRD keeps the bet and its check under "How we'll know it worked". */
export function withOnePage(
  sections: Record<string, string>,
  p: OnePage | null | undefined,
): Record<string, string> {
  if (!p) return sections;
  return {
    ...sections,
    success: [betSentence(p), checkSentence(p), sections.success]
      .filter(Boolean)
      .join('\n\n'),
  };
}

// ── What the product owner changes by hand ──────────────────────────────────────

export interface ShelfEdit {
  title?: string;
  bet?: Partial<
    Pick<OnePage['bet'], 'build' | 'who' | 'to' | 'by' | 'because' | 'collect'>
  >;
  objection?: Partial<OnePage['objection']>;
  effort?: Partial<OnePage['effort']>;
  sees?: string[];
  check?: Partial<OnePage['check']>;
  userStories?: string[];
  existing?: string[];
  notIncluded?: string[];
}

export interface EditedDraft {
  title: string;
  onePage: OnePage;
  miniPrd: MiniPrd;
  /** What was changed, by its name on the page. */
  changed: string[];
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** A part with only the fields sent replaced; anything unknown is ignored. */
function patched<T extends object>(
  part: T,
  patch: object | undefined,
  keys: readonly (keyof T)[],
): T {
  const out = { ...part };
  const p = obj(patch);
  for (const k of keys)
    if (p[k as string] !== undefined) out[k] = line(p[k as string]) as never;
  return out;
}

/** The draft with a person's changes, or why they can't be saved. */
export function applyEdit(
  d: { title: string; onePage: OnePage; miniPrd: MiniPrd | null },
  edit: ShelfEdit,
  now = new Date(),
): EditedDraft | string {
  const p = d.onePage;
  const mini = d.miniPrd ?? { userStories: [], existing: [], notIncluded: [] };
  const title = edit.title === undefined ? d.title : line(edit.title);
  if (title.length < 3 || title.length > 200) return 'Give it a short title.';
  const effort = patched(p.effort, edit.effort, ['why']);
  const check = patched(p.check, edit.check, ['why', 'how']);
  const page: OnePage = {
    ...p,
    bet: patched(p.bet, edit.bet, ['build', 'who', 'by', 'because', 'collect']),
    objection: patched(p.objection, edit.objection, ['text', 'answer']),
    effort: { ...effort, size: sizeOf(edit.effort?.size) ?? effort.size },
    check: { ...check, kind: kindOf(edit.check?.kind) ?? check.kind },
    sees: edit.sees
      ? lines(edit.sees).slice(0, ONE_PAGE_LIMITS.SEES_MAX)
      : p.sees,
  };
  const r = p.bet.result;
  if (r) {
    // The form's number and "how we count it" are the direct result's.
    page.bet.collect = p.bet.collect;
    page.bet.result = {
      ...r,
      to:
        edit.bet?.to !== undefined && r.from !== null ? num(edit.bet.to) : r.to,
      collect:
        edit.bet?.collect !== undefined ? line(edit.bet.collect) : r.collect,
    };
  } else if (edit.bet?.to !== undefined && p.metric.value !== null)
    page.bet.to = num(edit.bet.to);
  const miniPrd: MiniPrd = {
    userStories: edit.userStories ? lines(edit.userStories) : mini.userStories,
    existing: edit.existing ? lines(edit.existing) : mini.existing,
    notIncluded: edit.notIncluded ? lines(edit.notIncluded) : mini.notIncluded,
  };
  const fault = onePageFault(page, now);
  if (fault) return fault;
  const changed = [
    ['title', d.title, title],
    ['the bet', p.bet, page.bet],
    ['the objection', p.objection, page.objection],
    ['the effort', p.effort, page.effort],
    ['what people would see', p.sees, page.sees],
    ['how the result is checked', p.check, page.check],
    ['what is in it', mini.userStories, miniPrd.userStories],
    ['what Ally has', mini.existing, miniPrd.existing],
    ['what is left out', mini.notIncluded, miniPrd.notIncluded],
  ]
    .filter(([, a, b]) => !same(a, b))
    .map(([k]) => k as string);
  return { title, onePage: page, miniPrd, changed };
}

/** Changes when a person changes the PRD, so an approval covers what its reader saw. */
export const draftVersion = (d: {
  title: string;
  onePage?: unknown;
  miniPrd?: unknown;
}): string =>
  createHash('sha256')
    .update(JSON.stringify([d.title, d.onePage ?? null, d.miniPrd ?? null]))
    .digest('hex')
    .slice(0, 16);

/**
 * Approving part of it: the parts not kept go to "Not included", so the PRD says they were left
 * out on purpose. Null: every part was kept. A string: why it can't be done.
 */
export function keepParts(
  mini: MiniPrd | null | undefined,
  keep: readonly number[],
): MiniPrd | string | null {
  const stories = mini?.userStories ?? [];
  const kept = new Set(keep);
  if (
    [...kept].some((i) => !Number.isInteger(i) || i < 0 || i >= stories.length)
  )
    return 'It changed since you opened it. Look again, then choose.';
  if (!kept.size) return 'Keep at least one part, or reject it.';
  if (kept.size === stories.length) return null;
  return {
    ...mini!,
    userStories: stories.filter((_, i) => kept.has(i)),
    notIncluded: [
      ...mini!.notIncluded,
      ...stories.filter((_, i) => !kept.has(i)),
    ],
  };
}

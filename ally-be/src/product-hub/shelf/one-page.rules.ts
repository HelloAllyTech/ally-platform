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
export interface OnePage {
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

/** The page a run sent, or why it can't be shown. Only metrics that run was given count. */
export function parseOnePage(
  raw: unknown,
  metrics: readonly HubMetric[],
  now = new Date(),
): OnePage | string {
  const page = readOnePage(raw, metrics);
  if (typeof page === 'string') return page;
  if (!page.critic) return 'no critic has read it';
  return onePageFault(page, now) ?? page;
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
  const read = CRITIC_CHECKS.every((k) => typeof critic[k] === 'string');
  return {
    bet: {
      build: line(bet.build),
      who: line(bet.who),
      metricId: metric.id,
      from: metric.value,
      to: metric.value === null ? null : num(bet.to),
      by: line(bet.by),
      because: line(bet.because),
      becauseRefs: (Array.isArray(bet.becauseRefs) ? bet.becauseRefs : [])
        .filter((x): x is string => typeof x === 'string')
        .slice(0, 20),
      collect: line(bet.collect),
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
          open: lines(critic.open).slice(0, CRITIC_CHECKS.length),
          doubted: critic.doubted === true,
        }
      : null,
    metric: metricShown(metric),
  };
}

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
  const goes =
    bet.from === null || bet.to === null
      ? `“${metric.name}” should go ${metric.direction} by ${hubDateWords(bet.by)}`
      : `“${metric.name}” should go from ${withUnit(bet.from, metric.unit)} to ${withUnit(bet.to, metric.unit)} by ${hubDateWords(bet.by)}`;
  const first = `If we build ${stop(bet.build)} for ${stop(bet.who)}, ${goes}, because ${stop(bet.because)}.`;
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
  if (edit.bet?.to !== undefined && p.metric.value !== null)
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

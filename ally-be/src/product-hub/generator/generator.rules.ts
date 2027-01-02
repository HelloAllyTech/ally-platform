import { type GoalOpportunity, opportunityOf } from './manage.rules';
import type { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import type { HubMetric } from '../shelf/metrics.rules';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { lessonIdsOf } from './agent-lessons.rules';
import { PRD_ALL_SECTIONS } from '../prd-document/prd-document.constants';
import { parseMiniPrd, type MiniPrd } from './mini-prd.rules';
import {
  CONTEXT_SOURCES,
  GENERATOR_LIMITS as L,
  GENERATOR_PRD_SECTIONS,
  LANE_SECTIONS,
  NON_GOAL_SECTION,
  HUB_AGENT_BOUNDS,
  HUB_AGENT_DEFAULTS,
  HUB_AGENT_SOURCES,
  RECIPIENT_REASONS,
  SIGNAL_SOURCES,
  SIZING_SOURCES,
  SOURCE_REF_PREFIX,
  SOURCE_WEIGHT_BOUNDS,
  THEME_BUCKET_MOVES,
  CANDIDATE_BUCKETS,
  type CandidateBucket,
  type ThemeBucketMove,
  type HubAgentSettings,
  type HubAgentSource,
  type RecipientReason,
  type SignalSource,
} from './generator.constants';
import { DOUBT_CHECKS, type Doubt } from './ask.constants';

/**
 * Chunk 13g: the generator's pure rules: Settings › Hub agent, the weekly schedule in IST, the
 * budget, and the gate every `submit_drafts` passes through (CONTEXT rule 3: the model proposes,
 * code decides what is written).
 */

export class HubAgentRuleError extends Error {}
const fail = (message: string): never => {
  throw new HubAgentRuleError(message);
};

// ── Settings ──────────────────────────────────────────────────────────────────

const within = (
  key: keyof typeof HUB_AGENT_BOUNDS,
  value: unknown,
): number | null => {
  const n = Number(value);
  const [lo, hi] = HUB_AGENT_BOUNDS[key];
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};

const sourceWeightsOf = (
  raw: unknown,
): Partial<Record<HubAgentSource, number>> => {
  const out: Partial<Record<HubAgentSource, number>> = {};
  if (!raw || typeof raw !== 'object') return out;
  const [lo, hi] = SOURCE_WEIGHT_BOUNDS;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Number(v);
    if (
      (HUB_AGENT_SOURCES as readonly string[]).includes(k) &&
      Number.isFinite(n) &&
      n >= lo &&
      n <= hi
    )
      out[k as HubAgentSource] = Math.round(n * 100) / 100;
  }
  return out;
};

const themeBucketsOf = (raw: unknown): Record<string, ThemeBucketMove> => {
  const out: Record<string, ThemeBucketMove> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>))
    if (
      k &&
      k.length <= L.THEME_KEY_MAX &&
      (THEME_BUCKET_MOVES as readonly string[]).includes(String(v))
    )
      out[k] = v as ThemeBucketMove;
  return out;
};

/** The stored jsonb, filled with defaults; a value out of bounds reads as its default. */
export function hubAgentSettings(raw: unknown): HubAgentSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const num = (k: keyof typeof HUB_AGENT_BOUNDS, whole = true) => {
    const v = r[k] === undefined ? null : within(k, r[k]);
    if (v === null) return HUB_AGENT_DEFAULTS[k] as number;
    return whole ? Math.round(v) : Math.round(v * 100) / 100;
  };
  const src = (r.sources ?? {}) as Record<string, unknown>;
  const buckets = {
    bucketLane: num('bucketLane'),
    bucketEmerging: num('bucketEmerging'),
    bucketWildcard: num('bucketWildcard'),
  };
  // A stored split that doesn't add to 100 reads as the default split.
  const split =
    buckets.bucketLane + buckets.bucketEmerging + buckets.bucketWildcard === 100
      ? buckets
      : {
          bucketLane: HUB_AGENT_DEFAULTS.bucketLane,
          bucketEmerging: HUB_AGENT_DEFAULTS.bucketEmerging,
          bucketWildcard: HUB_AGENT_DEFAULTS.bucketWildcard,
        };
  return {
    enabled: r.enabled === true,
    autoDraft:
      r.autoDraft === undefined
        ? HUB_AGENT_DEFAULTS.autoDraft
        : r.autoDraft === true,
    candidateCards:
      r.candidateCards === undefined
        ? HUB_AGENT_DEFAULTS.candidateCards
        : r.candidateCards === true,
    useLessons: r.useLessons !== false,
    runsPmJobs: r.runsPmJobs === true,
    dailyNotes:
      r.dailyNotes === undefined
        ? HUB_AGENT_DEFAULTS.dailyNotes
        : r.dailyNotes === true,
    candidatesPerRun: num('candidatesPerRun'),
    ...split,
    laneHypotheses:
      r.laneHypotheses === undefined
        ? HUB_AGENT_DEFAULTS.laneHypotheses
        : r.laneHypotheses === true,
    promotionAccepts: num('promotionAccepts'),
    promotionSources: num('promotionSources'),
    strategyAskAgainWeeks: num('strategyAskAgainWeeks'),
    laneSilentWeeks: num('laneSilentWeeks'),
    sourceWeights: sourceWeightsOf(r.sourceWeights),
    themeBuckets: themeBucketsOf(r.themeBuckets),
    weekday: num('weekday'),
    hourIst: num('hourIst'),
    maxDrafts: num('maxDrafts'),
    minPerDay: num('minPerDay'),
    maxPerDay: num('maxPerDay'),
    questionsMin: num('questionsMin'),
    questionsMax: num('questionsMax'),
    questionsPerDay: num('questionsPerDay'),
    // Settings saved before the daily maximum existed held 5 waiting, which would stop the day at 5.
    queueMax:
      r.maxPerDay === undefined
        ? Math.max(num('queueMax'), num('maxPerDay'))
        : num('queueMax'),
    monthlyUsd: num('monthlyUsd', false),
    sharedMonthlyUsd: num('sharedMonthlyUsd', false),
    evidenceMinSignals: num('evidenceMinSignals'),
    evidenceMinPersonNotes: num('evidenceMinPersonNotes'),
    explorationOneIn: num('explorationOneIn'),
    questionDays: num('questionDays'),
    sources: Object.fromEntries(
      HUB_AGENT_SOURCES.map((s) => [
        s,
        // A source on by default stays on unless switched off; one off stays off until on.
        HUB_AGENT_DEFAULTS.sources[s] ? src[s] !== false : src[s] === true,
      ]),
    ) as Record<HubAgentSource, boolean>,
  };
}

/** A Settings edit: only known keys, each in bounds, or a refusal that says what is allowed. */
export function patchHubAgentSettings(
  current: HubAgentSettings,
  patch: Record<string, unknown>,
): HubAgentSettings {
  const next: HubAgentSettings = {
    ...current,
    sources: { ...current.sources },
  };
  const labels: Record<keyof typeof HUB_AGENT_BOUNDS, string> = {
    weekday: 'The day',
    hourIst: 'The hour',
    maxDrafts: 'PRDs a week',
    minPerDay: 'PRDs a day, at least',
    maxPerDay: 'PRDs a day, at most',
    questionsMin: 'Questions per PRD, at least',
    questionsMax: 'Questions per PRD, at most',
    questionsPerDay: 'Questions a day',
    queueMax: 'PRDs waiting at once',
    monthlyUsd: 'The monthly budget',
    sharedMonthlyUsd: 'The budget for every agent',
    evidenceMinSignals: 'Signals needed',
    evidenceMinPersonNotes: "People's notes needed",
    explorationOneIn: 'Exploration',
    questionDays: 'Days before questions go to the product owner',
    candidatesPerRun: 'Candidates a week',
    bucketLane: 'The strategy lanes share',
    bucketEmerging: 'The emerging share',
    bucketWildcard: 'The wildcard share',
    promotionAccepts: 'Accepted PRDs before a strategy question',
    promotionSources: 'Kinds of source before a strategy question',
    strategyAskAgainWeeks: 'Weeks before asking again',
    laneSilentWeeks: 'Weeks before a quiet lane is reported',
  };
  for (const [key, value] of Object.entries(patch ?? {})) {
    if (value === undefined) continue;
    if (key === 'enabled') {
      next.enabled = value === true;
    } else if (
      key === 'autoDraft' ||
      key === 'candidateCards' ||
      key === 'laneHypotheses' ||
      key === 'dailyNotes' ||
      key === 'useLessons' ||
      key === 'runsPmJobs'
    ) {
      if (typeof value !== 'boolean') fail('That switch must be on or off.');
      next[key] = value as boolean;
    } else if (key === 'sourceWeights') {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        fail('Source weights must be a list of numbers.');
      const [lo, hi] = SOURCE_WEIGHT_BOUNDS;
      const weights = { ...next.sourceWeights };
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (!(HUB_AGENT_SOURCES as readonly string[]).includes(k))
          fail(`There is no source called "${k}".`);
        const n = Number(v);
        if (!Number.isFinite(n) || n < lo || n > hi)
          fail(`A source's weight must be from ${lo} to ${hi}.`);
        weights[k as HubAgentSource] = Math.round(n * 100) / 100;
      }
      next.sourceWeights = weights;
    } else if (key === 'themeBuckets') {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        fail('Theme moves must be a list.');
      // The whole list, as Settings shows it (null drops a move too).
      const moves: Record<string, ThemeBucketMove> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === null) {
          delete moves[k];
          continue;
        }
        if (
          !k ||
          k.length > L.THEME_KEY_MAX ||
          !(THEME_BUCKET_MOVES as readonly string[]).includes(String(v))
        )
          fail('A theme can move to lane, emerging or out.');
        moves[k] = v as ThemeBucketMove;
      }
      next.themeBuckets = moves;
    } else if (key === 'sources') {
      if (!value || typeof value !== 'object' || Array.isArray(value))
        fail('Sources must be a list of switches.');
      for (const [s, on] of Object.entries(value as Record<string, unknown>)) {
        if (!(HUB_AGENT_SOURCES as readonly string[]).includes(s))
          fail(`There is no source called "${s}".`);
        next.sources[s as HubAgentSource] = on === true;
      }
    } else if (key in HUB_AGENT_BOUNDS) {
      const k = key as keyof typeof HUB_AGENT_BOUNDS;
      const v = within(k, value);
      const [lo, hi] = HUB_AGENT_BOUNDS[k];
      if (v === null) fail(`${labels[k]} must be from ${lo} to ${hi}.`);
      (next as unknown as Record<string, number>)[k] =
        k === 'monthlyUsd' || k === 'sharedMonthlyUsd'
          ? Math.round(v! * 100) / 100
          : Math.round(v!);
    } else {
      fail(`There is no Hub agent setting called "${key}".`);
    }
  }
  if (next.minPerDay > next.maxPerDay)
    fail("Opportunities a day: the least can't be more than the most.");
  if (next.questionsMin > next.questionsMax)
    fail("Questions per opportunity: the least can't be more than the most.");
  // A day's most is no use when fewer may wait: raising it raises that too.
  if (next.maxPerDay > current.maxPerDay && patch.queueMax === undefined)
    next.queueMax = Math.max(next.queueMax, next.maxPerDay);
  if (next.evidenceMinPersonNotes > next.evidenceMinSignals)
    fail("People's notes needed can't be more than the signals needed.");
  if (next.bucketLane + next.bucketEmerging + next.bucketWildcard !== 100)
    fail('The lanes, emerging and wildcard shares must add up to 100.');
  return next;
}

/** The month's limit the Hub agent works to: the one for every agent when set (12-30), else its own. */
export const monthLimitUsd = (s: HubAgentSettings): number =>
  s.sharedMonthlyUsd > 0 ? s.sharedMonthlyUsd : s.monthlyUsd;

/**
 * A run's cap: the monthly budget ÷ 4 (owner, 12-15). Out of the budget for every agent, ÷ 20: the
 * rest of the month and the other agents need it too.
 */
export const runCapUsd = (s: HubAgentSettings): number =>
  Math.round(
    (s.sharedMonthlyUsd > 0 ? s.sharedMonthlyUsd / 20 : s.monthlyUsd / 4) * 1e4,
  ) / 1e4;

/** A daily new-notes run's cap: a fifth of a weekly run's, so a month of them leaves room for it. */
export const dailyRunCapUsd = (s: HubAgentSettings): number =>
  Math.round((runCapUsd(s) / 5) * 1e4) / 1e4;

/**
 * 01-01: with metrics, a run that looks for problems writes the plan, and may spend a run's whole cap;
 * one that works an idea out gets $6. The Analytics Agent is most of both: about $0.30 a question, 10
 * to 25 questions (the first live plan took $8.79). One cut short ends with no plan, or no PRD.
 */
export const planRunCapUsd = (
  s: HubAgentSettings,
  what: 'plan' | 'session',
): number =>
  what === 'plan'
    ? runCapUsd(s)
    : Math.max(dailyRunCapUsd(s), Math.min(runCapUsd(s), L.SESSION_USD));

/** The sources a run may read, in order. */
export const enabledSources = (s: HubAgentSettings): HubAgentSource[] =>
  HUB_AGENT_SOURCES.filter((k) => s.sources[k]);

/** How many exploration drafts one run may write: 1 in `explorationOneIn`, rounded up. */
export const explorationMax = (s: HubAgentSettings, maxDrafts: number) =>
  s.explorationOneIn > 0 ? Math.ceil(maxDrafts / s.explorationOneIn) : 0;

// ── Schedule (IST) ────────────────────────────────────────────────────────────

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;

/** The IST calendar date, weekday and hour of an instant. */
export function istParts(at: Date): {
  date: string;
  weekday: number;
  hour: number;
  month: string;
} {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const date = ist.toISOString().slice(0, 10);
  return {
    date,
    weekday: ist.getUTCDay(),
    hour: ist.getUTCHours(),
    month: date.slice(0, 7),
  };
}

/** The UTC instant the IST month of `at` began (the monthly budget's window). */
export function istMonthStart(at: Date): Date {
  const { month } = istParts(at);
  return new Date(Date.parse(`${month}-01T00:00:00.000Z`) - IST_OFFSET_MS);
}

/**
 * The scheduled run due now, by its IST date: on the setting's weekday, from its hour on. Null
 * when not due. The date is the run's key (unique), so a later tick that day finds it started.
 */
export function scheduledRunDue(at: Date, s: HubAgentSettings): string | null {
  const p = istParts(at);
  return p.weekday === s.weekday && p.hour >= s.hourIst ? p.date : null;
}

/**
 * 12-23: the IST date of the daily check for new notes, on every day but the weekly run's, from the
 * same hour. Null when it isn't due, is switched off, or people's notes are not a source.
 */
export function dailyNotesDue(at: Date, s: HubAgentSettings): string | null {
  if (!s.dailyNotes || !s.sources.notes) return null;
  const p = istParts(at);
  return p.weekday !== s.weekday && p.hour >= s.hourIst ? p.date : null;
}

/**
 * 12-28 (owner): ideas from the old Roadmap are read a batch at a time, in the order they were
 * given, so the team's own new notes are never behind a hundred old ones. The lowest batch not read
 * yet joins a run that looks at notes; on a day with many new notes it waits. Everything else goes
 * as it is, new notes first.
 */
export function withOldIdeasInTurn<
  T extends { waitsForTurn?: number; unread?: true },
>(notes: T[], perRun: number, open: boolean): T[] {
  const old = notes.filter((n) => n.waitsForTurn != null);
  const rest = notes.filter((n) => n.waitsForTurn == null);
  const busy = rest.filter((n) => n.unread).length > perRun / 2;
  if (!open || busy || !old.length) return rest;
  const turn = Math.min(...old.map((n) => n.waitsForTurn!));
  return [...rest, ...old.filter((n) => n.waitsForTurn === turn)];
}

/** The IST day of `at`, YYYY-MM-DD. */
export const istDateOf = (at: Date): string => istParts(at).date;

/** The UTC instant the IST day of `at` began (the daily minimum's and maximum's window). */
export function istDayStartOf(at: Date): Date {
  return new Date(
    Date.parse(`${istParts(at).date}T00:00:00.000Z`) - IST_OFFSET_MS,
  );
}

/**
 * 12-25: the IST date the agent may look again for, from the same hour as its other runs, when the
 * day is short of its minimum. Null when it isn't, or when cards wait on people first (then the
 * agent doesn't choose what is proposed, so it can't owe a number).
 */
export function dailyMinimumDue(
  at: Date,
  s: HubAgentSettings,
  sentToday: number,
): string | null {
  if (!s.autoDraft || sentToday >= s.minPerDay) return null;
  const p = istParts(at);
  return p.hour >= s.hourIst ? p.date : null;
}

/** Why a theme the agent found today wasn't proposed, in the groups people read. */
export const LEFT_OUT_KINDS = [
  'shipped',
  'strategy_question',
  'bug',
  'already_proposed',
  'not_good_enough',
  'too_little_evidence',
  'other',
] as const;
export type LeftOutKind = (typeof LEFT_OUT_KINDS)[number];

export function leftOutKind(reason: string): LeftOutKind {
  const r = reason.toLowerCase();
  if (/already shipped|^already released/.test(r)) return 'shipped';
  if (/strategy question/.test(r)) return 'strategy_question';
  if (/reads as a bug|bug hunter/.test(r)) return 'bug';
  if (/^already |^duplicate of|same subject|was rejected/.test(r))
    return 'already_proposed';
  if (/not a good opportunity|non-goal/.test(r)) return 'not_good_enough';
  if (/signal|evidence|below the bar/.test(r)) return 'too_little_evidence';
  return 'other';
}

/** The words for a picked candidate a run said nothing about. */
export const NOT_WRITTEN = 'The Hub agent did not write a PRD for it.';

/** 12-25: a write-up no check refused: its call failed, or the run's money was spent. */
export const neverJudged = (reason: string): boolean =>
  reason === NOT_WRITTEN || /^not reviewed/.test(reason);

/** The words ally-ai gives an idea it couldn't ask about: the run had asked enough already. */
export const asksLater = (reason: string): boolean =>
  /^waits to ask/.test(reason);

/** Today's themes left out, each counted once however many runs met it, the biggest group first. */
export function leftOutToday(
  reports: (Record<string, unknown> | null | undefined)[],
): { kind: LeftOutKind; count: number }[] {
  const kinds = new Map<string, LeftOutKind>();
  let nameless = 0;
  for (const report of reports)
    for (const x of Array.isArray(report?.dropped)
      ? (report.dropped as Record<string, unknown>[])
      : []) {
      // 12-25: one that only waits its turn to ask a person isn't left out.
      if (asksLater(String(x?.reason ?? ''))) continue;
      const key = str(x?.themeKey, L.THEME_KEY_MAX) ?? `-${nameless++}`;
      kinds.set(key, leftOutKind(String(x?.reason ?? '')));
    }
  const count = (kind: LeftOutKind) =>
    [...kinds.values()].filter((k) => k === kind).length;
  return LEFT_OUT_KINDS.map((kind) => ({ kind, count: count(kind) }))
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count);
}

/** 12-25: how many ideas today's runs asked a person about, and how many an answer ended. */
export function askedToday(
  reports: (Record<string, unknown> | null | undefined)[],
): { asking: number; stopped: number } {
  const ideas = (key: 'held' | 'stopped') =>
    new Set(
      reports.flatMap((r) =>
        Array.isArray(r?.[key])
          ? (r[key] as { draftId?: string }[]).map((x) => x?.draftId)
          : [],
      ),
    ).size;
  return { asking: ideas('held'), stopped: ideas('stopped') };
}

/** What counts against the month's limit: every agent's when they share one, else the Hub's runs. */
export async function monthSpentUsd(
  s: HubAgentSettings,
  store: { spentSince(since: Date): Promise<number> },
  agents: Pick<AgentsBudgetService, 'spend' | 'shownSpend'> | undefined,
  now: Date,
  /** Only for a page: it may be half a minute old. */
  shown = false,
): Promise<number> {
  if (!(s.sharedMonthlyUsd > 0 && agents))
    return store.spentSince(istMonthStart(now));
  return (await (shown ? agents.shownSpend(now) : agents.spend(now)))
    .committedUsd;
}

/** What this run may spend: the cap, or what is left this month, whichever is less. */
export function runBudget(
  s: HubAgentSettings,
  spentThisMonth: number,
  capUsd: number = runCapUsd(s),
): { budgetUsd: number } | { skip: 'budget_spent' } {
  const left = Math.max(0, monthLimitUsd(s) - Math.max(0, spentThisMonth));
  const budgetUsd = Math.round(Math.min(capUsd, left) * 1e4) / 1e4;
  return budgetUsd < L.MIN_RUN_USD ? { skip: 'budget_spent' } : { budgetUsd };
}

// ── What happened to a note ───────────────────────────────────────────────────

export const NOTE_TOPIC_OUTCOMES = [
  'evidence',
  'bug',
  'proposed',
  'other',
] as const;
export type NoteTopicOutcome = (typeof NOTE_TOPIC_OUTCOMES)[number];

export interface NoteTopic {
  themeKey: string;
  title: string;
  outcome: NoteTopicOutcome;
  needNotes: number;
  needSignals: number;
  noteIds: string[];
}

/**
 * 12-24: the run's topics that held a person's note, checked. Only notes the run was given, by a
 * person, are kept, and "proposed" stands only where something was really written.
 */
export function noteTopicsOf(
  raw: unknown,
  notes: GateContext['notes'],
  written: Set<string>,
): NoteTopic[] {
  if (!Array.isArray(raw)) return [];
  const need = (v: unknown) =>
    Number.isInteger(v) ? Math.min(99, Math.max(0, v as number)) : 0;
  const out = new Map<string, NoteTopic>();
  for (const t of raw.slice(0, L.NOTE_TOPICS_MAX) as Record<
    string,
    unknown
  >[]) {
    const themeKey = String(t?.themeKey ?? '')
      .trim()
      .slice(0, L.THEME_KEY_MAX);
    const title = String(t?.title ?? '')
      .trim()
      .slice(0, L.TITLE_MAX);
    const noteIds = [
      ...new Set(Array.isArray(t?.noteIds) ? t.noteIds.map(String) : []),
    ].filter((id) => notes.get(id)?.person && !notes.get(id)?.idea);
    if (!themeKey || !title || !noteIds.length || out.has(themeKey)) continue;
    const said = NOTE_TOPIC_OUTCOMES.find((o) => o === t.outcome) ?? 'other';
    const outcome = written.has(themeKey)
      ? 'proposed'
      : said === 'proposed'
        ? 'other'
        : said;
    const short = outcome === 'evidence';
    out.set(themeKey, {
      themeKey,
      title,
      outcome,
      needNotes: short ? need(t.needNotes) : 0,
      needSignals: short ? need(t.needSignals) : 0,
      noteIds,
    });
  }
  return [...out.values()];
}

/**
 * 12-25: the problems the run held as a bug, with every note about them. An agent's note counts here
 * (someone is asked about it too); a Roadmap idea is not a note.
 */
export function bugGroupsOf(
  raw: unknown,
  notes: GateContext['notes'],
  written: Set<string>,
): { title: string; noteIds: string[] }[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[])
    .filter(
      (t) =>
        t?.outcome === 'bug' && !written.has(String(t.themeKey ?? '').trim()),
    )
    .map((t) => ({
      title: String(t.title ?? '')
        .trim()
        .slice(0, L.TITLE_MAX),
      noteIds: [
        ...new Set(Array.isArray(t.noteIds) ? t.noteIds.map(String) : []),
      ].filter((id) => notes.has(id) && !notes.get(id)!.idea),
    }))
    .filter((g) => g.title && g.noteIds.length);
}

// ── The gate ──────────────────────────────────────────────────────────────────

export interface GateSignal {
  ref: string;
  source: SignalSource;
  sourceRef: string;
  noteId: string | null;
  seenAt: string | null;
  quote: string | null;
}
export interface GateQuestion {
  text: string;
  proposedAnswers: string[];
  recipients: { userId: number; why: RecipientReason }[];
  /** Piece 12: the Opportunity case criterion this question would settle. */
  criterionKey?: string;
}
export interface ChecklistItem {
  key: string;
  met: boolean;
  /** One sentence on what is missing, when it is not met. */
  why: string;
}

export interface GateDraft {
  themeKey: string;
  title: string;
  summary: string;
  prd: Record<string, string>;
  /** User stories, what exists and what is left out (absent from an older ally-ai). */
  miniPrd?: MiniPrd | null;
  /** 12-29: the bet it rests on; only when the run was sent metrics. */
  onePage?: OnePage | null;
  signals: GateSignal[];
  claims: { section: string; text: string; signalRefs: string[] }[];
  questions: GateQuestion[];
  reviewer: {
    supported: boolean;
    notDuplicate: boolean;
    fitsStrategy: boolean;
    notes: string;
    /** The agent's own check of each answer against Settings' checklist, when it sent one. */
    checklist?: ChecklistItem[];
    /** 12-23: how a proposal the product owner asked for doesn't fit the definitions. */
    remark?: string;
  };
  /** 12-25: what the product owner is warned about, by the check that raised it. */
  doubts?: Doubt[];
  /** 12-25: the lessons its writing steps read. */
  lessonIds?: string[];
  exploration: boolean;
  /** Piece 12: the idea type the draft picked, when the run sent types. */
  typeId?: string | null;
  /** Piece 12: set when `prd` answers this Opportunity case criteria version, by key. */
  caseCriteriaSetId?: string | null;
  /** Piece 9: the 👍 candidate row this draft was written for. */
  candidateDraftId?: string | null;
  /** Piece 8: its bucket and lane (stored for learning, never shown). */
  bucket?: CandidateBucket | null;
  laneId?: string | null;
}

/** Piece 9: one candidate card as the gate accepts it. */
export interface GateCandidate {
  themeKey: string;
  title: string;
  problem: string;
  why: string;
  size: string;
  evidence: string;
  labels: string[];
  bucket: CandidateBucket;
  laneId: string | null;
  score: number;
  signals: GateSignal[];
  /** 01-01: what a goal's review found, when it comes from one (`manage.rules.ts`). */
  opportunity?: GoalOpportunity;
}

/** Piece 12: the Opportunity case a run sent, and the idea types. */
export interface GateCase {
  criteriaSetId: string;
  criteria: { key: string; required: boolean }[];
}

/** What the gate checks a run's drafts against: only what this run was given or was shown. */
export interface GateContext {
  runId: string;
  settings: HubAgentSettings;
  maxDrafts: number;
  /** Packed notes: id → whether a person wrote it, and (12-23) whether it is a saved plan. */
  notes: Map<
    string,
    {
      person: boolean;
      authorUserId: number | null;
      idea?: boolean;
      plan?: boolean;
    }
  >;
  decisionIds: Set<string>;
  /** Hub Opportunity codes, and the drafts open, accepted or rejected (for duplicates). */
  opportunityCodes: Set<string>;
  people: Set<number>;
  /** Source refs a gateway tool returned in this run. */
  seenRefs: Set<string>;
  /** Piece 7: source refs of the signals packed into this run's inputs. */
  packedRefs?: Set<string>;
  /**
   * 12-25: what people answered about the ideas this run drafts, by source ref: who it counts for in
   * the evidence bar, or null when it is about their own note (never a second source).
   */
  answers?: Map<string, number | null>;
  /** Piece 12: the Opportunity case the run sent; drafts answer it in place of PRD sections. */
  case?: GateCase | null;
  /** Piece 12: the idea types the run sent, key → id. */
  typeIds?: Map<string, string>;
  open: { title: string }[];
  rejected: { title: string; sources: Set<string> }[];
  /**
   * Piece 9: a run that drafts 👍 candidates: candidate id → its theme. The owner chose them, so
   * the evidence bar, the exploration share and the reviewer's strategy fit don't apply; every
   * other check does. 12-25: the bar still holds for one the agent picked (`byAgent`), as in ally-ai.
   */
  candidates?: Map<string, { themeKey: string; byAgent?: boolean }>;
  /** Piece 8: the lanes the run sent (a candidate may name only these). */
  laneIds?: Set<string>;
  /** 12-29: the metrics the run was sent: every draft must then carry a one page that holds. */
  metrics?: readonly HubMetric[];
  /** Each bet must be on the number its own work moves. */
  directResult?: boolean;
}

export interface GateOutcome {
  accepted: GateDraft[];
  dropped: { themeKey: string; title: string | null; reason: string }[];
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() && v.trim().length <= max ? v.trim() : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Sentences in a summary (a full stop, question or exclamation mark followed by a space or end). */
export const sentenceCount = (text: string): number =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean).length;

/** Words two titles share, over the words either has (lower case, words of 3+ letters). */
export function titleOverlap(a: string, b: string): number {
  const words = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 2),
    );
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / (x.size + y.size - both);
}

/** A submit's signals: shape only (whether each was in the run is `signalProblem`'s job). */
export function parseSignals(raw: unknown): GateSignal[] | string {
  if (!Array.isArray(raw) || !raw.length) return 'no signals';
  if (raw.length > L.SIGNALS_MAX) return 'too many signals';
  const signals: GateSignal[] = [];
  for (const s of raw as Record<string, unknown>[]) {
    const ref = str(s?.ref, L.SIGNAL_REF_MAX);
    const source = s?.source as SignalSource;
    const sourceRef = str(s?.sourceRef, L.SOURCE_REF_MAX);
    if (!ref || !sourceRef || !SIGNAL_SOURCES.includes(source))
      return 'a signal without a ref, source or sourceRef';
    const noteId =
      s.noteId == null
        ? null
        : UUID.test(String(s.noteId))
          ? String(s.noteId)
          : '';
    if (noteId === '') return 'a signal with a bad note id';
    const seenAt =
      typeof s.seenAt === 'string' && !Number.isNaN(Date.parse(s.seenAt))
        ? s.seenAt
        : null;
    const quote =
      typeof s.quote === 'string' && s.quote.trim()
        ? s.quote.trim().slice(0, L.QUOTE_MAX)
        : null;
    signals.push({ ref, source, sourceRef, noteId, seenAt, quote });
  }
  if (new Set(signals.map((s) => s.ref)).size !== signals.length)
    return 'two signals share a ref';
  return signals;
}

/**
 * The agent's own checklist results: only criteria this run sent, each once. An older ally-ai
 * sends none, and the draft reads as before (undefined, never "all met").
 */
export function parseChecklist(
  raw: unknown,
  kase?: GateCase | null,
): ChecklistItem[] | undefined {
  if (!kase || !Array.isArray(raw)) return undefined;
  const known = new Set(kase.criteria.map((c) => c.key));
  const out = new Map<string, ChecklistItem>();
  for (const x of raw as Record<string, unknown>[]) {
    const key = typeof x?.key === 'string' ? x.key : '';
    if (!known.has(key) || out.has(key)) continue;
    out.set(key, {
      key,
      met: x.met === true,
      why:
        x.met !== true && typeof x.why === 'string'
          ? x.why.trim().slice(0, L.CHECKLIST_WHY_MAX)
          : '',
    });
  }
  return out.size ? [...out.values()] : undefined;
}

/**
 * What the product owner should look at: the criteria the agent's own check found not met, except
 * one a person has since answered (their answer settles it).
 */
export function checksNotMet(d: {
  reviewer: { checklist?: ChecklistItem[] };
  questions: { criterionKey?: string; status?: string }[];
}): { key: string; why: string }[] {
  const answered = new Set(
    d.questions
      .filter((q) => q.status === 'answered' && q.criterionKey)
      .map((q) => q.criterionKey),
  );
  return (d.reviewer?.checklist ?? [])
    .filter((c) => !c.met && !answered.has(c.key))
    .map(({ key, why }) => ({ key, why }));
}

/** One draft's shape, or why it isn't one. */
/**
 * 12-25: a draft asks people at most `max` questions, the drafter's order kept (most important
 * first). The rest aren't lost: each stands as an open question where its answer would go.
 */
export function withinQuestions(d: GateDraft, max: number): GateDraft {
  if (d.questions.length <= max) return d;
  const prd = { ...d.prd };
  for (const q of d.questions.slice(max)) {
    const at =
      q.criterionKey ?? ('openQuestions' in prd ? 'openQuestions' : null);
    if (at)
      prd[at] = `${prd[at] ?? ''}\n\nStill open: ${q.text}`
        .trim()
        .slice(0, L.PRD_SECTION_MAX);
  }
  return { ...d, prd, questions: d.questions.slice(0, max) };
}

/** One question's shape, or why it isn't one. `knows`: whether an answer may settle that check. */
export function parseQuestion(
  q: Record<string, unknown>,
  knows: (criterionKey: string) => boolean,
): GateQuestion | string {
  const text = str(q?.text, L.QUESTION_MAX);
  if (!text) return 'a question without text';
  const answers = Array.isArray(q.proposedAnswers)
    ? (q.proposedAnswers as unknown[])
        .map((a) => str(a, L.ANSWER_OPTION_MAX))
        .filter((a): a is string => !!a)
    : [];
  if (answers.length < L.ANSWERS_MIN || answers.length > L.ANSWERS_MAX)
    return `a question needs ${L.ANSWERS_MIN} to ${L.ANSWERS_MAX} proposed answers`;
  const recipients = Array.isArray(q.recipients)
    ? (q.recipients as Record<string, unknown>[]).map((r) => ({
        userId: Number(r?.userId),
        why: r?.why as RecipientReason,
      }))
    : [];
  // 12-25: with nobody named it goes to whoever Settings lists, then the owners (`questionsOf`).
  if (
    recipients.length > L.RECIPIENTS_MAX ||
    recipients.some(
      (r) =>
        !Number.isInteger(r.userId) ||
        r.userId <= 0 ||
        !RECIPIENT_REASONS.includes(r.why),
    )
  )
    return "a question for someone who can't be asked";
  return {
    text,
    proposedAnswers: answers,
    recipients,
    ...(typeof q?.criterionKey === 'string' && knows(q.criterionKey)
      ? { criterionKey: q.criterionKey }
      : {}),
  };
}

function parseDoubts(raw: unknown): Doubt[] {
  return (Array.isArray(raw) ? (raw as Record<string, unknown>[]) : [])
    .flatMap((x) => {
      const check = DOUBT_CHECKS.find((k) => k === x?.check);
      const text = typeof x?.text === 'string' ? x.text.trim() : '';
      return check && text ? [{ check, text: text.slice(0, 600) }] : [];
    })
    .slice(0, DOUBT_CHECKS.length);
}

export function parseDraft(
  raw: unknown,
  kase?: GateCase | null,
  typeIds?: Map<string, string>,
): GateDraft | string {
  if (!raw || typeof raw !== 'object') return 'not a draft';
  const d = raw as Record<string, unknown>;
  const themeKey = str(d.themeKey, L.THEME_KEY_MAX);
  if (!themeKey) return 'no theme key';
  const title = str(d.title, L.TITLE_MAX);
  if (!title || title.length < L.TITLE_MIN) return 'no title';
  const summary = str(d.summary, L.SUMMARY_MAX);
  if (!summary) return 'no summary';
  if (sentenceCount(summary) > L.SUMMARY_SENTENCES_MAX)
    return 'the summary is longer than two sentences';

  const prdIn = d.prd;
  if (!prdIn || typeof prdIn !== 'object' || Array.isArray(prdIn))
    return 'no PRD draft';
  const prd: Record<string, string> = {};
  // Piece 12: with the Opportunity case sent, the draft answers its criteria by key.
  const keys: readonly string[] = kase
    ? kase.criteria.map((c) => c.key)
    : PRD_ALL_SECTIONS;
  for (const [k, v] of Object.entries(prdIn as Record<string, unknown>)) {
    if (!keys.includes(k))
      return kase
        ? `an answer to an unknown criterion "${String(k).slice(0, 40)}"`
        : `unknown PRD section "${String(k).slice(0, 40)}"`;
    const text = str(v, L.PRD_SECTION_MAX);
    if (text) prd[k] = text;
  }
  const required: readonly string[] = kase
    ? kase.criteria.filter((c) => c.required).map((c) => c.key)
    : GENERATOR_PRD_SECTIONS;
  const missing = required.filter((k) => !prd[k]);
  if (missing.length)
    return kase
      ? `the draft leaves criteria unanswered: ${missing.join(', ')}`
      : `the PRD draft leaves out ${missing.join(', ')}`;

  const signals = parseSignals(d.signals);
  if (typeof signals === 'string') return signals;

  if (!Array.isArray(d.claims) || !d.claims.length) return 'no claims';
  if (d.claims.length > L.CLAIMS_MAX) return 'too many claims';
  const refs = new Set(signals.map((s) => s.ref));
  const claims: GateDraft['claims'] = [];
  for (const c of d.claims as Record<string, unknown>[]) {
    const section = str(c?.section, 40);
    const text = str(c?.text, L.CLAIM_MAX);
    const cites = Array.isArray(c?.signalRefs)
      ? (c.signalRefs as unknown[]).map(String)
      : [];
    if (!section || !text) return 'a claim without its section or text';
    if (!cites.length)
      return `a claim cites no signal ("${text.slice(0, 60)}")`;
    if (cites.some((r) => !refs.has(r)))
      return 'a claim cites a signal the draft does not list';
    claims.push({ section, text, signalRefs: cites });
  }

  if (!Array.isArray(d.questions)) return 'no questions';
  if (d.questions.length > L.QUESTIONS_MAX) return 'too many questions';
  const questions: GateQuestion[] = [];
  for (const q of d.questions as Record<string, unknown>[]) {
    const read = parseQuestion(q, (key) => !!kase && !!prd[key]);
    if (typeof read === 'string') return read;
    questions.push(read);
  }

  const rv = (d.reviewer ?? {}) as Record<string, unknown>;
  const checklist = parseChecklist(rv.checklist, kase);
  return {
    themeKey,
    title,
    summary,
    prd,
    miniPrd: parseMiniPrd(d.miniPrd),
    signals,
    claims,
    questions,
    reviewer: {
      supported: rv.supported === true,
      notDuplicate: rv.notDuplicate === true,
      fitsStrategy: rv.fitsStrategy === true,
      notes: typeof rv.notes === 'string' ? rv.notes.slice(0, 600) : '',
      ...(checklist ? { checklist } : {}),
      ...(typeof rv.remark === 'string' && rv.remark.trim()
        ? { remark: rv.remark.trim().slice(0, 600) }
        : {}),
    },
    doubts: parseDoubts(d.doubts),
    lessonIds: lessonIdsOf(d.lessonIds),
    exploration: d.exploration === true,
    typeId:
      typeof d.typeKey === 'string' ? (typeIds?.get(d.typeKey) ?? null) : null,
    caseCriteriaSetId: kase?.criteriaSetId ?? null,
    candidateDraftId:
      typeof d.candidateDraftId === 'string' && UUID.test(d.candidateDraftId)
        ? d.candidateDraftId
        : null,
    bucket: (CANDIDATE_BUCKETS as readonly string[]).includes(String(d.bucket))
      ? (d.bucket as CandidateBucket)
      : null,
    laneId: str(d.laneId, 64),
  };
}

/** Why a signal can't be cited in this run, or null when it can. */
export function signalProblem(s: GateSignal, ctx: GateContext): string | null {
  const enabled = new Set<string>(enabledSources(ctx.settings));
  if (ctx.answers?.has(s.sourceRef))
    return s.source === 'draft_answers' ? null : 'an answer cited as a note';
  if (
    s.source !== 'feedback' &&
    s.source !== 'opportunity' &&
    !enabled.has(s.source)
  )
    return `a signal from ${s.source}, which is switched off`;
  const [prefix, ...rest] = s.sourceRef.split(':');
  const id = rest.join(':');
  if (s.noteId) {
    const note = ctx.notes.get(s.noteId);
    if (!note) return 'a note that was not in the run';
    const want = note.idea
      ? 'roadmap_ideas'
      : note.person
        ? 'notes'
        : 'pm_agent';
    if (s.source !== want) return 'a note cited under the wrong source';
    const prefix = note.idea ? SOURCE_REF_PREFIX.idea : SOURCE_REF_PREFIX.note;
    if (s.sourceRef !== `${prefix}:${s.noteId}`)
      return 'a note signal whose sourceRef is not its note';
    return null;
  }
  switch (s.source) {
    case 'notes':
      return 'a note signal without its note';
    case 'feedback':
      return prefix === SOURCE_REF_PREFIX.feedback && ctx.decisionIds.has(id)
        ? null
        : 'feedback that was not in the run';
    case 'opportunity':
      return prefix === SOURCE_REF_PREFIX.opportunity &&
        ctx.opportunityCodes.has(id)
        ? null
        : 'an Opportunity that was not in the run';
    default:
      return ctx.seenRefs.has(s.sourceRef) || ctx.packedRefs?.has(s.sourceRef)
        ? null
        : `a ${s.source} signal no tool returned in this run`;
  }
}

/** Why a draft can't be written, or null. Duplicates are checked across the whole submit. */
function draftProblem(
  d: GateDraft,
  ctx: GateContext,
  noteAuthors: Set<number>,
): string | null {
  if (!d.reviewer.supported)
    return `the reviewer found claims it could not support${d.reviewer.notes ? `: ${d.reviewer.notes}` : ''}`;
  if (!d.reviewer.notDuplicate)
    return `the reviewer found it repeats an Opportunity${d.reviewer.notes ? `: ${d.reviewer.notes}` : ''}`;
  const chosen = ctx.candidates;
  if (chosen) {
    // Piece 9: only the candidates this run was sent, each once.
    const c = d.candidateDraftId ? chosen.get(d.candidateDraftId) : null;
    if (!c || c.themeKey !== d.themeKey)
      return 'not one of the candidates this run was asked to draft';
  } else if (!d.reviewer.fitsStrategy && !d.exploration)
    return 'the reviewer found it fits no strategy goal, and it is not marked exploration';
  for (const s of d.signals) {
    const p = signalProblem(s, ctx);
    if (p) return p;
  }
  const distinct = new Set(
    d.signals
      .filter(
        (s) =>
          !CONTEXT_SOURCES.has(s.source) &&
          ctx.answers?.get(s.sourceRef) !== null,
      )
      .map((s) => {
        const by = ctx.answers?.get(s.sourceRef);
        if (by) return `answer:${by}`;
        return SIZING_SOURCES.has(s.source) ? s.source : s.sourceRef;
      }),
  );
  const personNotes = new Set(
    d.signals
      .filter((s) => s.noteId && ctx.notes.get(s.noteId)?.person)
      .map((s) => s.noteId),
  );
  // 12-28 (owner): a person's note meets the bar by itself (a saved plan did since 12-23): that
  // nobody else noticed doesn't make it less useful. The bar holds for what no person wrote. Every
  // other check still applies, and a product owner still decides on it.
  const picked = chosen && !chosen.get(d.candidateDraftId as string)?.byAgent;
  if (
    !picked &&
    !personNotes.size &&
    (distinct.size < ctx.settings.evidenceMinSignals ||
      personNotes.size < ctx.settings.evidenceMinPersonNotes)
  )
    return `below the evidence bar (${distinct.size} signals, ${personNotes.size} from people's notes; needs ${ctx.settings.evidenceMinSignals} and ${ctx.settings.evidenceMinPersonNotes})`;
  for (const q of d.questions)
    for (const r of q.recipients)
      if (!ctx.people.has(r.userId) && !noteAuthors.has(r.userId))
        return 'a question names someone who was not in the run';
  for (const o of ctx.open)
    if (titleOverlap(d.title, o.title) >= L.DUPLICATE_OVERLAP)
      return `a duplicate of "${o.title.slice(0, 80)}", which is open or accepted`;
  const sources = new Set<string>(
    d.signals
      .map((s) => s.source)
      .filter((s) => !SIZING_SOURCES.has(s) && !CONTEXT_SOURCES.has(s)),
  );
  for (const r of ctx.rejected) {
    if (titleOverlap(d.title, r.title) < L.NEAR_DUPLICATE_OVERLAP) continue;
    if (![...sources].some((s) => !r.sources.has(s)))
      return `close to "${r.title.slice(0, 80)}", which was rejected, with no evidence from a new source`;
  }
  return null;
}

/**
 * The gate: schema, every cited note, sourceRef and person was in the run's inputs or came back
 * from a gateway tool in this run, the reviewer, the evidence bar, duplicates, the exploration
 * share and the cap of N. Passing drafts come back in the order the agent sent them.
 */
export function gateDrafts(rawDrafts: unknown, ctx: GateContext): GateOutcome {
  const out: GateOutcome = { accepted: [], dropped: [] };
  const list = Array.isArray(rawDrafts) ? rawDrafts : [];
  const noteAuthors = new Set<number>();
  for (const n of ctx.notes.values())
    if (n.authorUserId) noteAuthors.add(n.authorUserId);
  const themes = new Set<string>();
  const exploreMax = explorationMax(ctx.settings, ctx.maxDrafts);
  let explored = 0;
  for (const raw of list) {
    const read = parseDraft(raw, ctx.case, ctx.typeIds);
    const page =
      typeof read !== 'string' && ctx.metrics?.length
        ? parseOnePage(
            (raw as { onePage?: unknown }).onePage,
            ctx.metrics,
            new Date(),
            ctx.directResult,
          )
        : null;
    const parsed =
      typeof read === 'string'
        ? read
        : typeof page === 'string'
          ? page
          : {
              ...withinQuestions(read, ctx.settings.questionsMax),
              onePage: page,
            };
    const themeKey =
      typeof (raw as { themeKey?: unknown })?.themeKey === 'string'
        ? String((raw as { themeKey: string }).themeKey).slice(
            0,
            L.THEME_KEY_MAX,
          )
        : '';
    if (typeof parsed === 'string') {
      const title = (raw as { title?: unknown })?.title;
      out.dropped.push({
        themeKey,
        title: typeof title === 'string' ? title.slice(0, L.TITLE_MAX) : null,
        reason: parsed,
      });
      continue;
    }
    const drop = (reason: string) =>
      out.dropped.push({
        themeKey: parsed.themeKey,
        title: parsed.title,
        reason,
      });
    if (themes.has(parsed.themeKey)) {
      drop('a second draft for the same theme');
      continue;
    }
    const problem =
      draftProblem(parsed, ctx, noteAuthors) ??
      (out.accepted.some(
        (a) => titleOverlap(a.title, parsed.title) >= L.DUPLICATE_OVERLAP,
      )
        ? 'a duplicate of another draft in this run'
        : null);
    if (problem) {
      drop(problem);
      continue;
    }
    if (!ctx.candidates && parsed.exploration && explored >= exploreMax) {
      drop('over the exploration share');
      continue;
    }
    if (out.accepted.length >= ctx.maxDrafts) {
      drop(`over this run's limit of ${ctx.maxDrafts}`);
      continue;
    }
    themes.add(parsed.themeKey);
    if (parsed.exploration) explored += 1;
    out.accepted.push(parsed);
  }
  return out;
}

/**
 * Piece 9: the weekly run's candidate cards. Each must name signals from the run (the same
 * checks as a draft's), a known bucket, a lane the run sent or none, and plain card text. No
 * evidence bar: a wildcard is weak on purpose, and the product owner's 👍 decides. Duplicates of
 * an open or accepted Opportunity are dropped, as for drafts; at most `max`.
 */
/**
 * 12-22 (Gopi): cards stay until someone answers them. `cap` is only a safety limit (12-28).
 * A new card on a theme that already waits replaces the old one (fresher evidence). Otherwise
 * waiting and new cards compete on score for the places; an old card goes only when a stronger
 * new one takes its place, and a new card that can't beat the waiting ones isn't written.
 */
export function fitWaitingCards<
  W extends { id: string; themeKey: string; score: number },
  F extends { themeKey: string; score: number },
>(
  waiting: W[],
  fresh: F[],
  cap: number,
): { write: F[]; retire: W[]; replaced: W[] } {
  const freshThemes = new Set(fresh.map((f) => f.themeKey));
  const replaced = waiting.filter((w) => freshThemes.has(w.themeKey));
  const still = waiting.filter((w) => !freshThemes.has(w.themeKey));
  const pool = [
    ...still.map((w) => ({ kind: 'old' as const, score: w.score, w })),
    ...fresh.map((f) => ({ kind: 'new' as const, score: f.score, f })),
  ].sort(
    // Higher score first; on a tie the waiting card keeps its place (no churn).
    (a, b) => b.score - a.score || (a.kind === 'old' ? -1 : 1),
  );
  const kept = pool.slice(0, Math.max(0, cap));
  const out = pool.slice(Math.max(0, cap));
  return {
    write: kept.flatMap((x) => (x.kind === 'new' ? [x.f] : [])),
    retire: [
      ...replaced,
      ...out.flatMap((x) => (x.kind === 'old' ? [x.w] : [])),
    ],
    replaced,
  };
}

export function gateCandidates(
  raw: unknown,
  ctx: GateContext,
  max: number,
): {
  accepted: GateCandidate[];
  dropped: { themeKey: string; title: string | null; reason: string }[];
} {
  const metricIds = new Set((ctx.metrics ?? []).map((m) => m.id));
  const out: ReturnType<typeof gateCandidates> = { accepted: [], dropped: [] };
  const list = Array.isArray(raw) ? raw : [];
  for (const item of list) {
    const c = (item ?? {}) as Record<string, unknown>;
    const themeKey = str(c.themeKey, L.THEME_KEY_MAX) ?? '';
    const title = str(c.title, L.TITLE_MAX);
    const drop = (reason: string) =>
      out.dropped.push({ themeKey, title, reason });
    if (!themeKey || !title || title.length < L.TITLE_MIN) {
      drop('a candidate without a theme or a title');
      continue;
    }
    const problem = str(c.problem, L.SUMMARY_MAX) ?? title;
    const why = str(c.why, L.CARD_WHY_MAX);
    const size = str(c.size, L.CARD_SIZE_MAX);
    const evidence = str(c.evidence, L.CARD_EVIDENCE_MAX);
    if (!why || !size || !evidence) {
      drop('a candidate card without why it matters, its size or its evidence');
      continue;
    }
    if (!(CANDIDATE_BUCKETS as readonly string[]).includes(String(c.bucket))) {
      drop('a candidate without a known bucket');
      continue;
    }
    const laneId = str(c.laneId, 64);
    if (laneId && !ctx.laneIds?.has(laneId)) {
      drop('a lane that was not in the run');
      continue;
    }
    const signals = parseSignals(
      Array.isArray(c.signals)
        ? c.signals.slice(0, L.CANDIDATE_SIGNALS_MAX)
        : c.signals,
    );
    if (typeof signals === 'string') {
      drop(signals);
      continue;
    }
    const bad = signals.map((x) => signalProblem(x, ctx)).find(Boolean);
    if (bad) {
      drop(bad);
      continue;
    }
    if (out.accepted.some((a) => a.themeKey === themeKey)) {
      drop('a second candidate for the same theme');
      continue;
    }
    const dup = ctx.open.find(
      (o) => titleOverlap(title, o.title) >= L.DUPLICATE_OVERLAP,
    );
    if (dup) {
      drop(
        `a duplicate of "${dup.title.slice(0, 80)}", which is open or accepted`,
      );
      continue;
    }
    if (out.accepted.length >= max) {
      drop(`over this run's limit of ${max} candidates`);
      continue;
    }
    const labels = Array.isArray(c.labels)
      ? c.labels
          .filter((l): l is string => typeof l === 'string' && !!l.trim())
          .map((l) => l.trim().slice(0, 80))
          .slice(0, L.CARD_LABELS_MAX)
      : [];
    const score = Number(c.score);
    const opportunity = opportunityOf(c.opportunity, metricIds);
    out.accepted.push({
      themeKey,
      title,
      problem,
      why,
      size,
      evidence,
      labels,
      bucket: c.bucket as CandidateBucket,
      laneId: c.bucket === 'lane' ? laneId : null,
      score: Number.isFinite(score) ? Math.round(score * 1000) / 1000 : 0,
      signals,
      ...(opportunity ? { opportunity } : {}),
    });
  }
  return out;
}

/** Signals per source, for the draft's mix. */
export const signalMix = (d: {
  signals: GateSignal[];
}): Record<string, number> => {
  const mix: Record<string, number> = {};
  for (const s of d.signals) mix[s.source] = (mix[s.source] ?? 0) + 1;
  return mix;
};

/** The note copied in for a PM Agent filing: its own words, no person, no tenant. */
export function pmFilingNote(card: {
  title: string;
  payload: Record<string, unknown> | null;
}): string {
  const p = (card.payload ?? {}) as Record<string, unknown>;
  const line = (label: string, v: unknown) =>
    typeof v === 'string' && v.trim() ? `${label}: ${v.trim()}` : null;
  const opp = (p.opportunity ?? {}) as Record<string, unknown>;
  return [
    `PM Agent recommendation: ${card.title}`,
    line('Problem', p.problem),
    line('Why', p.whyHeadline),
    line('Opportunity', opp.description),
    line('Goal', opp.productGoal),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, L.NOTE_BODY_MAX);
}

/**
 * Piece 8: the goal spec from the Strategy model. Lanes: the decided aspiration, bets and
 * measures, plus hypothesis bets while Settings counts them (as Strategy fit does until Sandeep
 * decides). Non-goals: the decided "What we won't do" statements.
 */
export function goalSpecOf(
  statements: {
    id: string;
    section: string;
    sectionKey?: string;
    status: string;
    statement: string;
  }[],
  s: Pick<HubAgentSettings, 'laneHypotheses'>,
) {
  const key = (x: { section: string; sectionKey?: string }) =>
    x.sectionKey ?? x.section;
  const lanes = statements
    .filter(
      (x) =>
        (LANE_SECTIONS as readonly string[]).includes(key(x)) &&
        (x.status === 'decided' ||
          (s.laneHypotheses && x.status === 'hypothesis' && key(x) === 'bets')),
    )
    .slice(0, L.LANES_MAX)
    .map((x) => ({
      id: x.id,
      statement: x.statement,
      kind: key(x),
      status: x.status,
    }));
  const nonGoals = statements
    .filter((x) => key(x) === NON_GOAL_SECTION && x.status === 'decided')
    .slice(0, L.NON_GOALS_MAX)
    .map((x) => ({ id: x.id, statement: x.statement }));
  return { lanes, nonGoals };
}

/** Whether an Analytics answer ("label: value, …" lines) has numbers, and every one is 0. */
export function onlyZeros(lines: readonly string[]): boolean {
  const numbers = lines
    .flatMap((l) => [...l.matchAll(/:\s*(-?[\d.]+)%?\s*(?=,|;|$)/g)])
    .map((m) => Number(m[1]))
    .filter((n) => !Number.isNaN(n));
  // A withheld group has people in it: too few to show, but not none.
  return (
    numbers.length > 0 &&
    numbers.every((n) => n === 0) &&
    !lines.some((l) => l.includes('figures withheld'))
  );
}

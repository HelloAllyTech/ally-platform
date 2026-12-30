import type { OnePage } from '../shelf/one-page.rules';
import { goalOf, withUnit } from '../shelf/one-page.rules';
import { OUTCOME_LIMITS, type OutcomeAnswer } from './outcomes.constants';

/**
 * 12-30 (owner): whether a released PRD's bet paid off. The numbers decide: the metric's own recorded
 * values, before the release and on the day the bet named, against the change it promised. Worked out
 * each time it is read, so a corrected value corrects the result. "Can't tell" is an honest answer and
 * never counts as a win. An A/B test is decided by what its builder reports: we hold no figures of
 * the two groups.
 */
export type BetVerdict = 'worked' | 'partly' | 'no' | 'cant_tell';
export type BetState = 'not_released' | 'running' | 'waiting_value' | 'done';

export const BET_RESULT = {
  /** A release needs this long before its result is read, whatever date the bet named. */
  MIN_DAYS: OUTCOME_LIMITS.ASK_AFTER_WEEKS * 7,
  /** With no value this long after the day it was due, it can't be told. */
  VALUE_WAIT_DAYS: 28,
  /** The report is asked for by then, with or without a value. */
  ASK_WITHOUT_VALUE_DAYS: 14,
  /** Less than this share of the promised change is not a change. */
  PARTLY_FROM: 0.25,
  /** Results the agent reads before it writes, newest first. */
  READ_MAX: 12,
} as const;

/** One measured day, oldest first. */
export interface MetricDay {
  value: number;
  measuredOn: string;
}

export interface ReleasedBet {
  opportunityId: string;
  code: string;
  title: string;
  page: OnePage;
  releasedAt: Date | null;
  /** The last report that said something: "Too early" once it isn't asked again. */
  answer: OutcomeAnswer | null;
  note: string | null;
}

export interface BetResult {
  state: BetState;
  verdict: BetVerdict | null;
  /** The day the numbers are read (YYYY-MM-DD). Null until it is released. */
  dueOn: string | null;
  before: MetricDay | null;
  after: MetricDay | null;
  /** Why it is what it is, in one sentence. */
  why: string;
}

const DAY_MS = 86_400_000;
/** The day in India, where the metrics are measured. */
export const istDay = (at: Date): string =>
  new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS)
    .toISOString()
    .slice(0, 10);

/** The bet's own day, or four weeks after release when that is later. */
export function dueOn(page: OnePage, releasedAt: Date): string {
  const least = addDays(istDay(releasedAt), BET_RESULT.MIN_DAYS);
  return page.bet.by > least ? page.bet.by : least;
}

const round = (n: number) => Number(n.toPrecision(12));

export function betResult(
  b: Pick<ReleasedBet, 'page' | 'releasedAt' | 'answer'>,
  days: readonly MetricDay[],
  now: Date,
): BetResult {
  const { bet, metric, check } = b.page;
  const none = { before: null, after: null, verdict: null };
  if (!b.releasedAt)
    return {
      ...none,
      state: 'not_released',
      dueOn: null,
      why: 'The clock starts when it is released.',
    };
  const released = istDay(b.releasedAt);
  const due = dueOn(b.page, b.releasedAt);
  const today = istDay(now);
  const was = [...days].reverse().find((d) => d.measuredOn <= released);
  const before: MetricDay | null =
    was ??
    (bet.from === null
      ? null
      : { value: bet.from, measuredOn: metric.measuredOn ?? released });
  // The first value on or after the day: a later one never judges it again.
  const after =
    days.find((d) => d.measuredOn >= due && d.measuredOn <= today) ?? null;
  // We keep no values of the number a bet names for itself: its builder counts it.
  const out = bet.result
    ? { dueOn: due, before: null, after: null }
    : { dueOn: due, before, after };
  const say = (state: BetState, verdict: BetVerdict | null, why: string) => ({
    ...out,
    state,
    verdict,
    why,
  });

  if (check.kind === 'ab_test') {
    if (b.answer === 'yes')
      return say('done', 'worked', 'The change won its test.');
    if (b.answer === 'no')
      return say('done', 'no', 'The change lost its test.');
    if (b.answer)
      return say('done', 'cant_tell', 'The test had no clear winner.');
    return today < due
      ? say('running', null, 'The test is still running.')
      : say('waiting_value', null, 'Waiting for its builder to say who won.');
  }
  if (bet.result) {
    if (today < due)
      return say('running', null, 'It is too early to count the result.');
    if (!b.answer)
      return say(
        'waiting_value',
        null,
        'Waiting for its builder to count the result.',
      );
    if (b.answer === 'yes')
      return say('done', 'worked', 'Its builder counted it, and it worked.');
    if (b.answer === 'no')
      return say('done', 'no', 'Its builder counted it, and it did not work.');
    return say('done', 'cant_tell', 'Its builder could not tell.');
  }
  if (today < due)
    return say('running', null, 'It is too early to read the metric.');
  if (!after)
    return today < addDays(due, BET_RESULT.VALUE_WAIT_DAYS)
      ? say(
          'waiting_value',
          null,
          `“${metric.name}” has no value from this day on yet. A product owner adds it in Settings.`,
        )
      : say(
          'done',
          'cant_tell',
          `Nobody measured “${metric.name}” after the release.`,
        );
  if (!before)
    return say(
      'done',
      'cant_tell',
      `“${metric.name}” had no value before the release.`,
    );
  if (bet.from === null || bet.to === null || bet.to === bet.from)
    return say('done', 'cant_tell', 'The PRD named no number to reach.');
  const promised = bet.to - bet.from;
  const moved = after.value - before.value;
  const share = moved / promised;
  // "10% of the 20%" would read as a share of a share.
  const unit = metric.unit === '%' ? 'points' : metric.unit;
  const said = `It moved ${withUnit(round(moved), unit)} of the ${round(promised)} promised.`;
  if (share >= 1) return say('done', 'worked', said);
  if (share >= BET_RESULT.PARTLY_FROM) return say('done', 'partly', said);
  return say(
    'done',
    'no',
    !moved ? 'It did not move.' : share < 0 ? 'It moved the wrong way.' : said,
  );
}

/** Whether the builder is asked yet: with the value in hand, or once it is late. */
export const askReport = (r: BetResult, page: OnePage, now: Date): boolean =>
  r.dueOn !== null &&
  r.state !== 'running' &&
  (page.check.kind === 'ab_test' ||
    !!page.bet.result ||
    r.after !== null ||
    istDay(now) >= addDays(r.dueOn, BET_RESULT.ASK_WITHOUT_VALUE_DAYS));

/** A past result as the writer, the critic and the ranking read it. */
export interface PastBet {
  title: string;
  metricId: string;
  metric: string;
  /** What was promised and what happened, in words. */
  promised: string;
  happened: string;
  result: BetVerdict;
  /** What its builder said. */
  report: string;
}

const VERDICT_WORDS: Record<BetVerdict, string> = {
  worked: 'It paid off.',
  partly: 'It partly paid off.',
  no: 'It did not pay off.',
  cant_tell: "Can't tell.",
};
export const resultWords = (v: BetVerdict): string => VERDICT_WORDS[v];

export function pastBet(b: ReleasedBet, r: BetResult): PastBet {
  const { bet, metric } = b.page;
  const goal = goalOf(b.page);
  const show = (n: number) => withUnit(n, goal.unit);
  const of = bet.result ? `${goal.name}: ` : '';
  return {
    title: b.title,
    metricId: metric.id,
    metric: metric.name,
    promised:
      goal.from === null || goal.to === null
        ? `${of}It should go ${goal.direction} by ${bet.by}.`
        : `${of}From ${show(goal.from)} to ${show(goal.to)} by ${bet.by}, because ${bet.because}`,
    happened: [
      r.before && r.after
        ? `From ${show(r.before.value)} to ${show(r.after.value)}.`
        : '',
      r.why,
    ]
      .filter(Boolean)
      .join(' '),
    result: r.verdict ?? 'cant_tell',
    report: b.note ?? '',
  };
}

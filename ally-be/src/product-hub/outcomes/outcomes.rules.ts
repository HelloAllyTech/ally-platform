import type { AnalyticsTotalsAnswer } from 'src/analytics-agent/service/analytics-agent.service';
import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import {
  DECISION_CARD_LIMITS,
  type NewDecisionCard,
} from '../decision-cards/decision-cards.rules';
import { hubPaths } from '../front-door/front-door.rules';
import { hubDayLabel } from '../hub-day';
import { betSentence, withUnit, type OnePage } from '../shelf/one-page.rules';
import {
  resultWords,
  type BetResult,
  type MetricDay,
} from './bet-result.rules';
import {
  OUTCOME_LIMITS,
  type OutcomeAnswer,
  type OutcomeFigure,
  type StopReason,
} from './outcomes.constants';

/** What became of accepted proposals (12-25, owner), as pure rules: the words, figure and card. */
export const OUTCOME_SOURCE = 'hub_outcome';

export const STOP_REASON_LABEL: Record<StopReason, string> = {
  no_time: 'Not enough time or people',
  priorities_changed: 'Priorities changed',
  solved_another_way: 'Solved another way',
  not_right_idea: 'Not the right idea',
};

export const cardRef = (checkId: string, userId: number) =>
  `${checkId}:${userId}`;
export const checkOfRef = (ref: string) => ref.split(':')[0];

const clip = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;

export const firstSentence = (s: string): string =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s/)[0];

// ── The figure ───────────────────────────────────────────────────────────────

const SIGNAL_MAX = 600;

/**
 * The success signal as a question for the Analytics Agent; it refuses rather than offer a near
 * measure. Its query runs again after release, so the period must move with the day.
 */
export const figureQuestion = (signal: string): string =>
  `Over the last ${OUTCOME_LIMITS.ASK_AFTER_WEEKS * 7} days, what is the figure for the measure below? ` +
  'Count the period back from now(), never from a fixed date. ' +
  'Return one row of numbers with no breakdown. If the data does not hold this measure itself, ' +
  `refuse; never answer with a different one. The measure: ${clip(
    fenceScrub(signal).replace(/\s+/g, ' ').trim(),
    SIGNAL_MAX,
  )}`;

const MOVES = /\bnow\s*\(|\bcurrent_(date|timestamp)\b/i;
const FIXED_DATE = /\b\d{4}-\d{2}(-\d{2})?\b/;

/** Whether the figure's query, run on another day, covers the same number of days before it. */
export const canRepeat = (
  f: OutcomeFigure | null,
): f is OutcomeFigure & { sql: string } =>
  !!f?.value && !!f.sql && MOVES.test(f.sql) && !FIXED_DATE.test(f.sql);

const NUMBER = /^[^:]+: -?\d+(\.\d+)?$/;
const DAY = /^[^:]+: \d{4}-\d{2}-\d{2}$/;

export const noFigure = (why: string, now: Date): OutcomeFigure => ({
  value: null,
  source: null,
  at: now.toISOString(),
  why,
});

/** Only what the lookup returned, and only one row of numbers: a group's name is not a figure. */
export function figureFrom(
  out: AnalyticsTotalsAnswer,
  now: Date,
): OutcomeFigure {
  const line = out.ok && out.lines.length === 1 ? out.lines[0] : '';
  if (/figures withheld$/.test(line))
    return noFigure('Too few people to show a figure.', now);
  const parts = line.split(', ');
  if (
    !parts.some((p) => NUMBER.test(p)) ||
    !parts.every((p) => NUMBER.test(p) || DAY.test(p))
  )
    return noFigure('Analytics has no figure for this.', now);
  return {
    value: line,
    source: 'Analytics',
    at: now.toISOString(),
    why: null,
    ...(out.ok ? { sql: out.sql } : {}),
  };
}

const figureLine = (name: string, f: OutcomeFigure | null): string => {
  if (!f?.value) return `${name}: No figure.${f?.why ? ` ${f.why}` : ''}`;
  return `${name} (${[f.source, hubDayLabel(f.at)].filter(Boolean).join(', ')}): ${f.value}`;
};

// ── The card ─────────────────────────────────────────────────────────────────

export interface OutcomeCardFacts {
  id: string;
  round: number;
  code: string;
  title: string;
  problem: string;
  releasedAt: Date;
  figureBefore: OutcomeFigure | null;
  figureAfter: OutcomeFigure | null;
  /** 12-30: the page it was approved on and what the numbers say; its report is then asked for. */
  bet?: { page: OnePage; result: BetResult } | null;
}

const dayLine = (name: string, d: MetricDay | null, unit: string): string =>
  d
    ? `${name} (${hubDayLabel(new Date(`${d.measuredOn}T06:00:00Z`))}): ${withUnit(d.value, unit)}`
    : `${name}: Not measured.`;

/** What the numbers say, then what is asked of the builder. */
function betLines({ page, result: r }: { page: OnePage; result: BetResult }) {
  const test = page.check.kind === 'ab_test';
  return [
    `The bet: ${clip(betSentence(page), 700)}`,
    dayLine('Before', r.before, page.metric.unit),
    dayLine('Now', r.after, page.metric.unit),
    ...(test
      ? ['A winner stays on for everyone. Otherwise the test is removed.']
      : [
          `The numbers: ${r.verdict ? `${resultWords(r.verdict)} ` : ''}${r.why}`,
          ...(r.before && r.after
            ? ['Other things may have moved it too.']
            : []),
        ]),
    'Add a note: what happened, and what you would do differently.',
  ];
}

/** The question as one person's card. No answer is recommended: only people can tell. */
export function outcomeCard(
  c: OutcomeCardFacts,
  recipientUserId: number,
): NewDecisionCard {
  const L = DECISION_CARD_LIMITS;
  const option = (key: OutcomeAnswer, label: string, consequence?: string) => ({
    key,
    label,
    consequence,
  });
  const test = c.bet?.page.check.kind === 'ab_test';
  const ask = test
    ? 'What did the test show? '
    : 'Did this solve the problem? ';
  return {
    source: OUTCOME_SOURCE,
    externalRef: cardRef(c.id, recipientUserId),
    recipientUserId,
    title: `${ask}${clip(c.title, L.title.max - ask.length)}`,
    context: [
      `Problem: ${clip(firstSentence(fenceScrub(c.problem)), 400)}`,
      `Released ${hubDayLabel(c.releasedAt)}.`,
      ...(c.bet
        ? betLines(c.bet)
        : [
            figureLine('Before', c.figureBefore),
            figureLine('Now', c.figureAfter),
            ...(c.figureBefore?.value && c.figureAfter?.value
              ? ['Other things may have changed the figure too.']
              : []),
          ]),
    ].join('\n'),
    format: 'pick_one',
    options: [
      ...(test
        ? [
            option('yes', 'The change won', 'It stays on for everyone.'),
            option('partly', 'No clear winner', 'The test is removed.'),
            option('no', 'The change lost', 'The test is removed.'),
          ]
        : [
            option('yes', 'Yes'),
            option('partly', 'Partly'),
            option('no', 'No'),
          ]),
      option(
        'too_early',
        test ? 'It is still running' : 'Too early to tell',
        c.round < OUTCOME_LIMITS.ROUNDS_MAX
          ? `It is asked once more in ${OUTCOME_LIMITS.ASK_AFTER_WEEKS} weeks.`
          : "It isn't asked again.",
      ),
    ],
    sources: [{ label: c.code, url: hubPaths.opportunity(c.code) }],
    allowFreeText: true,
    priority: 'normal',
  };
}

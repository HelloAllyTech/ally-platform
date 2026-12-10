import { abilityFor, listToolName } from '../../chatbot/agent-tools/list-tools';
import { SWITCHES, switchFromEnv } from '../../chatbot/safety/switches';
import { MIN_SESSIONS_SHOWN } from '../../chatbot/sessions/session-results.service';
import type { ChatbotSettingsOverride } from '../../chatbot/type/chatbot.type';
import { PurposeId } from '../enum/bot-draft.enum';

/**
 * Good Bots phase 2: a good bot's success measure, what counts as a good conversation for it. The
 * Scorecard leads with it and the copilot's suggestions aim at it. Stored as
 * `chatbots.settings.successMeasure` (the registry field `successMeasure`); unset, the measure
 * suggested from what the bot is for is used, and shown as suggested.
 *
 * The rules here are pure; `SuccessMeasureService` counts the numbers.
 */

/** The measures a builder can pick today. */
export const SUCCESS_MEASURES = [
  'answered',
  'booked',
  'session_finished',
] as const;
export type SuccessMeasure = (typeof SUCCESS_MEASURES)[number];

/** The registry field it is written through. */
export const SUCCESS_MEASURE_FIELD = 'successMeasure';

/**
 * A rate needs this many conversations (or, for sessions, sessions started) in the week; below it
 * one chat moves it by ten points or more, so the count is shown with a note instead. The same 10
 * as the session results' own floor (`MIN_SESSIONS_SHOWN`), so the two never disagree.
 */
export const MIN_FOR_RATE = MIN_SESSIONS_SHOWN;

/** How each measure reads on the Scorecard. COPY: needs approval. */
export const MEASURE_COPY: Record<
  SuccessMeasure,
  { label: string; counts: string; unit: string }
> = {
  // COPY: needs approval
  answered: {
    label: 'Answered',
    counts:
      'Conversations where it answered and never said it didn’t know or passed the chat to a person. Chats with a crisis reply aren’t counted either way.',
    unit: 'conversations',
  },
  // COPY: needs approval
  booked: {
    label: 'Booked',
    counts:
      'Entries it added to your lists, like a booking or a callback request. The rate is the share of conversations where it added one.',
    unit: 'entries',
  },
  // COPY: needs approval
  session_finished: {
    label: 'Session finished',
    counts:
      'Guided sessions that reached the end, out of the sessions started.',
    unit: 'sessions',
  },
};

/** Why a measure is suggested, in the form and to the copilot. COPY: needs approval. */
const WHY: Record<SuccessMeasure, string> = {
  // COPY: needs approval
  answered: 'It answers questions.',
  // COPY: needs approval
  booked: 'It can add entries to a list.',
  // COPY: needs approval
  session_finished: 'It runs a guided session.',
};

/**
 * COPY: needs approval. "Rated helpful" waits for feedback from people (Good Bots phase 5), which
 * is what it would count.
 */
export const RATED_HELPFUL_LATER =
  'Rated helpful counts people’s answers to “Was this helpful?”, which good bots don’t ask yet. Pick answered, booked or session finished for now.';

/** What one bot is offered, and the measure suggested for it. */
export interface MeasureOptions {
  /** The measures it may pick, in order. */
  offered: SuccessMeasure[];
  suggested: SuccessMeasure;
  /** Why that one, in a line. */
  why: string;
}

/**
 * `booked` only for a bot with a list it can add entries to; `session_finished` only for a guided
 * session bot whose sessions are counted (session results on). The suggestion is the most specific
 * one offered: a session, then a list, else answered.
 */
export function measureOptions(input: {
  purpose: string | null | undefined;
  bookableLists: number;
  sessionsCounted: boolean;
}): MeasureOptions {
  const offered: SuccessMeasure[] = ['answered'];
  if (input.bookableLists > 0) offered.push('booked');
  if (input.purpose === PurposeId.SESSION && input.sessionsCounted) {
    offered.push('session_finished');
  }
  const suggested: SuccessMeasure = offered.includes('session_finished')
    ? 'session_finished'
    : offered.includes('booked')
      ? 'booked'
      : 'answered';
  return { offered, suggested, why: WHY[suggested] };
}

/** Whether guided sessions are counted on this platform (sessions and session results on). */
export const sessionsCounted = (
  env: Record<string, string | undefined> = process.env,
): boolean =>
  switchFromEnv(SWITCHES.sessions, env) &&
  switchFromEnv(SWITCHES.sessionResults, env);

type Query = (sql: string, params: unknown[]) => Promise<unknown>;

/**
 * The lists a bot adds entries to: not deleted, the list lets it write, and its Add is Do it (the
 * same test as the home's "It books into your … list", `AssistantHomeService.bookingLists`).
 */
export async function bookableListCount(
  query: Query,
  chatbotId: string,
  stored: ChatbotSettingsOverride | null | undefined,
): Promise<number> {
  // A lists query that fails reads as no list: booked is then not offered, never wrongly offered.
  const rows = await Promise.resolve()
    .then(() =>
      query(
        `SELECT key FROM collections
          WHERE chatbot_id = $1 AND deleted_at IS NULL AND agent_write AND kind = 'list'`,
        [chatbotId],
      ),
    )
    .catch(() => []);
  return (Array.isArray(rows) ? (rows as { key: string }[]) : []).filter(
    (list) => abilityFor(stored, listToolName('create', list.key)) === 'do_it',
  ).length;
}

/** One bot's options, read with `query` (the registry's and the Scorecard's data source). */
export async function measureOptionsFor(
  query: Query,
  chatbot: { id: string; purpose?: string | null; settings?: unknown },
): Promise<MeasureOptions> {
  const stored = chatbot.settings as ChatbotSettingsOverride | null | undefined;
  return measureOptions({
    purpose: chatbot.purpose,
    bookableLists: await bookableListCount(query, chatbot.id, stored),
    sessionsCounted: sessionsCounted(),
  });
}

/** The stored measure, or null when none is set (or a value this code doesn't know). */
export function storedMeasure(settings: unknown): SuccessMeasure | null {
  const value = (settings as { successMeasure?: unknown } | null)
    ?.successMeasure;
  return (SUCCESS_MEASURES as readonly unknown[]).includes(value)
    ? (value as SuccessMeasure)
    : null;
}

/**
 * The registry's check of a value on its own: one of the measures, or null to go back to the
 * suggestion. Returns the refusal's words, or null when it is fine.
 */
export function measureValueProblem(value: unknown): string | null {
  if (value === null) return null;
  if (value === 'rated_helpful') return RATED_HELPFUL_LATER;
  if ((SUCCESS_MEASURES as readonly unknown[]).includes(value)) return null;
  // COPY: needs approval
  return 'The success measure is one of: answered, booked, session_finished.';
}

/**
 * The check against the bot: a measure it isn't offered is refused, saying what it needs. Null
 * (back to the suggestion) and the value it already has are always fine.
 */
export function measureFitProblem(
  value: unknown,
  options: MeasureOptions,
  current: unknown,
): string | null {
  if (value === null || value === current) return null;
  if (options.offered.includes(value as SuccessMeasure)) return null;
  // COPY: needs approval
  if (value === 'booked') {
    return 'Booked needs a list it can add entries to. Let it add to one of its lists first.';
  }
  // COPY: needs approval
  return 'Session finished is for a good bot that runs a guided session.';
}

/** The form's choices: what it is offered, and the value it has even if no longer offered. */
export function measureChoices(
  options: MeasureOptions,
  current: SuccessMeasure | null,
): { value: string; label: string }[] {
  const values = [
    ...options.offered,
    ...(current && !options.offered.includes(current) ? [current] : []),
  ];
  return values.map((value) => ({
    value,
    label: MEASURE_COPY[value].label,
  }));
}

/** One week of the measure. */
export interface MeasureWeek {
  /** What it counts (null: hidden, too few sessions to show any count). */
  count: number | null;
  /** What the rate is out of: conversations, or sessions started. */
  base: number;
  /** Per cent of `base`; null under `MIN_FOR_RATE`. */
  rate: number | null;
}

/**
 * A week from its counts. `rateOf` is what the rate is worked out from when it isn't the count
 * itself (booked: conversations with an entry, not entries). `hideCount`: under the floor the
 * count is held back too (sessions: so no count points to a person).
 */
export function measureWeek(
  count: number,
  base: number,
  { rateOf = count, hideCount = false } = {},
): MeasureWeek {
  const enough = base >= MIN_FOR_RATE;
  return {
    count: enough || !hideCount ? count : null,
    base,
    rate:
      enough && base > 0
        ? Math.min(100, Math.round((rateOf / base) * 100))
        : null,
  };
}

/** The Scorecard's success measure (`GET :id/scorecard` → `measure`). */
export interface SuccessMeasureView {
  measure: SuccessMeasure;
  label: string;
  /** What counts, in one plain line. */
  counts: string;
  unit: string;
  /** Nothing is set: this is the suggestion, and why. */
  suggested: boolean;
  why: string | null;
  /** False when it can't be counted here (sessions not counted); the weeks are then empty. */
  available: boolean;
  thisWeek: MeasureWeek;
  lastWeek: MeasureWeek;
  /** This week's rate minus last week's, in points; null unless both have a rate. */
  change: number | null;
  /** Too few this week to show a rate. */
  thin: boolean;
}

export function measureView(
  measure: SuccessMeasure,
  options: { suggested: boolean; why: string | null; available: boolean },
  thisWeek: MeasureWeek,
  lastWeek: MeasureWeek,
): SuccessMeasureView {
  return {
    measure,
    ...MEASURE_COPY[measure],
    suggested: options.suggested,
    why: options.suggested ? options.why : null,
    available: options.available,
    thisWeek,
    lastWeek,
    change:
      thisWeek.rate !== null && lastWeek.rate !== null
        ? thisWeek.rate - lastWeek.rate
        : null,
    thin: thisWeek.rate === null,
  };
}

/**
 * The measure in one line, for the copilot's catch-up and "since you last looked", or null when
 * there is no number to give (nothing this week, or not counted). Deterministic: no model.
 * COPY: needs approval.
 */
export function measureLine(view: SuccessMeasureView | null): string | null {
  if (!view || !view.available) return null;
  const { thisWeek: w, lastWeek: l } = view;
  if (!w.base && !w.count) return null;
  const head = `Success measure, ${view.label.toLowerCase()}${view.suggested ? ' (suggested)' : ''}`;
  if (w.count === null) {
    return `${head}: ${w.base} session${w.base === 1 ? '' : 's'} started this week, too few to show more.`;
  }
  const booked = view.measure === 'booked';
  const outOf = booked
    ? `${w.count} ${w.count === 1 ? 'entry' : 'entries'} from ${w.base} conversation${w.base === 1 ? '' : 's'} this week`
    : `${w.count} of ${w.base} ${view.unit} this week`;
  if (w.rate === null) {
    return `${head}: ${outOf}, too few conversations to show a rate.`;
  }
  const rate = booked ? `${w.rate}% of conversations added one` : `${w.rate}%`;
  const change =
    view.change === null
      ? l.count !== null
        ? `; last week ${l.count}`
        : ''
      : view.change === 0
        ? ', the same as last week'
        : `, ${view.change > 0 ? 'up' : 'down'} ${Math.abs(view.change)} point${Math.abs(view.change) === 1 ? '' : 's'} on last week`;
  return `${head}: ${outOf} (${rate})${change}.`;
}

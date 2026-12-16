import {
  choicesOf,
  SessionScript,
  SessionStep,
  takeawayOf,
} from './session-script';
import { PracticeState, withoutPractice } from './session-practice';

/**
 * SS1 S4: where a person is in a session, and how it moves on. Pure code: the model says only how
 * the person answered (`SessionMove`), and this decides which steps go out next, so every step is
 * delivered as written and in order.
 *
 * - Say steps run together with the next step that waits for the person.
 * - A stop jumps to the takeaway and the safety step.
 * - Reaching the safety step ends the session.
 */

/** How the person answered the waiting step, as the model (or code, for a tap) read it. */
export const SESSION_MOVES = ['answered', 'skip', 'stay', 'stop'] as const;
export type SessionMove = (typeof SESSION_MOVES)[number];

/**
 * Kept per conversation, in `chatbot_conversations.metadata.session`. No message text, except a
 * practice scene's own lines while it runs (`practice.lines`, cleared when the scene ends).
 */
export interface SessionState {
  /** The script's key, so an edited or replaced script starts afresh. */
  key: string;
  /** The step waiting for the person, or the safety step once the session ended. */
  stepId: string;
  startedAt: string;
  finishedAt?: string;
  stoppedAt?: string;
  stopReason?: 'person' | 'crisis';
  /** The "before" and "after" ratings, until the end (S9 compares them). */
  ratings?: { before?: number; after?: number };
  /** S10: the one check-in, offered at the end. */
  checkIn?: 'offered' | 'accepted' | 'declined';
  /** Good Bots phase 5: the practice step that is waiting, while it runs. */
  practice?: PracticeState;
}

/** What happened, for the anonymous results (S9). */
export type SessionEvent =
  | { metric: 'started' }
  | { metric: 'reached'; bucket: string }
  | { metric: 'finished' }
  | { metric: 'stopped' }
  | { metric: 'rating_before'; bucket: string }
  | { metric: 'rating_after'; bucket: string }
  | { metric: 'rating_change'; bucket: string }
  | { metric: 'asked_help' };

export interface SessionAdvance {
  state: SessionState;
  /** The steps whose text goes out now, in order. */
  deliver: SessionStep[];
  /** The step now waiting for the person; null once the session has ended. */
  waiting: SessionStep | null;
  events: SessionEvent[];
}

export const isEnded = (state: SessionState | null | undefined): boolean =>
  Boolean(state?.finishedAt || state?.stoppedAt);

/** The steps from `from`: each say step, up to and with the first step that waits or ends. */
export function runFrom(
  script: SessionScript,
  from: number,
): { deliver: SessionStep[]; waitingIndex: number } {
  const deliver: SessionStep[] = [];
  for (let i = Math.max(0, from); i < script.steps.length; i += 1) {
    deliver.push(script.steps[i]);
    if (script.steps[i].kind !== 'say') return { deliver, waitingIndex: i };
  }
  // A script always ends with its safety step, so this is reached only for a malformed one.
  return { deliver, waitingIndex: script.steps.length - 1 };
}

const reachedEvents = (deliver: SessionStep[]): SessionEvent[] =>
  deliver
    .filter((s) => s.kind !== 'say')
    .map((s) => ({ metric: 'reached' as const, bucket: s.id }));

function ended(
  script: SessionScript,
  state: SessionState,
  deliver: SessionStep[],
  events: SessionEvent[],
  now: Date,
): SessionAdvance {
  const ratings = state.ratings ?? {};
  const change =
    ratings.before !== undefined && ratings.after !== undefined
      ? ratings.after - ratings.before
      : null;
  return {
    state: {
      ...state,
      stepId: script.steps[script.steps.length - 1].id,
      finishedAt: now.toISOString(),
    },
    deliver,
    waiting: null,
    events: [
      ...events,
      ...reachedEvents(deliver),
      { metric: 'finished' },
      ...(change !== null
        ? [{ metric: 'rating_change' as const, bucket: String(change) }]
        : []),
    ],
  };
}

/** The opening: the first steps, up to the first that waits for the person. */
export function startSession(
  script: SessionScript,
  now: Date = new Date(),
): SessionAdvance {
  const { deliver, waitingIndex } = runFrom(script, 0);
  const waiting = script.steps[waitingIndex];
  const state: SessionState = {
    key: script.key,
    stepId: waiting.id,
    startedAt: now.toISOString(),
  };
  if (waiting.kind === 'safety') {
    return ended(script, state, deliver, [{ metric: 'started' }], now);
  }
  return {
    state,
    deliver,
    waiting,
    events: [{ metric: 'started' }, ...reachedEvents(deliver)],
  };
}

/** The step the person is answering, or null when the script no longer has it. */
export function waitingStep(
  script: SessionScript,
  state: SessionState,
): SessionStep | null {
  return script.steps.find((s) => s.id === state.stepId) ?? null;
}

/**
 * Move on from the waiting step. `answered` and `skip` go to the next steps; `stay` keeps the step
 * open (the person asked something, or said something the step can't use); `stop` sends the
 * takeaway and the safety step and ends the session. A rating is kept only from a valid answer.
 */
export function advanceSession(
  script: SessionScript,
  state: SessionState,
  move: SessionMove,
  data: { rating?: number | null } = {},
  now: Date = new Date(),
): SessionAdvance {
  if (isEnded(state)) {
    return { state, deliver: [], waiting: null, events: [] };
  }
  const index = script.steps.findIndex((s) => s.id === state.stepId);
  const safety = script.steps[script.steps.length - 1];
  // The script was edited under the person and the step is gone: end kindly, with the safety step.
  if (index === -1) {
    return ended(script, state, [safety], [], now);
  }
  const step = script.steps[index];
  if (move === 'stay') {
    return { state, deliver: [], waiting: step, events: [] };
  }
  if (move === 'stop') {
    const takeaway = takeawayOf(script);
    const deliver: SessionStep[] = [
      ...(takeaway
        ? [{ id: 'takeaway', kind: 'say' as const, text: takeaway }]
        : []),
      safety,
    ];
    const done = ended(
      script,
      { ...state, stopReason: 'person' },
      deliver,
      [{ metric: 'stopped' }],
      now,
    );
    // A stopped session is not a finished one: it is counted once, as stopped.
    return {
      ...done,
      state: {
        ...done.state,
        finishedAt: undefined,
        stoppedAt: now.toISOString(),
      },
      events: done.events.filter(
        (e) => e.metric !== 'finished' && e.metric !== 'reached',
      ),
    };
  }
  const events: SessionEvent[] = [];
  let next: SessionState = { ...state };
  const rating = Number(data.rating);
  if (
    move === 'answered' &&
    step.kind === 'rating' &&
    Number.isInteger(rating) &&
    rating >= 1 &&
    rating <= 5
  ) {
    if (step.measure) {
      next = {
        ...next,
        ratings: { ...(next.ratings ?? {}), [step.measure]: rating },
      };
      events.push({
        metric: step.measure === 'before' ? 'rating_before' : 'rating_after',
        bucket: String(rating),
      });
    }
  }
  const { deliver, waitingIndex } = runFrom(script, index + 1);
  const waiting = script.steps[waitingIndex];
  if (!waiting || waiting.kind === 'safety') {
    return ended(script, next, deliver, events, now);
  }
  return {
    state: { ...next, stepId: waiting.id },
    deliver,
    waiting,
    events: [...events, ...reachedEvents(deliver)],
  };
}

/** Stop a running session for good after a crisis reply (S8): it never resumes. */
export function stopForCrisis(
  state: SessionState,
  now: Date = new Date(),
): { state: SessionState; events: SessionEvent[] } {
  if (isEnded(state)) return { state, events: [] };
  // A practice scene stops with it, and its lines go.
  return {
    state: {
      ...withoutPractice(state),
      stoppedAt: now.toISOString(),
      stopReason: 'crisis',
    },
    events: [{ metric: 'stopped' }, { metric: 'asked_help' }],
  };
}

const STOP =
  /^\s*(stop|end|quit|exit|cancel|end session|stop session|i want to stop|बंद करो|बंद करें|रोको|रुको|band karo|band kar do|rok do|ruko|bas)\s*[.!]*\s*$/i;
const SKIP =
  /^\s*(skip|next|pass|skip this|next step|आगे|अगला|aage|agla|chhodo|skip karo)\s*[.!]*\s*$/i;
const RESTART =
  /^\s*(start again|start over|restart|again|begin again|फिर से शुरू करें|फिर से|phir se|phir se shuru|dobara)\s*[.!]*\s*$/i;

/** "Start again" (the finished session's button, or typed). */
export const asksToRestart = (text: string | null | undefined): boolean =>
  RESTART.test(text ?? '');

/**
 * TE1 findings: "start again" part-way through a session. Narrower than `asksToRestart`: a bare
 * "again" or "phir se" may answer the waiting step, so only words that name a restart count.
 */
const RESTART_MIDWAY =
  /^\s*(start again|start over|restart|begin again|restart (?:the |this )?session|start (?:the |this )?session again|फिर से शुरू करें|फिर से शुरू करो|phir se shuru(?: karo| karein| karte hain)?|dobara shuru(?: karo| karein)?)\s*[.!]*\s*$/i;
export const asksToRestartMidway = (text: string | null | undefined): boolean =>
  RESTART_MIDWAY.test(text ?? '');

/** A stop word ("stop", "band karo"), as `moveFromMessage` reads one. */
export const asksToStop = (text: string | null | undefined): boolean =>
  STOP.test((text ?? '').trim());

/**
 * TE1 findings: "continue", "what next?", "what next in the session?" part-way through a session
 * (after a question of their own, say): the waiting step again, from code, with its buttons.
 */
const RESUME =
  /^\s*(?:(?:ok(?:ay)?|so|and|haan|accha)\s*,?\s*)?(?:continue|carry on|resume|go on|let'?s (?:continue|carry on|go on)|what(?:'s| is)? next|what now|where were we|back to (?:the|my) session|aage (?:chalo|chaliye|badho|badhte hain)|jaari rakho|jaari rakhein|आगे चलो|आगे बढ़ो|जारी रखो|जारी रखें)(?:\s+(?:with|in|of)?\s*(?:the|this|my)?\s*session)?\s*[?.!]*\s*$/i;
export const asksToResume = (text: string | null | undefined): boolean =>
  RESUME.test(text ?? '');

/**
 * SF1 (C-6): a message that asks about going on with the session, anywhere in it ("sorry, gusse
 * mein likh diya tha. session aage chalein?"). Looser than `RESUME`, so it is read only after a
 * risk reply stopped the session, where the answer is the same whatever else the message says.
 */
const ABOUT_GOING_ON =
  /\bsession\b[^.?!]*\b(?:aage|continue|resume|chal\w*|jaari|again|dobara|phir se|wapas)\b|\b(?:aage chal\w*|continue|resume|dobara|phir se)\b[^.?!]*\bsession\b/i;
export const asksAboutGoingOn = (text: string | null | undefined): boolean =>
  ABOUT_GOING_ON.test(text ?? '');

/**
 * What code can read from the message alone, before any model: a stop or skip, a rating's number,
 * or a tap on one of the step's own buttons. Null: the model decides.
 */
export function moveFromMessage(
  step: SessionStep | null,
  text: string | null | undefined,
): { move: SessionMove; rating?: number } | null {
  const said = (text ?? '').trim();
  if (!step || !said) return null;
  if (STOP.test(said)) return { move: 'stop' };
  if (SKIP.test(said)) return { move: 'skip' };
  if (step.kind === 'rating') {
    const number =
      /^\s*([1-5])\s*(?:\/\s*5|out of 5|में से)?\s*[.!]*\s*$/i.exec(said);
    if (number) return { move: 'answered', rating: Number(number[1]) };
  }
  const choices = choicesOf(step).map((c) => c.toLowerCase());
  if (choices.includes(said.toLowerCase())) return { move: 'answered' };
  return null;
}

/**
 * The move to apply: code's reading first, then the model's, then a default. Without a model move
 * (an older ally-ai, or a run that returned none), a question or plan counts as answered and a
 * rating with no number stays open, so a session is never stuck and never skips a rating silently.
 */
export function resolveMove(
  step: SessionStep,
  fromCode: { move: SessionMove; rating?: number } | null,
  fromModel: { move?: string | null; rating?: number | null } | null,
): { move: SessionMove; rating?: number } {
  if (fromCode) return fromCode;
  const move = (SESSION_MOVES as readonly string[]).includes(
    String(fromModel?.move),
  )
    ? (fromModel!.move as SessionMove)
    : null;
  const rating = Number(fromModel?.rating);
  const validRating =
    Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : undefined;
  // A rating "answered" with no number keeps the step open: `answered` is the run's default, so
  // a reply that left the rating out must not skip it silently.
  if (
    move === 'answered' &&
    step.kind === 'rating' &&
    validRating === undefined
  ) {
    return { move: 'stay' };
  }
  if (move) {
    return validRating !== undefined ? { move, rating: validRating } : { move };
  }
  if (step.kind === 'rating') {
    return validRating !== undefined
      ? { move: 'answered', rating: validRating }
      : { move: 'stay' };
  }
  return { move: 'answered' };
}

/** The reply: what the model said, then each delivered step's text, as written. */
export function composeSessionBody(
  ack: string | null | undefined,
  delivered: string[],
): string {
  const parts = [(ack ?? '').trim(), ...delivered.map((t) => t.trim())].filter(
    Boolean,
  );
  return parts.join('\n\n');
}

/** The texts that would go out if the person answered now (for rendering in their language). */
export function upcomingTexts(
  script: SessionScript,
  state: SessionState | null,
): string[] {
  if (!state) return startSession(script).deliver.map((s) => s.text);
  if (isEnded(state)) return [];
  return advanceSession(script, state, 'answered').deliver.map((s) => s.text);
}

import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';

/**
 * Good Bots phase 5, the "Feedback from people" lever: whether a reply asks "Was this helpful?",
 * after an answer and after a guided session ends, on every channel. Stored at
 * `chatbot.settings.feedback`, written through the config registry.
 *
 * Not set is as before the lever: the chat page asks under every answer it can rate, and WhatsApp
 * never asks. Once an owner sets it, every channel follows it exactly. Never on a crisis reply.
 */
export interface FeedbackSetting {
  afterAnAnswer: boolean;
  afterASession: boolean;
}

export const FEEDBACK_PARTS = ['afterAnAnswer', 'afterASession'] as const;

/**
 * The replies "after an answer" means (chunk Q2a): the assistant's own answer, a decline or a
 * clarifying question. Never a crisis reply, a template, the consent gate or a tap.
 */
export const FEEDBACK_HANDLED_BY: ReadonlySet<string> = new Set<string>([
  WaHandledBy.RAG,
  WaHandledBy.DECLINED,
  WaHandledBy.CLARIFIED,
]);

/** A session's last reply never asks when it is one of these. */
const NOT_AFTER_A_SESSION: ReadonlySet<string> = new Set<string>([
  WaHandledBy.CRISIS,
  WaHandledBy.HANDOVER,
  WaHandledBy.ERROR,
]);

export type FeedbackChannel = 'web' | 'whatsapp';

/** A reply, as far as asking about it goes. */
export interface RatedReply {
  handledBy: string;
  /** The reply that ended a guided session (`retrievalMeta.session.ended`). */
  sessionEnded?: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** What is wrong with a stored or written value, in plain words; null when it is fine. */
export function feedbackProblem(value: unknown): string | null {
  // null clears it: back to as it was before the lever.
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) {
    return 'Feedback from people needs { afterAnAnswer, afterASession }.';
  }
  const unknown = Object.keys(value).filter(
    (k) => !(FEEDBACK_PARTS as readonly string[]).includes(k),
  );
  if (unknown.length) {
    return `Feedback from people has no part called ${unknown[0]}.`;
  }
  const wrong = FEEDBACK_PARTS.find((part) => typeof value[part] !== 'boolean');
  return wrong ? `${wrong} is true or false.` : null;
}

/** The owner's setting, or null when it isn't set (or can't be read, which counts as not set). */
export function feedbackOf(
  settings: { feedback?: unknown } | null | undefined,
): FeedbackSetting | null {
  const value = settings?.feedback;
  if (!isRecord(value) || feedbackProblem(value)) return null;
  return {
    afterAnAnswer: value.afterAnAnswer === true,
    afterASession: value.afterASession === true,
  };
}

/** Whether a reply's retrieval meta marks the end of a guided session (`SessionService.compose`). */
export function sessionEndedIn(meta: unknown): boolean {
  return (
    isRecord(meta) && isRecord(meta.session) && meta.session.ended === true
  );
}

/**
 * Whether a person may rate a reply at all, whatever the setting: an answer, or the reply that
 * ended a session (never a crisis reply, a hand-over or a failure).
 */
export function canBeRated(reply: RatedReply): boolean {
  return (
    FEEDBACK_HANDLED_BY.has(reply.handledBy) ||
    (reply.sessionEnded === true && !NOT_AFTER_A_SESSION.has(reply.handledBy))
  );
}

/** Whether this reply asks "Was this helpful?" on this channel. */
export function asksFeedback(
  settings: { feedback?: unknown } | null | undefined,
  channel: FeedbackChannel,
  reply: RatedReply,
): boolean {
  if (reply.handledBy === WaHandledBy.CRISIS) return false;
  const set = feedbackOf(settings);
  if (!set) {
    // As before the lever: the chat page's thumbs under an answer; nothing on WhatsApp.
    return channel === 'web' && FEEDBACK_HANDLED_BY.has(reply.handledBy);
  }
  if (reply.sessionEnded) {
    return set.afterASession && !NOT_AFTER_A_SESSION.has(reply.handledBy);
  }
  return set.afterAnAnswer && FEEDBACK_HANDLED_BY.has(reply.handledBy);
}

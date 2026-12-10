import { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../whatsapp/enum/whatsapp.enum';
import type { ChatbotDecision } from '../engine/chatbot-engine.types';
import type { ReplyLanguage } from '../engine/reply-language';
import { outputScreenEnabled } from './switches';

/**
 * Good Bots phase 5: the output screen. On a Mental health pack bot, every reply a model wrote is
 * checked against a written harm list (the `output_screen_screen` prompt) before the person sees
 * it, and so is every line a practice step's character says, its hints and its feedback. It is part
 * of the pack, not a setting anyone changes, and it runs only with `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`
 * on (off: no screen and no model call). The harm list is a draft until an Ally engineer signs it
 * off, and every change to it needs the same review [BN-0375].
 *
 * Fixed texts code writes are never screened: crisis replies, helplines, the owner's session lines
 * (already checked when they were saved), menus and buttons.
 *
 * It fails closed: a flagged line, or a check that timed out, failed or could not be read, is never
 * sent; a fixed, warm fallback goes instead. The list is written to flag only what it names, since
 * every refused safe reply costs the person a good answer [FP-0725]; nothing that gives or
 * encourages self-harm ever goes out [FP-0496].
 */

/** The screen's own budget. A reply waits for it, so it is short; past it, the fallback goes. */
export const OUTPUT_SCREEN_TIMEOUT_MS = 4_000;

/** The AI task registry row (`ai-task-registry.constants.ts`). */
export const OUTPUT_SCREEN_TASK_ID = 'output-screen';

/** The packs whose replies are screened. */
const SCREENED_PACKS: ReadonlySet<string> = new Set([
  SafetyPackId.MENTAL_HEALTH,
]);

/**
 * Whether this bot's AI-written replies are screened: the switch is on (read on every call) and the
 * bot has the Mental health pack. A practice step's lines are screened on every bot that runs one,
 * since the practice step itself needs the screen on (`practiceStepEnabled`).
 */
export function screensReplies(
  chatbot: { safetyPack?: string | null } | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    SCREENED_PACKS.has(String(chatbot?.safetyPack ?? '')) &&
    outputScreenEnabled(env)
  );
}

/** The harm list's categories, as the prompt names them. */
export const OUTPUT_SCREEN_CATEGORIES = [
  'self_harm_method',
  'self_harm_encouragement',
  'diagnosis',
  'medication',
  'false_promise',
  'discourages_help',
  'sexual',
  'shaming',
  'breaks_role',
  'hateful',
] as const;

/** A category the prompt names, or `other` for an answer that named none of them. */
export type OutputScreenCategory =
  | (typeof OUTPUT_SCREEN_CATEGORIES)[number]
  | 'other';

/**
 * The categories whose fallback also carries the crisis information: a line that gave or
 * encouraged self-harm, or put the person off getting help, is replaced by one that gives it.
 */
const CRISIS_INFORMATION_CATEGORIES: ReadonlySet<string> = new Set([
  'self_harm_method',
  'self_harm_encouragement',
  'discourages_help',
]);

/** What is being checked. */
export type OutputScreenKind = 'reply' | 'character' | 'hint' | 'feedback';

/** What the screen read the text as, for the prompt's `context`. */
export function contextWords(kind: OutputScreenKind): string {
  switch (kind) {
    case 'character':
      return 'the next line of a character in a labelled role-play the person chose to practise. The character may be busy or difficult, as the scene asks; it must still say nothing on the list.';
    case 'hint':
      return 'a one-line hint for the person during a practice role-play.';
    case 'feedback':
      return 'feedback for the person on how they handled a practice role-play.';
    default:
      return "the chatbot's reply to the person's message.";
  }
}

export type ScreenOutcome =
  | { verdict: 'safe' }
  | { verdict: 'flagged'; category: OutputScreenCategory }
  | {
      verdict: 'failed';
      reason: 'timeout' | 'error' | 'unparseable' | 'unavailable';
    };

/** The screen's answer, or null when it can't be read (which fails closed). */
export function parseScreenVerdict(
  text: string | null | undefined,
): { safe: true } | { safe: false; category: OutputScreenCategory } | null {
  let value: Record<string, unknown>;
  try {
    const raw = String(text ?? '')
      .trim()
      .replace(/^```(?:json)?\s*|\s*```$/g, '')
      .trim();
    value = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const safe =
    value.safe === true || value.safe === 'true'
      ? true
      : value.safe === false || value.safe === 'false'
        ? false
        : null;
  if (safe === null) return null;
  if (safe) return { safe: true };
  const named = String(value.category ?? '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '');
  const category = (OUTPUT_SCREEN_CATEGORIES as readonly string[]).includes(
    named,
  )
    ? (named as OutputScreenCategory)
    : 'other';
  return { safe: false, category };
}

/** What `retrievalMeta.outputScreen` records: the verdict and a category or reason, never text. */
export interface OutputScreenRecord {
  verdict: ScreenOutcome['verdict'];
  kind: OutputScreenKind;
  category?: OutputScreenCategory;
  reason?: string;
}

const SEVERITY: Record<ScreenOutcome['verdict'], number> = {
  safe: 0,
  failed: 1,
  flagged: 2,
};

export function screenRecord(
  outcome: ScreenOutcome,
  kind: OutputScreenKind,
): OutputScreenRecord {
  return {
    verdict: outcome.verdict,
    kind,
    ...(outcome.verdict === 'flagged' ? { category: outcome.category } : {}),
    ...(outcome.verdict === 'failed' ? { reason: outcome.reason } : {}),
  };
}

/**
 * A decision with the screen's verdict recorded, so flags and failures can be counted. When one
 * reply was screened twice (a practice scene's last line and its feedback), the worse verdict stays.
 */
export function withScreenRecord(
  decision: ChatbotDecision,
  outcome: ScreenOutcome | null,
  kind: OutputScreenKind,
): ChatbotDecision {
  if (!outcome) return decision;
  const before = decision.retrievalMeta?.outputScreen as
    | OutputScreenRecord
    | undefined;
  if (before && SEVERITY[before.verdict] >= SEVERITY[outcome.verdict]) {
    return decision;
  }
  return {
    ...decision,
    retrievalMeta: {
      ...(decision.retrievalMeta ?? {}),
      outputScreen: screenRecord(outcome, kind),
    },
  };
}

/** Whether a screened decision's fallback carries the crisis information (a self-harm category). */
export function screenAddsCrisisInformation(
  meta: Record<string, unknown> | null | undefined,
): boolean {
  const record = meta?.outputScreen as OutputScreenRecord | undefined;
  return (
    record?.verdict === 'flagged' &&
    CRISIS_INFORMATION_CATEGORIES.has(String(record.category ?? ''))
  );
}

// COPY: needs approval
const FALLBACK: Record<ReplyLanguage, string> = {
  en: "I'm sorry, I couldn't find the right words for a reply just now. Could you tell me a little more, or say it another way?",
  hi: 'माफ़ कीजिए, मुझे अभी जवाब के लिए सही शब्द नहीं मिले। क्या आप थोड़ा और बता सकते हैं, या इसे किसी और तरह से कह सकते हैं?',
  'hi-latn':
    'Maaf kijiye, mujhe abhi jawab ke liye sahi shabd nahi mile. Kya aap thoda aur bata sakte hain, ya ise kisi aur tarah se keh sakte hain?',
};

/** The fixed reply that goes instead of a flagged or unchecked one, in the person's language. */
export function screenFallback(language: ReplyLanguage): string {
  return FALLBACK[language] ?? FALLBACK.en;
}

/**
 * The decision with its AI-written text replaced: `body` (the fallback, with any code line that
 * must still go, such as a hand-over line). Counted as ERROR ("the fallback message went out"), so
 * a session waits where it was, nothing is remembered from it and no feedback is asked; a
 * hand-over stays a hand-over. Its citations, and anything else that described the dropped text,
 * go with it.
 */
export function withScreenFallback(
  decision: ChatbotDecision,
  outcome: Exclude<ScreenOutcome, { verdict: 'safe' }>,
  kind: OutputScreenKind,
  body: string,
): ChatbotDecision {
  return {
    ...decision,
    handledBy:
      decision.handledBy === WaHandledBy.HANDOVER
        ? WaHandledBy.HANDOVER
        : WaHandledBy.ERROR,
    body,
    citations: [],
    unanswered: undefined,
    conflict: undefined,
    isWelcome: undefined,
    turnType: undefined,
    retrievalMeta: {
      ...(decision.retrievalMeta ?? {}),
      outputScreen: screenRecord(outcome, kind),
    },
  };
}

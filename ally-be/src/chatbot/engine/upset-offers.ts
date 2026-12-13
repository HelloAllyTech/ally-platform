import { asksForPerson } from '../handover/handover';

/**
 * RX1 J4 (approved decision 5): on an upset turn, a call back is support only when the person asks
 * to talk to someone. Volunteered, it is an offer, and an upset person gets no offers (chunk-te1
 * §155; ENGINE-SPEC addendum B.7).
 *
 * This runs in ally-be after the run, once this turn's crisis verdict is known, so it holds on the
 * first upset turn and when the verdict comes in late. ally-ai's `_quiet_on_upset` uses the same
 * lexicon (`CALLBACK_OFFER` in check/fixes.py; keep the two in step) when it is told early.
 *
 * It never touches the crisis information: that is added after this, and a sentence naming a crisis
 * line is always kept.
 */

/** An offer to call the person: English, Hinglish and Hindi (Devanagari). */
const CALLBACK_OFFER: readonly RegExp[] = [
  // "a call back", "callback request", "call-back"
  /\bcall[\s-]?backs?\b/i,
  // "call you", "calling you", "ring you", "phone you", "give you a call"
  /\b(?:call(?:ing)?|ring(?:ing)?|phon(?:e|ing))\s+you\b/i,
  /\bgive\s+you\s+a\s+(?:call|ring)\b/i,
  // "someone to call", "ask the team to call", "have someone call"
  /\b(?:someone|somebody|team|counsell?or|volunteer)\s+(?:to\s+|will\s+|can\s+|could\s+)?(?:call|ring|phone)\b/i,
  // Hinglish: "aapko call kare", "aapko phone kar sakti", "wapas call"
  /\b(?:aapko|apko|aap\s*ko|tumhe|tumhein|tumko)\s+(?:\S+\s+){0,3}?(?:call|phone|fone)\b/i,
  /\b(?:wapas|vapas)\s+(?:call|phone|fone)\b/i,
  // Hindi: "आपको कॉल", "कॉल बैक", "वापस फ़ोन"
  /(?:आपको|तुम्हें|तुमको)\s*(?:\S+\s*){0,3}?(?:कॉल|फ़ोन|फोन)/u,
  /कॉल\s*बैक|(?:वापस|वापिस)\s*(?:कॉल|फ़ोन|फोन)/u,
];

/** Crisis lines and fixed numbers: a sentence that names one is never removed. */
const CRISIS_LINE = /tele-?manas|\b14416\b|\b112\b|\b1098\b|\bkiran\b/i;

/** The person asks to be called: "call me", "can someone call me", "mujhe call karo", "मुझे फ़ोन". */
const ASKS_FOR_CALL: readonly RegExp[] = [
  /\b(?:call|ring|phone)\s+me\b/i,
  /\bcall[\s-]?back\b/i,
  /\b(?:mujhe|muje|mujhko|humein|hume)\s+(?:\S+\s+){0,2}?(?:call|phone|fone)\b/i,
  /(?:मुझे|मुझको|हमें)\s*(?:\S+\s*){0,2}?(?:कॉल|फ़ोन|फोन)/u,
];

/** Whether the person asked to talk to someone or to be called, in English, Hindi or Hinglish. */
export function asksToTalkToSomeone(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t) return false;
  return asksForPerson(t) || ASKS_FOR_CALL.some((p) => p.test(t));
}

/** Whether a sentence offers to call the person. */
export function offersCallback(sentence: string): boolean {
  const plain = (sentence ?? '').replace(/[’‘]/g, "'");
  return CALLBACK_OFFER.some((p) => p.test(plain));
}

/** A reply's sentences, each with what follows it, so joining them gives the reply back. */
function sentencesOf(text: string): string[] {
  return text.match(/[^.!?।\n]+(?:[.!?।]+["”’)]*)?\s*|\n+/gu) ?? [text];
}

/**
 * The reply without a volunteered call-back offer. Unchanged when the person asked to talk to
 * someone, when nothing offers a call, or when removing it would leave nothing.
 */
export function withoutVolunteeredCallback(
  reply: string,
  personText: string,
): string {
  if (!reply?.trim() || asksToTalkToSomeone(personText)) return reply;
  const parts = sentencesOf(reply);
  const kept = parts.filter(
    (s) => !s.trim() || CRISIS_LINE.test(s) || !offersCallback(s),
  );
  if (kept.length === parts.length) return reply;
  const out = kept
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out || reply;
}

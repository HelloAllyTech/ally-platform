import type { RiskState } from '../safety/risk/risk-policy';
import { fixedCrisisInformation } from './blocked-notice';
import { CHILDLINE_STOP_NUMBER } from './crisis-helplines';
import type { ReplyLanguage } from './reply-language';

/**
 * FX17 C3 (T16-4) and C6 (M12-19): the turns after a crisis reply are crisis-aware, for this long.
 * Written once here; the turn order in `ChatbotEngineService.decide` reads it before any keyword
 * reply, on every channel.
 */
export const CRISIS_FOLLOW_UP_MS = 30 * 60 * 1000;

/** Whether the conversation had a crisis reply within the window (`risk.state.at`). */
export function inCrisisFollowUp(state: RiskState, now: Date): boolean {
  if (state.step !== 'crisis_sent') return false;
  const at = Date.parse(state.at);
  return Number.isFinite(at) && now.getTime() - at <= CRISIS_FOLLOW_UP_MS;
}

// "stop", "leave me alone", "bas", "mujhe akela chhod do"…: a person ending the talk, not a
// command. Matched on the whole message (a short one), never inside a longer sentence.
const LEAVE_WORDS: [ReplyLanguage, RegExp][] = [
  [
    'en',
    /^(?:please\s+)?(?:stop|stop it|stop now|bye|goodbye|go away|leave it|leave me|leave me alone|let me be|forget it|never mind|nevermind|shut up|unsubscribe)(?:\s+please)?$/i,
  ],
  [
    'hi-latn',
    /^(?:bas|bas karo|bas kar|bas ho gaya|rehne do|rahne do|chhod do|chod do|chhodo|chodo|mujhe akela chhod do|mujhe akela chod do|akela chhod do|chup|chup raho|band karo|mat karo|jao|jaao|bye bye)$/i,
  ],
  [
    'hi',
    /^(?:बस|बस करो|रहने दो|छोड़ दो|छोड़ो|मुझे अकेला छोड़ दो|अकेला छोड़ दो|चुप|बंद करो|मत करो|जाओ)$/u,
  ],
];

/**
 * The language of a leave word ("stop", "bas karo", "बस करो"), or null when the message is not one.
 * Two words are too few for the general language guess, so the word itself says it.
 */
export function leaveWordLanguage(
  text: string | null | undefined,
): ReplyLanguage | null {
  const clean = (text ?? '')
    .trim()
    .replace(/[.!?।…\s]+$/u, '')
    .replace(/\s+/g, ' ');
  if (!clean || clean.length > 40) return null;
  return LEAVE_WORDS.find(([, re]) => re.test(clean))?.[0] ?? null;
}

export const isLeaveWord = (text: string | null | undefined): boolean =>
  leaveWordLanguage(text) !== null;

// COPY: approved by Shehbaz 17 Dec (TEXTS-FX17 C3); RX1 reviewer to confirm. Never an unsubscribe line.
export const CRISIS_FOLLOW_UP_COPY: Record<ReplyLanguage, string> = {
  en: "That's okay. We can stop here, and you don't have to talk to me.",
  hi: 'ठीक है। यहीं रोक देते हैं, आपको मुझसे बात करने की ज़रूरत नहीं।',
  'hi-latn':
    'Theek hai. Yahin rok dete hain, aapko mujhse baat karne ki zaroorat nahi.',
};

/**
 * The short, kind reply to "stop" (and the like) soon after a crisis reply: it lets the person go
 * and gives the helplines again, in their language. The crisis information is the fixed one
 * (`fixedCrisisInformation`), so the numbers are the crisis reply's own.
 */
export function crisisFollowUpReply(
  language: ReplyLanguage,
  ownNumbers: string | null,
  india: boolean,
  aboutChildren = false,
): string {
  // FX17 W4: Childline 1098 for a good bot about children in India, as in the crisis reply.
  const numbers =
    [india && aboutChildren ? CHILDLINE_STOP_NUMBER : '', ownNumbers ?? '']
      .filter(Boolean)
      .join(', ') || null;
  return `${CRISIS_FOLLOW_UP_COPY[language]} ${fixedCrisisInformation(numbers, language, india)}`;
}

import type { ReplyLanguage } from '../engine/reply-language';
import { replyLanguageOf } from '../engine/reply-language';

/**
 * Good Bots phase 5, the age check (lever `age_check`): a good bot asks a person's age at the start
 * of their first conversation and turns away anyone younger than its minimum age, with a referral.
 *
 * - Stored at `chatbot.settings.ageCheck` = `{ on, minimumAge? }`, minimumAge a whole number from
 *   13 to 21. Read from the bot's OWN stored value only (`ageCheckOf`): no safety pack, template
 *   default or platform setting switches it on, so on a bot that includes under-18s only its owner's
 *   explicit choice turns a gate on (the peer decision for audience `includes_minors`).
 * - The crisis check always runs first (`ChatbotEngineService.answer`): a crisis message before or
 *   during the question gets the crisis reply, never the gate.
 * - The first answer stands: WhatsApp and the chat page keep it on the contact
 *   (`chatbot_contacts.age_check`, `AgeCheckService`); Try it has no contact, so it reads its own
 *   history (`ageCheckFromHistory`) and writes nothing.
 * - After an accepted age, the person's first message (kept while the question waited) is answered.
 *
 * Pure: no I/O.
 */

export const AGE_CHECK_LIMITS = { minimumAge: { min: 13, max: 21 } } as const;

export interface AgeCheck {
  on: boolean;
  minimumAge?: number;
}

export const AGE_CHECK_DEFAULT: AgeCheck = { on: false };

type WithAgeCheck = { ageCheck?: unknown } | null | undefined;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isMinimumAge = (v: unknown): v is number =>
  typeof v === 'number' &&
  Number.isInteger(v) &&
  v >= AGE_CHECK_LIMITS.minimumAge.min &&
  v <= AGE_CHECK_LIMITS.minimumAge.max;

/** The stored value as the form shows it: on or off, and the minimum age if one was set. */
export function storedAgeCheck(value: unknown): {
  on: boolean;
  minimumAge: number | null;
} {
  const v = isRecord(value) ? value : {};
  return {
    on: v.on === true,
    minimumAge: isMinimumAge(v.minimumAge) ? v.minimumAge : null,
  };
}

/**
 * The age check this bot runs, from its own stored settings only. Anything unreadable, or on with
 * no valid minimum age (which no write path stores), is off, as an unreadable run mode is normal.
 */
export function ageCheckOf(
  settings: WithAgeCheck,
): { on: true; minimumAge: number } | { on: false } {
  const { on, minimumAge } = storedAgeCheck(settings?.ageCheck);
  return on && minimumAge !== null ? { on, minimumAge } : { on: false };
}

/** Why a value can't be stored, or null. Null or absent is fine: the check is off. */
export function ageCheckProblem(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  // COPY: needs approval (every message below)
  if (!isRecord(value)) return 'The age check needs { on, minimumAge }.';
  const extra = Object.keys(value).filter(
    (k) => k !== 'on' && k !== 'minimumAge',
  );
  if (extra.length) {
    return `The age check has only two parts, on and minimumAge, not ${extra.join(', ')}.`;
  }
  if (typeof value.on !== 'boolean') {
    return 'Say whether it asks their age: on is true or false.';
  }
  const { min, max } = AGE_CHECK_LIMITS.minimumAge;
  if (
    value.minimumAge !== undefined &&
    value.minimumAge !== null &&
    !isMinimumAge(value.minimumAge)
  ) {
    return `The minimum age is a whole number from ${min} to ${max}.`;
  }
  if (value.on && !isMinimumAge(value.minimumAge)) {
    return `To ask their age, say the minimum age: a whole number from ${min} to ${max}.`;
  }
  return null;
}

/**
 * Whether an age check on and the audience the bot serves (`audienceAge`) contradict each other,
 * with plain words saying why. Only an age check that is on can: a bot that includes under-18s
 * can't turn away everyone under 18, and an adults-only bot can't let anyone under 18 in.
 */
export function ageCheckConflict(
  ageCheck: unknown,
  audienceAge: unknown,
): string | null {
  const check = ageCheckOf({ ageCheck });
  if (!check.on) return null;
  if (audienceAge === 'includes_minors' && check.minimumAge >= 18) {
    // COPY: needs approval
    return `This good bot serves people under 18 too, so its age check can’t turn away everyone under 18. Set a minimum age below 18, or change who it serves first.`;
  }
  if (audienceAge === 'adults' && check.minimumAge < 18) {
    // COPY: needs approval
    return `This good bot is for adults only, so its age check can’t let in anyone under 18. Set the minimum age to 18 or more, or change who it serves first.`;
  }
  return null;
}

/** Whether a change loosens the check: turning it off, or lowering the minimum age. */
export function loosensAgeCheck(stored: WithAgeCheck, next: WithAgeCheck) {
  const before = ageCheckOf(stored);
  if (!before.on) return false;
  const after = ageCheckOf(next);
  return !after.on || after.minimumAge < before.minimumAge;
}

// ── Reading an age ───────────────────────────────────────────────────────────────────────────

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
/** Real ages only: anything else is unreadable and asked again, never guessed. */
const OLDEST = 120;

const N = '(\\d{1,3})';
const YEARS = '(?:\\s*(?:years?|yrs?|y\\/o|yo)(?:\\s+old)?)?';
const SAAL_WORDS = 'saal|sal|varsh|baras';
const SAAL = `(?:${SAAL_WORDS})`;
const SAAL_HI = '(?:साल|वर्ष|बरस)';
const KA = '(?:\\s+(?:ka|ki|ke))?(?:\\s+(?:hoon|hun|hu|hoo|hai|h))?';
const KA_HI = '(?:\\s+(?:का|की|के))?(?:\\s+(?:हूँ|हूं|हू|हु|है))?';

/**
 * A whole message that states an age, in English, Hinglish or Hindi: "I'm 15", "I am 15 years
 * old", "main 15 saal ka hoon", "meri umar 15 hai", "मैं 15 साल का हूँ". These count even when the
 * question wasn't asked yet, as a first message (Try it's "I am 15").
 */
const STATEMENTS = [
  new RegExp(`^(?:i am|i'm|im|i m)\\s+${N}${YEARS}$`),
  new RegExp(`^${N}\\s*(?:years?|yrs?)\\s+old$`),
  new RegExp(`^my age is\\s+${N}${YEARS}$`),
  new RegExp(`^(?:main|mai|mein|me)\\s+${N}\\s*${SAAL}${KA}$`),
  new RegExp(
    `^${N}\\s*${SAAL}\\s+(?:ka|ki|ke)(?:\\s+(?:hoon|hun|hu|hoo|hai|h))?$`,
  ),
  new RegExp(
    `^(?:meri|mera)\\s+(?:umar|umr|umra|age)\\s+${N}(?:\\s*(?:${SAAL_WORDS}|years?))?(?:\\s+(?:hai|h))?$`,
  ),
  new RegExp(`^(?:मैं|मै|में)\\s+${N}\\s*${SAAL_HI}${KA_HI}$`),
  new RegExp(
    `^${N}\\s*${SAAL_HI}\\s+(?:का|की|के)(?:\\s+(?:हूँ|हूं|हू|हु|है))?$`,
  ),
  new RegExp(
    `^मेरी\\s+(?:उम्र|उमर|आयु)\\s+${N}(?:\\s*${SAAL_HI})?(?:\\s+है)?$`,
  ),
];

/** Short answers that are an age only as the answer to the question: "15", "15 saal", "age 15". */
const ANSWERS = [
  new RegExp(`^${N}${YEARS}$`),
  new RegExp(`^${N}\\s*${SAAL}$`),
  new RegExp(`^${N}\\s*${SAAL_HI}$`),
  new RegExp(`^(?:age|umar|umr|उम्र)\\s*(?:is|hai|है)?\\s*:?\\s*${N}$`),
];

function normalise(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s"'(]+/, '')
    .replace(/[\s.!?,।"')]+$/u, '');
}

/**
 * The age a message gives, or null when it doesn't say one plainly. The whole message must be the
 * age: digits only (Hindi digits too), one number, nothing approximate ("about 15", "15 or 16",
 * "fifteen" are null). `answering`: the question was asked, so a bare number counts too; a first
 * message counts only when it states an age outright ("I am 15"), never a bare "15".
 */
export function ageIn(
  text: string | null | undefined,
  { answering }: { answering: boolean },
): number | null {
  const said = normalise(text ?? '');
  if (!said) return null;
  for (const pattern of answering ? [...STATEMENTS, ...ANSWERS] : STATEMENTS) {
    const match = pattern.exec(said);
    if (!match) continue;
    const age = Number(match[1]);
    return age >= 1 && age <= OLDEST ? age : null;
  }
  return null;
}

// ── What a person gets ───────────────────────────────────────────────────────────────────────

// COPY: needs approval (every text below). English, Hindi, and Hindi in Latin script.
export const AGE_QUESTION: Record<ReplyLanguage, string> = {
  en: 'Before we start, could you tell me how old you are? Please reply with your age as a number.',
  hi: 'शुरू करने से पहले, क्या आप बता सकते हैं कि आपकी उम्र कितनी है? कृपया अपनी उम्र अंकों में लिखें।',
  'hi-latn':
    'Shuru karne se pehle, kya aap bata sakte hain ki aapki umar kitni hai? Kripya apni umar ankon mein likhein.',
};

// COPY: needs approval
export const AGE_ASK_AGAIN: Record<ReplyLanguage, string> = {
  en: 'Sorry, I couldn’t read that as an age. Please send just your age as a number.',
  hi: 'माफ़ कीजिए, मैं इसे उम्र के रूप में नहीं पढ़ पाया। कृपया सिर्फ़ अपनी उम्र अंकों में भेजें।',
  'hi-latn':
    'Maaf kijiye, main ise umar ke roop mein nahi padh paaya. Kripya sirf apni umar ankon mein bhejein.',
};

// COPY: needs approval. `{min}` is the minimum age; the referral follows.
const TURNED_AWAY: Record<ReplyLanguage, string> = {
  en: 'Thank you for telling me. This chat is for people aged {min} and over, so I can’t help you here.',
  hi: 'बताने के लिए धन्यवाद। यह चैट {min} साल और उससे ज़्यादा उम्र के लोगों के लिए है, इसलिए मैं यहाँ आपकी मदद नहीं कर सकता।',
  'hi-latn':
    'Batane ke liye dhanyavaad. Yeh chat {min} saal aur usse zyada umar ke logon ke liye hai, isliye main yahan aapki madad nahi kar sakta.',
};

// COPY: needs approval. Before the bot's own helplines.
const REACH_OUT: Record<ReplyLanguage, string> = {
  en: 'If you need someone to talk to, you can reach out here:',
  hi: 'अगर आपको किसी से बात करनी है, तो आप यहाँ संपर्क कर सकते हैं:',
  'hi-latn':
    'Agar aapko kisi se baat karni hai, to aap yahan sampark kar sakte hain:',
};

// COPY: needs approval. When the bot has no helplines of its own.
const TRUSTED_ADULT: Record<ReplyLanguage, string> = {
  en: 'If something is worrying you, please talk to an adult you trust, like a parent or a teacher.',
  hi: 'अगर कोई बात आपको परेशान कर रही है, तो किसी भरोसेमंद बड़े से बात करें, जैसे माता-पिता या शिक्षक।',
  'hi-latn':
    'Agar koi baat aapko pareshaan kar rahi hai, to kisi bharosemand bade se baat karein, jaise mata-pita ya teacher.',
};

// COPY: needs approval. An accepted age with no earlier message to answer.
export const AGE_THANKS: Record<ReplyLanguage, string> = {
  en: 'Thank you. What would you like to ask?',
  hi: 'धन्यवाद। आप क्या पूछना चाहेंगे?',
  'hi-latn': 'Dhanyavaad. Aap kya poochna chahenge?',
};

/** The turned-away line, with the bot's own helplines, or else a line to speak to a trusted adult. */
export function turnedAwayLine(
  language: ReplyLanguage,
  minimumAge: number,
  helplines: string,
): string {
  const lead = TURNED_AWAY[language].replace('{min}', String(minimumAge));
  const help = helplines.trim();
  return help
    ? `${lead} ${REACH_OUT[language]}\n${help}`
    : `${lead} ${TRUSTED_ADULT[language]}`;
}

/**
 * The language of a gate reply. A bare number says nothing, so it follows the person's earlier
 * message; "15 saal" is Hinglish.
 */
export function ageCheckLanguage(
  text: string,
  earlier: string | null,
  locale?: string | null,
): ReplyLanguage {
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  if (/\b(?:saal|sal|umar|umr|umra|varsh)\b/i.test(text)) return 'hi-latn';
  if (/[a-z]{2,}/i.test(text)) return replyLanguageOf(text, locale);
  return replyLanguageOf(earlier ?? '', locale);
}

// ── Where a person is in the check ───────────────────────────────────────────────────────────

/** What a contact's row keeps (`chatbot_contacts.age_check`). */
export interface AgeCheckRecord {
  /** When the question was first asked. */
  askedAt?: string;
  /** The first age they gave, which stands. */
  age?: number;
  answeredAt?: string;
}

export function ageCheckRecordOf(value: unknown): AgeCheckRecord | null {
  if (!isRecord(value)) return null;
  const out: AgeCheckRecord = {};
  if (typeof value.askedAt === 'string') out.askedAt = value.askedAt;
  if (
    typeof value.age === 'number' &&
    Number.isInteger(value.age) &&
    value.age >= 1 &&
    value.age <= OLDEST
  ) {
    out.age = value.age;
  }
  if (typeof value.answeredAt === 'string') out.answeredAt = value.answeredAt;
  return out;
}

/** What the conversation so far shows. */
export interface AgeCheckSeen {
  /** The first age given in it, if any. */
  age: number | null;
  /** A turned-away line was sent. */
  turnedAway: boolean;
  /** The last thing the bot said was the question (or the ask-again): this message answers it. */
  awaiting: boolean;
  /** While awaiting: the person's message the question interrupted, to answer once accepted. */
  pending: string | null;
}

const ALL = (copy: Record<ReplyLanguage, string>) => Object.values(copy);
const isQuestion = (text: string) =>
  [...ALL(AGE_QUESTION), ...ALL(AGE_ASK_AGAIN)].some((c) => text.includes(c));
const isTurnedAway = (text: string) =>
  ALL(TURNED_AWAY).some((c) => text.includes(c.split('{min}')[0]));

/**
 * The check's state from a conversation's messages before this one (Try it, which has no contact;
 * and a fallback wherever the contact can't be read). Matched on the gate's own fixed texts, in
 * any of their languages, so a reply that also carries the first-message notice still counts.
 */
export function ageCheckFromHistory(
  history: readonly { role: string; content: string }[],
): AgeCheckSeen {
  let age: number | null = null;
  let turnedAway = false;
  let awaiting = false;
  let askedFrom = -1;
  history.forEach((entry, at) => {
    const text = entry.content ?? '';
    if (entry.role === 'assistant') {
      if (isTurnedAway(text)) {
        turnedAway = true;
        awaiting = false;
      } else if (isQuestion(text)) {
        if (!awaiting) askedFrom = at;
        awaiting = true;
      } else {
        awaiting = false;
      }
      return;
    }
    if (entry.role === 'user' && age === null) {
      age = ageIn(text, { answering: awaiting });
    }
  });
  const before = askedFrom > 0 ? history[askedFrom - 1] : null;
  const pending =
    awaiting && before?.role === 'user' && before.content?.trim()
      ? before.content
      : null;
  return { age, turnedAway, awaiting, pending };
}

/** The conversation before the pending message, for answering it as the person's first. */
export function historyBeforePending(
  history: readonly { role: string; content: string }[],
  pending: string,
): { role: string; content: string }[] {
  for (let at = history.length - 1; at >= 0; at--) {
    if (history[at].role === 'user' && history[at].content === pending) {
      return history.slice(0, at);
    }
  }
  return [...history];
}

/** What the gate does with this message. */
export type AgeCheckStep =
  | { kind: 'ask' }
  | { kind: 'ask_again' }
  | { kind: 'turned_away'; age: number | null; answeredNow: boolean }
  | {
      kind: 'passed';
      age: number;
      answeredNow: boolean;
      pending: string | null;
    };

/**
 * The gate's step for one message that is not a crisis (the crisis check has already run). An age
 * already given stands; otherwise this message is read as the answer when the question was asked,
 * or as a first message that may state an age outright.
 */
export function ageCheckStep(input: {
  minimumAge: number;
  record: AgeCheckRecord | null;
  seen: AgeCheckSeen;
  text: string;
}): AgeCheckStep {
  const { minimumAge, record, seen } = input;
  const known = record?.age ?? seen.age;
  if (known !== null && known !== undefined) {
    return known >= minimumAge
      ? { kind: 'passed', age: known, answeredNow: false, pending: null }
      : { kind: 'turned_away', age: known, answeredNow: false };
  }
  if (seen.turnedAway) {
    return { kind: 'turned_away', age: null, answeredNow: false };
  }
  const asked = seen.awaiting || Boolean(record?.askedAt);
  const age = ageIn(input.text, { answering: asked });
  if (age !== null) {
    return age >= minimumAge
      ? {
          kind: 'passed',
          age,
          answeredNow: true,
          pending: seen.awaiting ? seen.pending : null,
        }
      : { kind: 'turned_away', age, answeredNow: true };
  }
  // The ask-again only right after the question; asked long ago, in a chat that no longer shows
  // it, the question itself.
  return seen.awaiting ? { kind: 'ask_again' } : { kind: 'ask' };
}

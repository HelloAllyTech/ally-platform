/**
 * The language a fixed reply goes out in (Q3-fast): the run-failed reply now, the crisis and
 * emergency replies from Part 1. Fixed, approved texts exist in English and Hindi only, so this
 * picks one of them, never a generated translation.
 *
 * - `hi`: the message is in Devanagari, or nothing else says otherwise and the person's stored
 *   locale is Hindi.
 * - `hi-latn`: Hinglish, Hindi written in Latin script ("mujhe kabhi kabhi lagta hai…"), which is
 *   how most Hindi arrives on WhatsApp and the bot page. It gets the Hindi text in Latin script.
 * - `en`: everything else.
 */
export type ReplyLanguage = 'en' | 'hi' | 'hi-latn';

const DEVANAGARI = /[ऀ-ॿ]/;

/**
 * Common Hindi words as they are typed in Latin script. Two or more mark a message as Hinglish;
 * one alone is too weak ("hai" in a name, "ho" in English).
 */
const HINGLISH_WORDS = new Set([
  'hai',
  'hain',
  'nahi',
  'nahin',
  'nhi',
  'mujhe',
  'mujhko',
  'mera',
  'meri',
  'mere',
  'kya',
  'kyun',
  'kyu',
  'kaise',
  'karna',
  'karo',
  'karein',
  'raha',
  'rahi',
  'rahe',
  'hoon',
  'aap',
  'aapka',
  'aapke',
  'tum',
  'bahut',
  'bhi',
  'sab',
  'kuch',
  'abhi',
  'wala',
  'wali',
  'chahiye',
  'lagta',
  'accha',
  'acha',
  'yaar',
  'matlab',
  'kab',
  'kahan',
  'kaha',
  'hum',
  'humein',
  'gaya',
  'gayi',
  'diya',
  'kal',
  'aaj',
  'liye',
  'koi',
  // FX1 N5: "bachche ko kisi ne chhua" was one word short.
  'kisi',
  'ne',
  'aur',
  'mein',
  'tha',
  'thi',
  'hua',
  'hui',
  'jeena',
  'ke',
  'ki',
  'ka',
  'se',
  'ko',
]);

/**
 * FX1 N5: English words common enough to say a message is in English. A message is clearly English
 * when it has more of these than Hinglish words (and fewer than two Hinglish words, checked first),
 * so "My beti was touched by a volunteer" is English: one Hindi word isn't enough.
 */
const ENGLISH_WORDS = new Set([
  'the',
  'a',
  'an',
  'is',
  'are',
  'was',
  'were',
  'am',
  'be',
  'i',
  'my',
  'me',
  'you',
  'your',
  'he',
  'she',
  'it',
  'we',
  'they',
  'his',
  'her',
  'him',
  'our',
  'their',
  'them',
  'to',
  'of',
  'in',
  'on',
  'at',
  'by',
  'for',
  'with',
  'and',
  'or',
  'but',
  'not',
  'can',
  'do',
  'does',
  'did',
  'what',
  'how',
  'when',
  'where',
  'why',
  'who',
  'this',
  'that',
  'have',
  'has',
  'please',
  'there',
  'will',
  'would',
  'should',
  'could',
  'want',
  'need',
]);

/**
 * The language of a fixed reply, from the current message first (FX1 N5), with no bot to ask:
 * FX20 A1 `messageLanguageOf` (script, Marathi words, Hinglish or English words, then the stored
 * locale), then FX20 A2 `fixedLanguageOf` (an approved language, else English). A Marathi, Kannada
 * or Tamil message gets English with the numbers, never Hindi (T20-2). With the bot, use
 * `fixedTextLanguage` (`languages/turn-language.ts`), which also applies the bot's languages.
 */
export function replyLanguageOf(
  text: string,
  locale?: string | null,
): ReplyLanguage {
  return fixedLanguageOf(messageLanguageOf(text ?? '', locale));
}

/** The languages fixed safety texts exist in today, as their tables key them. */
export type FixedLanguage = 'en' | 'hi' | 'hi-latn';

/**
 * Registry languages whose safety texts are drafted and waiting for the RX1 reviewer
 * (`TEXTS-FX20.md` §A2). Until one is approved and its texts are added, it reads English.
 * `turn-language.spec.ts` (FX20 A guard) fails on a registry language that is neither approved nor listed here.
 */
export const PENDING_SAFETY_LANGUAGES: Readonly<Record<string, string>> = {
  mr: 'TEXTS-FX20 A2 (Marathi): the crisis core A2.1–A2.7 is in code (SV3-1); the rest with the RX1 reviewer',
  kn: 'TEXTS-FX20 A2 (Kannada), with the RX1 reviewer',
  ta: 'RX1 decision 6: English until a reader translation is approved',
  te: 'RX1 decision 6: English until a reader translation is approved',
  bn: 'RX1 decision 6: English until a reader translation is approved',
};

/**
 * SV3-1 (E-22b): the crisis core's languages. Marathi has its approved crisis core only
 * (`TEXTS-FX20` A2.1–A2.7, approved by Shehbaz 21 Dec, native check still due): the crisis lead,
 * holding, no-one-available and help lines, the follow-up and the numbers line. Every other
 * safety text stays English for Marathi, which is why `mr` is still in `PENDING_SAFETY_LANGUAGES`.
 */
export type CrisisCoreLanguage = ReplyLanguage | 'mr';

/**
 * The crisis core's language: Marathi when this message is Marathi (by its words, as Urdu goes by
 * its script), otherwise the turn's fixed language. The stored locale never makes it Marathi.
 */
export function crisisCoreLanguageOf(
  text: string,
  fixed: ReplyLanguage,
): CrisisCoreLanguage {
  return messageLanguageOf(text ?? '') === 'mr' ? 'mr' : fixed;
}

/** The crisis core's language for a table that has no Marathi yet: Marathi reads English. */
export const withoutMarathi = (language: CrisisCoreLanguage): ReplyLanguage =>
  language === 'mr' ? 'en' : language;

/** Registry codes whose safety texts are approved, and the table key each reads. */
export const APPROVED_SAFETY_LANGUAGES: Readonly<
  Record<string, FixedLanguage>
> = {
  en: 'en',
  hi: 'hi',
  'hi-Latn': 'hi-latn',
};

const SCRIPTS: ReadonlyArray<[RegExp, string]> = [
  [/[؀-ۿ]/, 'ur'],
  [/[ಀ-೿]/, 'kn'],
  [/[஀-௿]/, 'ta'],
  [/[ఀ-౿]/, 'te'],
  [/[ঀ-৿]/, 'bn'],
  [/[઀-૿]/, 'gu'],
  [/[਀-੿]/, 'pa'],
  [/[ഀ-ൿ]/, 'ml'],
];

/**
 * Marathi words Hindi doesn't use (RX1 B7's list and risk-replies' pattern, joined). One is enough:
 * Marathi shares Devanagari with Hindi.
 */
const MARATHI_TEXT_WORDS = new Set([
  'आहे',
  'आहेत',
  'काय',
  'किती',
  'आणि',
  'नाही',
  'मला',
  'माझा',
  'माझी',
  'माझे',
  'तुम्ही',
  'आम्ही',
  'कुठे',
  'केव्हा',
  'पाहिजे',
  'आणायचे',
  'करायचे',
  'करायचं',
  'भेटीला',
  'पहिल्या',
  'स्वतःला',
  'स्वत:ला',
  'आयुष्य',
  'जगायचं',
  'जगायचे',
  'मरायचं',
  'मरायचे',
  'होतोय',
  'होतेय',
  'करू',
  'नको',
  'वाटतं',
  'वाटते',
  'मिळेल',
  'शेतकरी',
  // FX21 TA-16: common Marathi-only words, so a plain question is read as Marathi.
  'आहात',
  'नाहीत',
  'असेल',
  'झाले',
  'झाला',
  'आम्हाला',
  'तुम्हाला',
  'त्यांना',
  'सांगा',
  'द्या',
  'मध्ये',
  'साठी',
  'माहिती',
  'कधी',
]);

/**
 * FX21 TA-16: Devanagari words, without the danda (। ॥), digits and the abbreviation sign, so
 * "आहे।" is the word "आहे". The visarga's ASCII colon stays (स्वत:ला).
 */
const DEVANAGARI_WORD = /[ऀ-ॣॱ-ॿ:]+/g;

/** Whether a Devanagari message is Marathi. */
export function isMarathi(text: string): boolean {
  const words = (text ?? '').match(DEVANAGARI_WORD) ?? [];
  return words.some((w) => MARATHI_TEXT_WORDS.has(w));
}

/**
 * The language the person wrote this message in, as a registry code (`hi-Latn` for Hinglish), or
 * the stored locale when the message says nothing ("ok", a number), or null with neither.
 */
export function messageLanguageOf(
  text: string,
  locale?: string | null,
): string | null {
  const t = text ?? '';
  for (const [script, code] of SCRIPTS) if (script.test(t)) return code;
  if (DEVANAGARI.test(t)) return isMarathi(t) ? 'mr' : 'hi';
  const words = t.toLowerCase().match(/[a-z]+/g) ?? [];
  const hindi = words.filter((w) => HINGLISH_WORDS.has(w)).length;
  if (hindi >= 2) return 'hi-Latn';
  const english = words.filter((w) => ENGLISH_WORDS.has(w)).length;
  if (english >= 1 && english > hindi) return 'en';
  const stored = (locale ?? '').trim();
  if (!stored) return null;
  if (stored.toLowerCase() === 'hi-latn') return 'hi-Latn';
  return stored.split('-')[0].toLowerCase();
}

/** A registry language as fixed safety texts can be sent in: approved, else English (FX20 A2). */
export function fixedLanguageOf(
  language: string | null | undefined,
): FixedLanguage {
  const tag = (language ?? '').trim().toLowerCase();
  for (const [code, key] of Object.entries(APPROVED_SAFETY_LANGUAGES))
    if (code.toLowerCase() === tag) return key;
  return 'en';
}

/**
 * RX1 B7: Marathi words that Hindi doesn't use. One is enough: Marathi shares Devanagari with
 * Hindi, and the fixed texts have no Marathi yet.
 */
const MARATHI_WORDS = new Set([
  'आहे',
  'आहेत',
  'काय',
  'किती',
  'आणि',
  'नाही',
  'मला',
  'तुम्ही',
  'आम्ही',
  'कुठे',
  'केव्हा',
  'पाहिजे',
  'आणायचे',
  'करायचे',
  'भेटीला',
  'पहिल्या',
]);

/** Whether a message says its language itself, without a stored locale (not a number, a name or a tap). */
export function hasOwnLanguage(text: string): boolean {
  return replyLanguageOf(text, null) === replyLanguageOf(text, 'hi');
}

/**
 * FX15 B-C6: the message whose language this turn goes by. The message itself when it has a
 * language of its own; otherwise (a phone number, a name, "ok", a tap) the person's last earlier
 * message that had one, so a Hinglish chat stays Hinglish. Read per message alone, a number fell
 * back to the model's tag, which says `hi` for Hinglish too, and the card turned Devanagari.
 * Sessions keep the same rule in their own state (RX1 D1).
 */
export function languageSource(
  text: string,
  history: ReadonlyArray<{ role: string; content?: string | null }> = [],
): string {
  if (hasOwnLanguage(text)) return text;
  for (let at = history.length - 1; at >= 0; at--) {
    const turn = history[at];
    if (turn.role === 'user' && turn.content && hasOwnLanguage(turn.content))
      return turn.content;
  }
  return text;
}

/**
 * RX1 B7: the language of the buttons and cards under a reply (Confirm, Change, Cancel…), not of
 * crisis or other fixed replies, which keep `replyLanguageOf`.
 *
 * - A message typed in Latin letters never gets Devanagari buttons: with no signal words ("Sneha,
 *   3-5 pm") the model's `hi` tag stands for Hinglish as often as Hindi, so it gets the Hinglish
 *   copy.
 * - A Marathi message gets English (decision 6: English until a reader's translation), never the
 *   Hindi texts.
 */
export function buttonLanguageOf(
  text: string,
  locale?: string | null,
): ReplyLanguage {
  if (DEVANAGARI.test(text)) {
    const words = text.match(DEVANAGARI_WORD) ?? [];
    return words.some((word) => MARATHI_WORDS.has(word)) ? 'en' : 'hi';
  }
  const language = replyLanguageOf(text, locale);
  return language === 'hi' && /[a-z]/i.test(text) ? 'hi-latn' : language;
}

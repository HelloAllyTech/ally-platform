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
 * The language of a fixed reply, from the current message first (FX1 N5): Devanagari is Hindi; two
 * or more Hinglish words are Hinglish (before the English check, so "mujhe jeena nahi hai" stays
 * Hinglish); a clearly English message is English, whatever language the person used before;
 * only a message with no signal ("ok") takes the stored locale (`hi-Latn` stays Hinglish).
 */
export function replyLanguageOf(
  text: string,
  locale?: string | null,
): ReplyLanguage {
  if (DEVANAGARI.test(text)) return 'hi';
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const hindiWords = words.filter((word) => HINGLISH_WORDS.has(word)).length;
  if (hindiWords >= 2) return 'hi-latn';
  const englishWords = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (englishWords >= 1 && englishWords > hindiWords) return 'en';
  const stored = locale?.trim().toLowerCase() ?? '';
  // RX1 K5: Hindi in Roman letters stays Hinglish; only Hindi itself is Devanagari.
  if (stored === 'hi-latn') return 'hi-latn';
  if (stored.startsWith('hi')) return 'hi';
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
    const words = text.match(/[ऀ-ॿ]+/g) ?? [];
    return words.some((word) => MARATHI_WORDS.has(word)) ? 'en' : 'hi';
  }
  const language = replyLanguageOf(text, locale);
  return language === 'hi' && /[a-z]/i.test(text) ? 'hi-latn' : language;
}

/** SF1: a whole English sentence ("can you tell me the timings"), not a word or two ("what next"). */
const CLEAR_ENGLISH_WORDS = 3;

/**
 * SF1 (C-6): the language this message says it is in, or null when it doesn't say clearly:
 * Devanagari, two or more Hinglish words, or an English sentence. "Sambhav nahi", "what next",
 * "ok" and "2" say nothing.
 */
export function clearLanguageOf(text: string): ReplyLanguage | null {
  if (DEVANAGARI.test(text)) return 'hi';
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const hindiWords = words.filter((word) => HINGLISH_WORDS.has(word)).length;
  if (hindiWords >= 2) return 'hi-latn';
  const englishWords = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  if (englishWords >= CLEAR_ENGLISH_WORDS && englishWords > hindiWords) {
    return 'en';
  }
  return null;
}

/**
 * SF1 (C-6): the language of a fixed reply, for the whole chat. The current message decides when
 * it says clearly; otherwise the person's latest message that did; otherwise, as before, the
 * message and the stored locale. Before, each line read the current message alone, so after a
 * Hinglish crisis reply "Sambhav nahi" got an English numbers line and "what next" an English
 * ending: four fixes in a row (C11, N7, F3) fixed one line each.
 */
export function turnLanguageOf(turn: {
  text?: string | null;
  language?: string | null;
  history?: { role: string; content?: string | null }[] | null;
}): ReplyLanguage {
  const text = turn.text ?? '';
  const own = clearLanguageOf(text);
  if (own) return own;
  const earlier = [...(turn.history ?? [])]
    .filter((m) => m.role === 'user')
    .map((m) => (m.content ?? '').trim())
    .reverse();
  if (earlier[0] === text.trim()) earlier.shift();
  for (const message of earlier) {
    const said = clearLanguageOf(message);
    if (said) return said;
  }
  return replyLanguageOf(text, turn.language);
}

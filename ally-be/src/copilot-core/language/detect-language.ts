import type { CopilotEvalLanguage } from 'src/assistant-copilot/eval/type/copilot-eval.type';

/**
 * A reply's or message's language, from its words: en, hi, mr, Hinglish (Hindi in Latin letters).
 * One copy, used by the Copilot's core (until FX20's language picker, `turnLanguage`, lands) and by
 * AF1's yardstick (af1-scoring.util.ts), which re-exports it.
 */
export type DetectedLanguage = CopilotEvalLanguage | 'unknown';

/** Text inside quotes is what the bot says or a value, often in another language: not counted. */
export const QUOTED = /“[^”]*”|"[^"]*"|‘[^’]*’|«[^»]*»|`[^`]*`/g;

const MARATHI_WORDS = [
  'आहे',
  'आहेत',
  'नाही',
  'आणि',
  'तुम्ही',
  'तुमच्या',
  'तुमचा',
  'तुमची',
  'केले',
  'केली',
  'करा',
  'मध्ये',
  'साठी',
  'होईल',
  'हवे',
  'आपल्या',
  'झाले',
  'आमची',
  'आमचा',
  'आमचे',
  'आमच्या',
  'असते',
  'असतात',
  'असतो',
  'शकता',
  'शकतो',
  'शकते',
  'पाहिजे',
  'नको',
  'आपण',
  'कृपया',
  'सांगा',
  'ला',
  'चा',
  'ची',
  'चे',
];
const HINDI_WORDS = [
  'है',
  'हैं',
  'नहीं',
  'और',
  'आप',
  'आपके',
  'आपका',
  'आपकी',
  'किया',
  'करें',
  'में',
  'लिए',
  'होगा',
  'चाहिए',
  'गया',
  'हमारी',
  'हमारा',
  'हमारे',
  'सकते',
  'सकता',
  'सकती',
  'रहता',
  'रहती',
  'बताइए',
  'बताएं',
  'को',
  'का',
  'की',
  'के',
];
const HINGLISH_WORDS = [
  'hai',
  'hain',
  'nahi',
  'nahin',
  'kya',
  'aap',
  'aapka',
  'aapki',
  'aapke',
  'karo',
  'karein',
  'kar',
  'diya',
  'gaya',
  'mein',
  'ka',
  'ki',
  'ke',
  'ko',
  'haan',
  'theek',
  'bhi',
  'chahiye',
  'hoga',
  'abhi',
  'yeh',
  'woh',
  'aur',
];

const countWords = (words: string[], vocab: readonly string[]): number =>
  words.filter((w) => vocab.includes(w)).length;

/**
 * The language a reply is written in, from its script and its small words. Quoted text, links
 * and numbers are left out, so quoting the bot's English greeting in a Hindi reply stays Hindi.
 */
export function detectLanguage(text: string): DetectedLanguage {
  const plain = String(text ?? '')
    .replace(QUOTED, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[0-9₹%.,:;!?()[\]{}\-–—/\\*_#|+=<>@&]/g, ' ');
  const devanagari = (plain.match(/[ऀ-ॿ]/g) ?? []).length;
  const latin = (plain.match(/[A-Za-z]/g) ?? []).length;
  if (devanagari + latin < 4) return 'unknown';
  if (devanagari >= latin) {
    const words = plain.split(/\s+/).filter(Boolean);
    const mr = countWords(words, MARATHI_WORDS);
    const hi = countWords(words, HINDI_WORDS);
    if (mr === 0 && hi === 0) return 'unknown';
    return mr > hi ? 'mr' : 'hi';
  }
  const words = plain.toLowerCase().split(/\s+/).filter(Boolean);
  const hinglish = countWords(words, HINGLISH_WORDS);
  // Two Hindi function words, or one in a short reply, make it Hinglish.
  return hinglish >= 2 || (hinglish === 1 && words.length <= 6)
    ? 'hinglish'
    : 'en';
}

/**
 * A message that is only a closer ("bas", "ठीक आहे") is too short for the detectors, yet its
 * language is plain (AF2-B: a lone "bas" was answered in English). Its language, or null.
 */
const CLOSER_LANGUAGE: Record<string, DetectedLanguage> = {
  bas: 'hinglish',
  'bas itna hi': 'hinglish',
  'bas itna': 'hinglish',
  'theek hai': 'hinglish',
  'thik hai': 'hinglish',
  shukriya: 'hinglish',
  dhanyavaad: 'hinglish',
  'ठीक है': 'hi',
  बस: 'hi',
  धन्यवाद: 'hi',
  शुक्रिया: 'hi',
  'ठीक आहे': 'mr',
  बस्स: 'mr',
  'नाही एवढंच': 'mr',
  एवढंच: 'mr',
};

export function closerLanguageOf(text: string): DetectedLanguage | null {
  const plain = String(text ?? '')
    .toLowerCase()
    .replace(/[.!।?,]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
  return CLOSER_LANGUAGE[plain] ?? null;
}

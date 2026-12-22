import {
  detectLanguage,
  type DetectedLanguage,
} from 'src/copilot-core/language/detect-language';
import { messageLanguageOf } from '../turn-language';

/**
 * AF1 §7a: the language picker's published interface, over FX20 A's detector
 * (`messageLanguageOf`, the one the bots' turns use). AF1 adds only what the Copilot needs on top:
 * short replies inherit the last pick, and Marathi endings the detector misses
 * ("माझ्या बॉटचे नाव बदला") are Marathi. The Copilot answers in en, hi, mr and Hinglish only; any
 * other language goes to the fallback.
 */
export type PickedLanguageCode = 'en' | 'hi' | 'mr';
export type PickedScript = 'Latn' | 'Deva';

export interface LanguagePick {
  code: PickedLanguageCode;
  script: PickedScript;
  /** Hinglish is `{ code: 'hi', script: 'Latn', mixed: true }`. */
  mixed: boolean;
  source: 'message' | 'previous' | 'bot_setting' | 'default';
  confidence: number;
}

export interface PickLanguageInput {
  text: string;
  /** Short replies ("ok", "haan", "👍", three words or fewer) inherit it. */
  previous?: LanguagePick | null;
  /** A bot's enabled languages; omit for the Copilot. */
  allowed?: readonly PickedLanguageCode[];
  fallback: PickedLanguageCode;
}

const SHORT_REPLY_WORDS = 3;

/** The pick for one of the core's four reply languages. */
export function languagePickOf(
  language: Exclude<DetectedLanguage, 'unknown'>,
  source: LanguagePick['source'] = 'message',
): LanguagePick {
  switch (language) {
    case 'hinglish':
      return { code: 'hi', script: 'Latn', mixed: true, source, confidence: 1 };
    case 'hi':
      return {
        code: 'hi',
        script: 'Deva',
        mixed: false,
        source,
        confidence: 1,
      };
    case 'mr':
      return {
        code: 'mr',
        script: 'Deva',
        mixed: false,
        source,
        confidence: 1,
      };
    default:
      return {
        code: 'en',
        script: 'Latn',
        mixed: false,
        source,
        confidence: 1,
      };
  }
}

/** The core's name for a pick (Hinglish by its script). */
export function languageNameOf(
  pick: LanguagePick,
): Exclude<DetectedLanguage, 'unknown'> {
  if (pick.code === 'hi') return pick.script === 'Latn' ? 'hinglish' : 'hi';
  return pick.code;
}

/** Letters, words and endings found in Marathi and not in Hindi ("काय", "किती", "होतात", "ळ"). */
const MARATHI_WORDS = [
  'काय',
  'किती',
  'आहे',
  'आहेत',
  'नाही',
  'नको',
  'करा',
  'ठेवा',
  'जोडा',
  'आणा',
  'द्या',
  'सांगा',

  'सुधारा',
  'सध्या',
  'कोणत्या',
  'कोणी',
  'कुठे',
  'मध्ये',
  'साठी',
  'पण',
  'आणि',

  'हवं',
  'हवे',
  'माझ्या',
  'आमच्या',
  'तुमच्या',
];
const DEVA = '\\u0900-\\u097F';
const MARATHI_HINTS = new RegExp(
  `ळ|ंय|ल्या|च्या|झाल|तात(?![${DEVA}])|साठी(?![${DEVA}])|(?<![${DEVA}])(?:${MARATHI_WORDS.join('|')})(?![${DEVA}])`,
);

/**
 * A Devanagari message without any of the detector's marker words ("इस महीने कितना खर्च हुआ?") is
 * still not English: Hindi, or Marathi when a Marathi letter or ending shows. Half confidence.
 */
function devanagariPick(text: string): LanguagePick | null {
  const deva = (String(text ?? '').match(/[\u0900-\u097F]/g) ?? []).length;
  const latin = (String(text ?? '').match(/[A-Za-z]/g) ?? []).length;
  if (deva < 4 || deva < latin) return null;
  return {
    ...languagePickOf(MARATHI_HINTS.test(text) ? 'mr' : 'hi'),
    confidence: 0.5,
  };
}

/** Hindi words in Latin letters: one of these alone, or two of the common ones, is Hinglish. */
const HINGLISH_STRONG =
  /\b(?:kar\s?do|karo|kijiye|karna|nahi|nahin|zyada|jyada|chahiye|thoda|thodi)\b/i;
const HINGLISH_COMMON =
  /\b(?:wala|wali|wale|chhota|chhote|choti|bhej|rakho|hata|hatao|kitna|kitne|kitni|jaldi|yaar|usse|aur|bhi|mein|hain|hai|kya|abhi|sab|ek)\b/gi;

/** Hindi-only function words: a Devanagari line with one of these is not Marathi. */
const HINDI_WORDS =
  /(?<![\u0900-\u097F])(?:है|हैं|नहीं|क्या|का|की|के|में|से|को|करो|करें|दो|और|भी|था|थी|हूँ)(?![\u0900-\u097F])/;

/**
 * The same conversation keeps its language when a new message only looks like its close
 * neighbour: an answer in Hinglish with one Hindi word ("12th pass ladkiyan aur unke parents")
 * after a Hinglish turn, or Marathi with no Hindi-only word ("कॉलेजचे विद्यार्थी, १७ ते २२")
 * after a Marathi turn.
 */
function stays(previous: LanguagePick, pick: LanguagePick, text: string) {
  const was = languageNameOf(previous);
  const now = languageNameOf(pick);
  if (was === 'hinglish' && now === 'en') {
    return (String(text).match(HINGLISH_COMMON) ?? []).length >= 1;
  }
  if (was === 'mr' && now === 'hi') return !HINDI_WORDS.test(text);
  return false;
}

function isHinglish(text: string): boolean {
  const t = String(text ?? '');
  if (/[\u0900-\u097F]/.test(t)) return false;
  return (
    HINGLISH_STRONG.test(t) || (t.match(HINGLISH_COMMON) ?? []).length >= 2
  );
}

/** FX20's language tag as one of the core's four, or unknown (any other language). */
function coreNameOf(tag: string | null): DetectedLanguage {
  const t = String(tag ?? '').toLowerCase();
  if (t === 'hi-latn') return 'hinglish';
  const base = t.split('-')[0];
  return base === 'hi' || base === 'mr' || base === 'en' ? base : 'unknown';
}

/** Pure, no model. An unlisted language goes to the fallback, never to another Indian language. */
export function pickLanguage(input: PickLanguageInput): LanguagePick {
  const words = String(input.text ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (input.previous && words.length <= SHORT_REPLY_WORDS) {
    return { ...input.previous, source: 'previous' };
  }
  // FX20's detector first; where it finds nothing ("credits kitne bache hain?"), the core's.
  const fx20 = coreNameOf(messageLanguageOf(String(input.text ?? ''), null));
  const core = detectLanguage(input.text);
  // Either detector's Hinglish wins over the other's English or nothing.
  const found =
    core === 'hinglish' && (fx20 === 'en' || fx20 === 'unknown')
      ? core
      : fx20 !== 'unknown'
        ? fx20
        : core;
  // FX20's Hindi with a Marathi ending is Marathi; no language at all may still be Devanagari.
  const byScript =
    found === 'unknown'
      ? devanagariPick(input.text)
      : found === 'hi' && MARATHI_HINTS.test(input.text)
        ? languagePickOf('mr')
        : found === 'en' && isHinglish(input.text)
          ? languagePickOf('hinglish')
          : null;
  if (found === 'unknown' && !byScript) {
    if (input.previous) return { ...input.previous, source: 'previous' };
    return { ...languagePickOf(input.fallback, 'default'), confidence: 0 };
  }
  const pick =
    byScript ?? languagePickOf(found as Exclude<DetectedLanguage, 'unknown'>);
  if (input.previous && stays(input.previous, pick, String(input.text ?? ''))) {
    return { ...input.previous, source: 'previous' };
  }
  if (input.allowed && !input.allowed.includes(pick.code)) {
    return { ...languagePickOf(input.fallback, 'bot_setting'), confidence: 0 };
  }
  return pick;
}

/** A line is wrong only when the detector can place it in another language. Names and numbers pass. */
export function checkTextLanguage(
  text: string,
  expected: LanguagePick,
): { ok: boolean; found: LanguagePick | null } {
  const detected = detectLanguage(text);
  if (detected === 'unknown') return { ok: true, found: null };
  // The core detector reads short Hinglish as English; the picker's Hinglish hints settle it.
  const found = detected === 'en' && isHinglish(text) ? 'hinglish' : detected;
  return {
    ok: found === languageNameOf(expected),
    found: languagePickOf(found),
  };
}

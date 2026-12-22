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
  'चालू',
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
  const found = fx20 !== 'unknown' ? fx20 : detectLanguage(input.text);
  // FX20's Hindi with a Marathi ending is Marathi; no language at all may still be Devanagari.
  const byScript =
    found === 'unknown'
      ? devanagariPick(input.text)
      : found === 'hi' &&
          (MARATHI_HINTS.test(input.text) ||
            detectLanguage(input.text) === 'mr')
        ? languagePickOf('mr')
        : null;
  if (found === 'unknown' && !byScript) {
    if (input.previous) return { ...input.previous, source: 'previous' };
    return { ...languagePickOf(input.fallback, 'default'), confidence: 0 };
  }
  const pick =
    byScript ?? languagePickOf(found as Exclude<DetectedLanguage, 'unknown'>);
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
  const found = detectLanguage(text);
  if (found === 'unknown') return { ok: true, found: null };
  return {
    ok: found === languageNameOf(expected),
    found: languagePickOf(found),
  };
}

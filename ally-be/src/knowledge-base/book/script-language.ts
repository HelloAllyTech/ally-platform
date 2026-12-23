/**
 * Assistant book (P2): a document's language from its script. Most uploads and every crawled page
 * have no language set, and the chaptering titles must be written in the document's language.
 * Script detection matched the model on 10 of 10 documents in the P0 prototype; Latin script is
 * read as English (the only Latin-script language Ally serves today).
 */
const SCRIPTS: Array<[RegExp, string]> = [
  [/[ऀ-ॿ]/g, 'hi'], // Devanagari: Hindi, or Marathi by its words (`devanagariLanguage`)
  [/[ঀ-৿]/g, 'bn'],
  [/[਀-੿]/g, 'pa'],
  [/[઀-૿]/g, 'gu'],
  [/[଀-୿]/g, 'or'],
  [/[஀-௿]/g, 'ta'],
  [/[ఀ-౿]/g, 'te'],
  [/[ಀ-೿]/g, 'kn'],
  [/[ഀ-ൿ]/g, 'ml'],
];

/** Share of letters a script needs before it decides the language (P0: 0.3). */
export const SCRIPT_SHARE = 0.3;

export function detectLanguage(texts: string[]): string {
  const sample = texts.join('\n').slice(0, 20_000);
  const letters = (sample.match(/\p{L}/gu) ?? []).length;
  if (!letters) return 'en';
  let best: [string, number] = ['en', 0];
  for (const [pattern, lang] of SCRIPTS) {
    const n = (sample.match(pattern) ?? []).length;
    if (n > best[1]) best = [lang, n];
  }
  if (best[1] / letters < SCRIPT_SHARE) return 'en';
  return best[0] === 'hi' ? devanagariLanguage(sample) : best[0];
}

/**
 * FX21 E (TA-15): small words Marathi uses and Hindi doesn't, and the reverse. Devanagari is
 * Hindi's and Marathi's script, so the script alone tagged a Marathi brochure `hi`, and its
 * chapter titles and fallback notices followed. The same approach as the chat's own check
 * (`reply-language.ts`, MARATHI_WORDS), counted over the document: whichever language's words
 * appear more often wins, and Hindi when neither shows (as before). Words both languages use
 * ("या", "का", "की", "होते") count for neither.
 */
const MARATHI_DOC_WORDS = new Set([
  'आहे',
  'आहेत',
  'आणि',
  'नाही',
  'मध्ये',
  'साठी',
  'आमच्या',
  'आमची',
  'आमचा',
  'तुमच्या',
  'तुमची',
  'तुम्ही',
  'आम्ही',
  'किंवा',
  'असते',
  'असतात',
  'करा',
  'पाहिजे',
  'मला',
  'येथे',
  'कसे',
]);
const HINDI_DOC_WORDS = new Set([
  'है',
  'हैं',
  'और',
  'नहीं',
  'में',
  'के',
  'को',
  'लिए',
  'हम',
  'आप',
  'होता',
  'होती',
  'करें',
  'चाहिए',
  'यहाँ',
  'कैसे',
]);

/** A Devanagari document's language: `mr` when its Marathi words outnumber its Hindi ones. */
export function devanagariLanguage(text: string): 'hi' | 'mr' {
  // Words of Devanagari letters and signs; the danda (।, ॥) and digits split them.
  const words = text.match(/[\u0900-\u0963\u0971-\u097F]+/g) ?? [];
  let marathi = 0;
  let hindi = 0;
  for (const word of words) {
    if (MARATHI_DOC_WORDS.has(word)) marathi += 1;
    else if (HINDI_DOC_WORDS.has(word)) hindi += 1;
  }
  return marathi > hindi ? 'mr' : 'hi';
}

/** A generic chapter title in the document's language, for when a generated one is refused. */
export function fallbackTitle(language: string, n: number): string {
  const word: Record<string, string> = { hi: 'भाग', mr: 'भाग' };
  return `${word[language] ?? 'Part'} ${n}`;
}

/**
 * Assistant book (P2): a document's language from its script. Most uploads and every crawled page
 * have no language set, and the chaptering titles must be written in the document's language.
 * Script detection matched the model on 10 of 10 documents in the P0 prototype; Latin script is
 * read as English (the only Latin-script language Ally serves today).
 */
const SCRIPTS: Array<[RegExp, string]> = [
  [/[ऀ-ॿ]/g, 'hi'], // Devanagari (Hindi, Marathi: told apart by the model, not here)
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
  return best[1] / letters >= SCRIPT_SHARE ? best[0] : 'en';
}

/** A generic chapter title in the document's language, for when a generated one is refused. */
export function fallbackTitle(language: string, n: number): string {
  const word: Record<string, string> = { hi: 'भाग', mr: 'भाग' };
  return `${word[language] ?? 'Part'} ${n}`;
}

/**
 * MM1: two small, deterministic judgements about a library item. No model call (the brief: choosing
 * costs nothing beyond the normal run).
 *
 * - `suitsLanguage`: whether an item fits the conversation's language. The owner sets the languages
 *   an item suits (default all); a guess from the person's words decides which items are offered,
 *   and the run's own reply language is checked again before anything is sent.
 * - `fitsLine`: whether an item's "Send this when…" line and the turn share any content word. A file
 *   that went without one is recorded `fitted = false` for the owner's "may not have fitted" note
 *   (decision 4, 7 Dec): logged, never blocked. It misses paraphrases (Hindi especially), which is
 *   why it never blocks.
 */
import { replyLanguageOf } from '../engine/reply-language';

/** The language code an item's `languages` uses for a reply language (`hi-latn` is Hindi). */
export function baseLanguage(
  language: string | null | undefined,
): string | null {
  const code = (language ?? '').trim().toLowerCase();
  if (!code) return null;
  return code.split(/[-_]/)[0] || null;
}

/** The language a turn is in, guessed from the person's words before the run. */
export function guessLanguage(text: string, locale?: string | null): string {
  const reply = replyLanguageOf(text, locale);
  return reply === 'hi-latn' ? 'hi' : reply;
}

/**
 * Whether an item suits a language. No languages set: all. Devanagari can't tell Hindi from
 * Marathi, so a Hindi guess also matches an item set to Marathi.
 */
export function suitsLanguage(
  languages: readonly string[],
  language: string | null,
): boolean {
  if (!languages.length || !language) return true;
  const base = baseLanguage(language);
  if (!base) return true;
  return (
    languages.includes(base) || (base === 'hi' && languages.includes('mr'))
  );
}

const STOP = new Set(
  (
    'a an the and or but if when what who whom whose which how why is are was were be been ' +
    'being do does did doing have has had having i me my we our us you your he she they them their ' +
    'it its this that these those to of in on at by for from with about as into over after before ' +
    'up down out off again then once can could would should will shall may might must not no yes ' +
    'just only also very so too than some any all each every more most other such own same ' +
    'someone somebody anyone person people asks ask asked asking tells tell says say wants want ' +
    'send sent sending here there please thanks thank hi hello ' +
    // Hindi and Hinglish function words.
    'है हैं था थे की का के को में से पर और या कि जब जो क्या कैसे भी तो ही नहीं हाँ ' +
    'hai hain tha ki ka ke ko mein se par aur ya jab jo kya kaise bhi toh hi nahi haan'
  ).split(/\s+/),
);

/** Content words, lower-cased and roughly stemmed. */
export function contentWords(text: string): Set<string> {
  const words = (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .filter((w) => !STOP.has(w))
    .map(stem)
    .filter((w) => w.length >= 3 || /[^\x00-\x7f]/.test(w));
  return new Set(words);
}

function stem(word: string): string {
  if (/[^a-z]/.test(word)) return word;
  for (const end of ['ings', 'ing', 'ied', 'ies', 'ed', 'es', 's']) {
    if (word.length > end.length + 2 && word.endsWith(end)) {
      return end === 'ied' || end === 'ies'
        ? `${word.slice(0, -end.length)}y`
        : word.slice(0, -end.length);
    }
  }
  return word;
}

/** Whether the line and the turn (the question, the reply and what was just done) share a word. */
export function fitsLine(
  sendWhen: string,
  turn: { question: string; reply: string; title?: string },
): boolean {
  const line = contentWords(sendWhen);
  if (!line.size) return true;
  const said = contentWords(`${turn.question}\n${turn.reply}`);
  for (const word of line) if (said.has(word)) return true;
  return false;
}

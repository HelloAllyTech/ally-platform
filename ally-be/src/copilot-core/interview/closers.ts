/**
 * The closer lexicon (TEXTS-AF1.md §4): words that close a question, never answer it. The server
 * refuses one as a value (AF1-LOOP-DESIGN.md §4g); ally-ai's classifier keeps the same list.
 */
export const COPILOT_CLOSERS: readonly string[] = [
  // en
  "no that's all",
  "that's all",
  "that's it",
  'ok',
  'okay',
  'thanks',
  'thank you',
  'nothing else',
  // hi
  'बस',
  'ठीक है',
  'हो गया',
  'नहीं बस',
  'धन्यवाद',
  // Hinglish
  'bas',
  'theek hai',
  'thik hai',
  'ho gaya',
  'nahi bas',
  // mr
  'ठीक आहे',
  'झालं',
  'नाही बस',
  'काही नाही',
];

const normal = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[.!,।?\s]+/g, ' ')
    .trim();

const CLOSER_SET = new Set(COPILOT_CLOSERS.map(normal));

/** The whole value is a closer ("ok", "bas", "ठीक आहे"), in any of the four languages. */
export function isCloser(value: unknown): boolean {
  return typeof value === 'string' && CLOSER_SET.has(normal(value));
}

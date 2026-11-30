/**
 * Assistant book (P2): website footers and navigation are not chapters and not answers.
 *
 * In the P0 prototype "Join our mailing list" and "Already have an account? Sign In" became
 * chapters, and with the book's map in context one was shared across documents. Two signals:
 *  - the same passage (by `text_hash`) already on at least BOILERPLATE_MIN_PAGES of the
 *    assistant's other documents; the first page of a site cannot know this yet, so
 *  - a short passage that reads as site chrome, on a page read from a web address.
 */
export const BOILERPLATE_MIN_PAGES = 2;
const SHORT = 160;
const CHROME =
  /\b(sign ?in|log ?in|sign ?up|subscribe|newsletter|mailing list|cookie|privacy policy|terms (of use|and conditions)|all rights reserved|copyright|follow us|skip to (main )?content|back to top|share (this|on))\b|©/i;

export function looksLikeChrome(text: string): boolean {
  const t = (text ?? '').trim();
  return t.length <= SHORT && CHROME.test(t);
}

export function isBoilerplate(
  text: string,
  textHash: string,
  fromWebPage: boolean,
  repeats: Map<string, number>,
): boolean {
  if ((repeats.get(textHash) ?? 0) >= BOILERPLATE_MIN_PAGES) return true;
  return fromWebPage && looksLikeChrome(text);
}

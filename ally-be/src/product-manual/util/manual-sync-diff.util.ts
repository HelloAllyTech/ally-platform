import { isUserFacingPath } from './manual-impact.util';

export interface DiffFile {
  path: string;
  patch: string;
}

const norm = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The diff the models read: user-facing files first (those are what the manual describes), then the rest,
 * each under a `### path` heading, cut at `maxChars` with a plain note of what was left out.
 */
export function buildDiffText(files: DiffFile[], maxChars: number): string {
  const ordered = [...files].sort(
    (a, b) =>
      Number(isUserFacingPath(b.path)) - Number(isUserFacingPath(a.path)),
  );
  let out = '';
  let omitted = 0;
  for (const file of ordered) {
    const block = `### ${file.path}\n${file.patch}\n\n`;
    if (out.length + block.length > maxChars) {
      omitted += 1;
      continue;
    }
    out += block;
  }
  if (omitted)
    out += `(${omitted} more changed file(s) left out for length.)\n`;
  return out;
}

/**
 * Is `quote` really in the diff? Compared with whitespace collapsed, and a leading diff marker (+ or -)
 * ignored, so a model quoting a line without its `+` still counts. Too-short quotes prove nothing.
 */
export function quoteInDiff(quote: string, diffText: string): boolean {
  const q = norm(quote.replace(/^[+-]\s?/, ''));
  if (q.length < 8) return false;
  return norm(diffText).includes(q);
}

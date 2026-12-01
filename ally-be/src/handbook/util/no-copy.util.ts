import {
  HANDBOOK_NOCOPY_MAX_SHARED_FRACTION,
  HANDBOOK_NOCOPY_MAX_VERBATIM_RUN_WORDS,
  HANDBOOK_NOCOPY_SHINGLE,
} from '../constants/handbook.constants';

/**
 * The no-copy guard (plans/book-ai §5).
 *
 * "The handbook never reproduces the original documents" is enforced here rather than hoped for:
 * every key point is compared with the passage it was written from, and rejected when it lifts
 * wording. Words, not characters, so punctuation and case never hide a copied sentence. `\p{M}`
 * is kept inside a word, otherwise Indic combining marks would split words apart.
 */

const WORD_RE = /[\p{L}\p{M}\p{N}']+/gu;

export function wordsOf(text: string): string[] {
  return (text.toLowerCase().match(WORD_RE) ?? []).map((w) =>
    w.replace(/^'+|'+$/g, ''),
  );
}

function shinglesOf(words: string[], size: number): string[] {
  if (words.length < size) return [];
  const out: string[] = [];
  for (let i = 0; i + size <= words.length; i++) {
    out.push(words.slice(i, i + size).join(' '));
  }
  return out;
}

/** The source's shingles, built once per chunk and reused for every note taken from it. */
export function buildSourceIndex(
  source: string,
  size = HANDBOOK_NOCOPY_SHINGLE,
): Set<string> {
  return new Set(shinglesOf(wordsOf(source), size));
}

export interface OverlapReport {
  /** Share of the note's shingles that also occur in the source (0 to 1). */
  sharedFraction: number;
  /** Longest run of consecutive words that also occurs verbatim in the source. */
  longestRunWords: number;
}

export function overlapOf(
  note: string,
  sourceIndex: Set<string>,
  size = HANDBOOK_NOCOPY_SHINGLE,
): OverlapReport {
  const shingles = shinglesOf(wordsOf(note), size);
  if (shingles.length === 0) return { sharedFraction: 0, longestRunWords: 0 };

  let shared = 0;
  let run = 0;
  let longestRun = 0;
  for (const s of shingles) {
    if (sourceIndex.has(s)) {
      shared += 1;
      run += 1;
      longestRun = Math.max(longestRun, run);
    } else {
      run = 0;
    }
  }
  return {
    sharedFraction: shared / shingles.length,
    // k consecutive shared shingles of `size` words cover k + size - 1 words.
    longestRunWords: longestRun === 0 ? 0 : longestRun + size - 1,
  };
}

export function copiesSource(
  note: string,
  sourceIndex: Set<string>,
  limits: { maxSharedFraction: number; maxRunWords: number } = {
    maxSharedFraction: HANDBOOK_NOCOPY_MAX_SHARED_FRACTION,
    maxRunWords: HANDBOOK_NOCOPY_MAX_VERBATIM_RUN_WORDS,
  },
): boolean {
  const { sharedFraction, longestRunWords } = overlapOf(note, sourceIndex);
  return (
    sharedFraction > limits.maxSharedFraction ||
    longestRunWords >= limits.maxRunWords
  );
}

/**
 * Wording that points at the document a key point came from. A handbook reads in its own voice and
 * never names or alludes to its sources, so a point that does is dropped (or the model told off).
 */
const SOURCE_REFERENCE_PATTERNS: RegExp[] = [
  /\b(the|this|that|our|these)\s+(author|authors|book|books|chapter|chapters|document|paper|report|whitepaper|white paper|article|essay|text|volume|edition|publisher|handbook)\b/i,
  /\b(according to|as (the )?(author|book|report|paper|text) (says|states|notes|argues))\b/i,
  /\b(figure|fig\.|table|exhibit|appendix|page|pp?\.)\s*\d+/i,
  /\b(in|see|refer to)\s+chapter\s+\d+/i,
  /\b(isbn|copyright|©|all rights reserved)\b/i,
];

export function referencesSource(note: string): boolean {
  return SOURCE_REFERENCE_PATTERNS.some((re) => re.test(note));
}

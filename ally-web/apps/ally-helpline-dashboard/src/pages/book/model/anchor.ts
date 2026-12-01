/**
 * Text-quote anchors for highlights and notes (PLAN §9.11).
 *
 * A passage is remembered as the exact words plus up to 60 characters either side
 * ({exact, prefix, suffix}) — nothing about where it sat in the markup, so it
 * survives the chapter being re-rendered, re-flowed or revised. After a revision
 * the passage is looked for again: exact words first (the prefix/suffix choose
 * between repeats), then the same neighbourhood with edited words, then the
 * closest-looking stretch of text. If nothing resembles it any more it is
 * "orphaned": the reader's note is kept and shown as "This passage has changed".
 *
 * Everything here works on plain strings (the flattened chapter text, see
 * domText.ts) so it is easy to test and has no DOM dependency.
 */
import { NOTE_CONTEXT_MAX, NOTE_EXACT_MAX, type NoteAnchor } from "../state/bookLocalState";

export type Located = { start: number; end: number; how: "exact" | "fuzzy" };

/** How alike two stretches of text must look to count as "the same passage, edited". */
const FUZZY_THRESHOLD = 0.72;
/** Shorter passages carry too little to match by resemblance: they are exact or orphaned. */
const FUZZY_MIN_LENGTH = 14;

const chars = (s: string): string[] => Array.from(s);
/** Length the way the server counts it: in characters, not UTF-16 units. */
export const charLength = (s: string): number => chars(s).length;

/**
 * Cuts the first `max` characters of `s`, at a word boundary where one is close,
 * never in the middle of a character.
 */
const clipStart = (s: string, max: number): string => {
  const c = chars(s);
  if (c.length <= max) return s;
  let end = max;
  for (let i = max; i > max - 40 && i > 0; i -= 1) {
    if (/\s/.test(c[i])) {
      end = i;
      break;
    }
  }
  return c.slice(0, end).join("");
};

const takeLast = (s: string, max: number): string => chars(s).slice(-max).join("");
const takeFirst = (s: string, max: number): string => chars(s).slice(0, max).join("");

/**
 * The anchor for `text[start, end)`. Surrounding whitespace is trimmed off the
 * selection (people select a trailing space or a paragraph break without meaning
 * to). A passage longer than 300 characters keeps its first 300: the server caps the
 * quote, and a prefix of a passage is still a sound way to find it. `truncated`
 * says that happened so the caller can tell the reader.
 */
export const buildAnchor = (
  text: string,
  start: number,
  end: number,
): { anchor: NoteAnchor; start: number; end: number; truncated: boolean } | null => {
  let s = Math.max(0, Math.min(start, text.length));
  let e = Math.max(s, Math.min(end, text.length));
  while (s < e && /\s/.test(text[s])) s += 1;
  while (e > s && /\s/.test(text[e - 1])) e -= 1;
  if (s >= e) return null;
  const whole = text.slice(s, e);
  const exact = clipStart(whole, NOTE_EXACT_MAX);
  if (!exact.trim()) return null;
  const truncated = exact.length < whole.length;
  const endAt = s + exact.length;
  return {
    anchor: {
      exact,
      prefix: takeLast(text.slice(0, s), NOTE_CONTEXT_MAX),
      suffix: takeFirst(text.slice(endAt), NOTE_CONTEXT_MAX),
    },
    start: s,
    end: endAt,
    truncated,
  };
};

const occurrences = (text: string, needle: string): number[] => {
  const out: number[] = [];
  if (!needle) return out;
  let from = 0;
  for (;;) {
    const i = text.indexOf(needle, from);
    if (i < 0) return out;
    out.push(i);
    from = i + 1;
  }
};

const commonSuffix = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n += 1;
  return n;
};
const commonPrefix = (a: string, b: string): number => {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n += 1;
  return n;
};

/** Of several places the same words occur, the one whose neighbours match the stored ones best. */
const bestByContext = (text: string, anchor: NoteAnchor, starts: number[]): number => {
  let best = starts[0];
  let bestScore = -1;
  for (const s of starts) {
    const before = text.slice(Math.max(0, s - anchor.prefix.length), s);
    const after = text.slice(
      s + anchor.exact.length,
      s + anchor.exact.length + anchor.suffix.length,
    );
    const score = commonSuffix(before, anchor.prefix) + commonPrefix(after, anchor.suffix);
    if (score > bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best;
};

/** Sørensen–Dice similarity of two strings' character pairs, 0–1. Case and spacing don't count. */
export const similarity = (a: string, b: string): number => {
  const norm = (x: string) => x.toLocaleLowerCase().replace(/\s+/g, " ").trim();
  const x = norm(a);
  const y = norm(b);
  if (x === y) return 1;
  if (x.length < 2 || y.length < 2) return 0;
  const counts = new Map<string, number>();
  for (let i = 0; i < x.length - 1; i += 1) {
    const g = x.slice(i, i + 2);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  let shared = 0;
  for (let i = 0; i < y.length - 1; i += 1) {
    const g = y.slice(i, i + 2);
    const n = counts.get(g) ?? 0;
    if (n > 0) {
      shared += 1;
      counts.set(g, n - 1);
    }
  }
  return (2 * shared) / (x.length - 1 + (y.length - 1));
};

/** `text` with runs of whitespace collapsed to one space, and where each kept character came from. */
const collapse = (text: string): { out: string; map: number[] } => {
  const map: number[] = [];
  let out = "";
  let prevSpace = false;
  for (let i = 0; i < text.length; i += 1) {
    const isSpace = /\s/.test(text[i]);
    if (isSpace && prevSpace) continue;
    out += isSpace ? " " : text[i];
    map.push(i);
    prevSpace = isSpace;
  }
  return { out, map };
};

/**
 * Prefix and suffix still sit where they did, with different words between them:
 * the passage was edited in place. Accept it when what is there still resembles
 * what the reader selected.
 */
const betweenContext = (text: string, anchor: NoteAnchor): Located | null => {
  const p = takeLast(anchor.prefix, 24);
  const q = takeFirst(anchor.suffix, 24);
  if (p.length < 8 || q.length < 8) return null;
  const L = anchor.exact.length;
  let best: { start: number; end: number; score: number } | null = null;
  for (const pi of occurrences(text, p)) {
    const start = pi + p.length;
    const from = start + Math.max(1, Math.floor(L * 0.4));
    const limit = start + Math.ceil(L * 1.8) + 20;
    const qi = text.indexOf(q, from);
    if (qi < 0 || qi > limit) continue;
    const score = similarity(text.slice(start, qi), anchor.exact);
    if (score >= 0.45 && (!best || score > best.score)) best = { start, end: qi, score };
  }
  return best ? { start: best.start, end: best.end, how: "fuzzy" } : null;
};

/** Slides a window about the passage's length across the text and keeps the closest-looking one. */
const closestWindow = (text: string, anchor: NoteAnchor): Located | null => {
  const L = anchor.exact.length;
  if (L < FUZZY_MIN_LENGTH || text.length < L / 2) return null;
  const stride = Math.max(4, Math.floor(L / 10));
  let best = { start: 0, end: 0, score: 0 };
  const consider = (start: number, len: number) => {
    const s = Math.max(0, start);
    const e = Math.min(text.length, s + len);
    if (e - s < L / 2) return;
    const score = similarity(text.slice(s, e), anchor.exact);
    if (score > best.score) best = { start: s, end: e, score };
  };
  for (let s = 0; s < text.length; s += stride) consider(s, L);
  if (best.score < FUZZY_THRESHOLD - 0.2) return null;
  // Refine around the best window: nudge the start and length by small steps.
  const centre = best.start;
  const fine = Math.max(1, Math.floor(stride / 4));
  for (let ds = -stride; ds <= stride; ds += fine) {
    for (const f of [0.85, 1, 1.15]) consider(centre + ds, Math.round(L * f));
  }
  return best.score >= FUZZY_THRESHOLD ? { start: best.start, end: best.end, how: "fuzzy" } : null;
};

/**
 * Where the passage is in `text` now, or null if it can no longer be found.
 * `how` is "exact" when the very words are still there.
 */
export const locateAnchor = (text: string, anchor: NoteAnchor): Located | null => {
  if (!anchor.exact) return null;

  const exact = occurrences(text, anchor.exact);
  if (exact.length) {
    const start = exact.length === 1 ? exact[0] : bestByContext(text, anchor, exact);
    return { start, end: start + anchor.exact.length, how: "exact" };
  }

  // Same words, different spacing or line breaks (the text re-flowed).
  const flat = collapse(text);
  const wanted = collapse(anchor.exact).out;
  const hits = occurrences(flat.out, wanted);
  if (hits.length) {
    const first = hits[0];
    const start = flat.map[first];
    const endFlat = first + wanted.length - 1;
    return { start, end: flat.map[endFlat] + 1, how: "exact" };
  }

  return betweenContext(text, anchor) ?? closestWindow(text, anchor);
};

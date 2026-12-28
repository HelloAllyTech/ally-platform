import { CAPTURE_LIMITS } from './capture.constants';

/**
 * Capture's rules as pure functions (chunk 04). The model only suggests a title, a type and an
 * area; code decides what of that is kept (rule 3).
 */

export interface TypeOption {
  id: string;
  key: string;
  name: string;
}

export interface Understood {
  title: string | null;
  typeId: string | null;
  area: string | null;
}

const squash = (value: string): string => value.replace(/\s+/g, ' ').trim();

const cap = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

/**
 * Hub-fixes 12-10: a title is stored whole, never with "…" (the admin truncates where it must).
 * Only the column's limit cuts it, at the last word that fits.
 */
const fitTitle = (value: string, max: number): string => {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return (space >= max / 2 ? cut.slice(0, space) : cut)
    .replace(/[\s.,;:!?-]+$/, '')
    .trimEnd();
};

/** The person's words, tidied: trimmed, never empty, capped. */
export function cleanWords(words: unknown): string | null {
  if (typeof words !== 'string') return null;
  const text = words.trim();
  if (!text) return null;
  return text.slice(0, CAPTURE_LIMITS.WORDS_MAX);
}

/** A title from the words, for when nothing was understood: their first sentence, whole. */
export function fallbackTitle(words: string): string {
  const firstSentence = squash(words).split(/(?<=[.!?])\s/)[0] ?? '';
  const title = firstSentence.replace(/[.!?,;:]+$/, '');
  return fitTitle(title || squash(words), CAPTURE_LIMITS.TITLE_MAX);
}

export function cleanTitle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = squash(value).replace(/^["'“”]+|["'“”]+$/g, '');
  return text ? fitTitle(text, CAPTURE_LIMITS.TITLE_MAX) : null;
}

export function cleanArea(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = squash(value);
  return text ? cap(text, CAPTURE_LIMITS.AREA_MAX) : null;
}

/**
 * Reads the model's JSON answer. Anything unusable is dropped: a type key that isn't one of
 * Settings' current types, an empty title, a non-string area. Never throws.
 */
export function checkUnderstanding(
  raw: string,
  types: TypeOption[],
): Understood {
  let parsed: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      parsed = value as Record<string, unknown>;
    }
  } catch {
    parsed = {};
  }
  const typeKey =
    typeof parsed.type === 'string' ? parsed.type.trim().toLowerCase() : '';
  const type = types.find((t) => t.key.toLowerCase() === typeKey);
  return {
    title: cleanTitle(parsed.title),
    typeId: type?.id ?? null,
    area: cleanArea(parsed.area),
  };
}

/** Midnight IST (UTC+5:30, no DST) at or before `now`, as a UTC instant. */
export function istDayStart(now: Date): Date {
  const offsetMs = (5 * 60 + 30) * 60_000;
  const local = new Date(now.getTime() + offsetMs);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offsetMs);
}

const STOPWORDS = new Set(
  (
    'a an and are as at be been but by can cant could do does dont for from get gets got had has ' +
    'have how i if in into is it its just keep keeps like me more my no not now of on one or our ' +
    'out right so some still than that the their them then there these they this those to too ' +
    'up us very was we were what when where which while who why will with would you your ' +
    'every each month week day time want need needs make makes takes take'
  ).split(' '),
);

/** Content words, lowercased, with a crude plural strip, so "scores" meets "score". */
export function contentWords(text: string): Set<string> {
  const words = new Set<string>();
  for (const token of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (token.length < 3 || STOPWORDS.has(token)) continue;
    const stem =
      token.length > 4 && token.endsWith('s') && !token.endsWith('ss')
        ? token.slice(0, -1)
        : token;
    words.add(stem);
  }
  return words;
}

export interface SimilarCandidate {
  id: string;
  title?: string;
  text: string;
}

/** The tag we put on our own test items: never a word two ideas share. */
const TEST_TAG = /\[test\]/gi;

/**
 * Earlier ideas about the same thing, best first, at most SIMILAR_MAX. A word counts by how rare it
 * is among the ideas, so "countdown" says more than "course", and the score is half how much of
 * this idea the other holds and half how much of the other's title this one does: a short idea
 * still finds a long one about it (12-23, live: a plain word count missed the same idea already on
 * the Roadmap and offered three that only shared "course").
 */
export function rankSimilar(
  words: string,
  candidates: SimilarCandidate[],
): { id: string; score: number }[] {
  const mine = contentWords(words.replace(TEST_TAG, ' '));
  if (mine.size === 0) return [];
  const others = candidates.map((c) => ({
    id: c.id,
    title: contentWords((c.title ?? c.text).replace(TEST_TAG, ' ')),
    all: contentWords(`${c.title ?? ''} ${c.text}`.replace(TEST_TAG, ' ')),
  }));
  const seen = new Map<string, number>();
  for (const o of others)
    for (const w of o.all) seen.set(w, (seen.get(w) ?? 0) + 1);
  const weight = (w: string) =>
    Math.log(1 + (others.length + 1) / (1 + (seen.get(w) ?? 0)));
  const sum = (set: Iterable<string>) => {
    let total = 0;
    for (const w of set) total += weight(w);
    return total;
  };
  const total = sum(mine);
  const ranked: { id: string; score: number }[] = [];
  for (const o of others) {
    const shared = [...mine].filter((w) => o.all.has(w));
    if (shared.length < CAPTURE_LIMITS.SIMILAR_MIN_SHARED) continue;
    const titleTotal = sum(o.title);
    const inTitle = titleTotal
      ? sum([...o.title].filter((w) => mine.has(w))) / titleTotal
      : 0;
    const score = 0.5 * (sum(shared) / total) + 0.5 * inTitle;
    if (score < CAPTURE_LIMITS.SIMILAR_MIN_SCORE) continue;
    ranked.push({ id: o.id, score: Math.round(score * 1000) / 1000 });
  }
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, CAPTURE_LIMITS.SIMILAR_MAX);
}

/** Why an idea can't be deleted (chunk 10i), or null when its owner may delete it for good. */
export type DeleteBlocker = 'not_owner' | 'opportunity' | 'imported';

/**
 * Chunk 10i: only the owner deletes, and only an idea that never became an Opportunity (no
 * Opportunity row, no OPP code) and never came from the old Roadmap (no old code, no import row).
 * Read twice: for the page's `canDelete`, and again inside the delete's transaction.
 */
export function deleteBlocker(
  idea: {
    ownerUserId: number;
    state: string;
    oldRoadmapCode?: string | null;
  },
  facts: { opportunity: boolean; imported: boolean },
  userId: number,
): DeleteBlocker | null {
  if (idea.ownerUserId !== userId) return 'not_owner';
  if (idea.state === 'opportunity' || facts.opportunity) return 'opportunity';
  if (idea.oldRoadmapCode || facts.imported) return 'imported';
  return null;
}

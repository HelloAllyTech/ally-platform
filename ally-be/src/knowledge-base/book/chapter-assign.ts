/**
 * Assistant book (P2): placing every passage in a chapter, in CODE.
 *
 * The P0 prototype proved the model cannot be trusted to place passages: it left out 64 of 218
 * and put 8 in two chapters, worst on long pages. So the model only NAMES and DESCRIBES chapters
 * (and says which passages it is sure of); this file assigns every passage, merges chapters that
 * are too small, and validates. A passage is never left without a chapter.
 */

export interface ProposedChapter {
  /** Set when the model reused a chapter already in the book. */
  existingId?: string | null;
  title: string;
  description: string;
  /** Zero-based passage positions the model placed here. */
  passages: number[];
}

export interface Assignment {
  /** One entry per passage: the index into `chapters`. */
  chapterOf: number[];
  chapters: ProposedChapter[];
  /** Passages the model did not place (or placed twice), before code assigned them. */
  unplacedByModel: number;
  duplicatedByModel: number;
}

/** Reject and retry the model call above this share of unplaced passages. */
export const MAX_UNPLACED_SHARE = 0.1;
/** Smallest chapter kept from one document. */
export const MIN_CHAPTER_PASSAGES = 3;
/** At most one new chapter per this many passages of one document. */
export const PASSAGES_PER_CHAPTER = 3;

const words = (text: string) =>
  new Set(
    (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(Boolean),
  );

function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n += 1;
  return n / Math.sqrt(a.size * b.size);
}

/** Share of passages the model left out, to decide on a retry. */
export function unplacedShare(
  count: number,
  chapters: ProposedChapter[],
): number {
  if (!count) return 0;
  const placed = new Set<number>();
  for (const c of chapters)
    for (const p of c.passages) if (p >= 0 && p < count) placed.add(p);
  return (count - placed.size) / count;
}

/**
 * Assign every passage to one chapter.
 *
 * 1. The model's placements, first wins (a duplicate keeps its first chapter).
 * 2. A passage left out joins the chapter of the passage before it (documents read in order),
 *    else the one after it, else the chapter whose title and description share most words with
 *    it. (The prototype suggested the nearest chapter by embedding; the vectors are made in
 *    ally-ai after this step, so word overlap stands in, behind document order.)
 * 3. Chapters with no passages are dropped. New chapters below MIN_CHAPTER_PASSAGES, or beyond
 *    one per PASSAGES_PER_CHAPTER passages, merge into a neighbour in document order. A reused
 *    (existing) chapter is never merged away: its title is the book's stable map.
 */
export function assignPassages(
  passages: string[],
  proposed: ProposedChapter[],
): Assignment {
  const count = passages.length;
  const chapters = proposed
    .filter((c) => c.title?.trim())
    .map((c) => ({ ...c, passages: [...(c.passages ?? [])] }));
  if (!chapters.length) {
    throw new Error('the model proposed no chapters');
  }
  const chapterOf: number[] = new Array(count).fill(-1);
  let duplicated = 0;
  chapters.forEach((c, ci) => {
    for (const p of c.passages) {
      if (!Number.isInteger(p) || p < 0 || p >= count) continue;
      if (chapterOf[p] === -1) chapterOf[p] = ci;
      else if (chapterOf[p] !== ci) duplicated += 1;
    }
  });
  const unplaced = chapterOf.filter((c) => c === -1).length;

  const vocab = chapters.map((c) => words(`${c.title} ${c.description}`));
  for (let p = 0; p < count; p++) {
    if (chapterOf[p] !== -1) continue;
    const before = p > 0 ? chapterOf[p - 1] : -1;
    if (before !== -1) {
      chapterOf[p] = before;
      continue;
    }
    const after = chapterOf.slice(p + 1).find((c) => c !== -1);
    if (after !== undefined) {
      chapterOf[p] = after;
      continue;
    }
    const w = words(passages[p]);
    let best = 0;
    let bestScore = -1;
    vocab.forEach((v, ci) => {
      const s = overlap(w, v);
      if (s > bestScore) [best, bestScore] = [ci, s];
    });
    chapterOf[p] = best;
  }

  mergeSmall(chapterOf, chapters, count);

  // Renumber to the chapters still used, in order of first appearance.
  const order: number[] = [];
  for (const c of chapterOf) if (!order.includes(c)) order.push(c);
  const used = order.map((ci) => chapters[ci]);
  const remap = new Map(order.map((ci, i) => [ci, i]));
  const final = chapterOf.map((c) => remap.get(c)!);
  used.forEach((c, i) => {
    c.passages = final.flatMap((ch, p) => (ch === i ? [p] : []));
  });
  return {
    chapterOf: final,
    chapters: used,
    unplacedByModel: unplaced,
    duplicatedByModel: duplicated,
  };
}

function mergeSmall(
  chapterOf: number[],
  chapters: ProposedChapter[],
  count: number,
): void {
  if (count < MIN_CHAPTER_PASSAGES) {
    // Too short to split: one chapter, the first one used.
    const first = chapterOf[0];
    chapterOf.fill(first);
    return;
  }
  const maxChapters = Math.max(1, Math.floor(count / PASSAGES_PER_CHAPTER));
  for (;;) {
    const sizes = new Map<number, number>();
    for (const c of chapterOf) sizes.set(c, (sizes.get(c) ?? 0) + 1);
    const mergeable = [...sizes.entries()]
      .filter(([ci]) => !chapters[ci].existingId)
      .sort((a, b) => a[1] - b[1]);
    const tooMany = sizes.size > maxChapters;
    const smallest = mergeable[0];
    if (!smallest) return;
    if (smallest[1] >= MIN_CHAPTER_PASSAGES && !tooMany) return;
    if (sizes.size === 1) return;
    const victim = smallest[0];
    // The neighbour in document order: the chapter of the passage just before its first one,
    // else just after its last one.
    const first = chapterOf.indexOf(victim);
    const last = chapterOf.lastIndexOf(victim);
    let target = -1;
    for (let p = first - 1; p >= 0 && target === -1; p--)
      if (chapterOf[p] !== victim) target = chapterOf[p];
    for (let p = last + 1; p < count && target === -1; p++)
      if (chapterOf[p] !== victim) target = chapterOf[p];
    if (target === -1) return;
    for (let p = 0; p < count; p++)
      if (chapterOf[p] === victim) chapterOf[p] = target;
  }
}

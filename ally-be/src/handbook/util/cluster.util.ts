import {
  HANDBOOK_IA_MAX_CHILDREN,
  HANDBOOK_IA_MIN_CHILDREN,
  HANDBOOK_IA_TARGET_CHILDREN,
  HANDBOOK_KMEANS_ITERATIONS,
  HANDBOOK_MAX_CHAPTERS,
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_TARGET_NOTES_PER_CHAPTER,
} from '../constants/handbook-generation.constants';
import { dot, normalise } from './vector.util';

/**
 * Deterministic embedding clustering for the handbook skeleton (plans/book-ai §6).
 *
 * Bottom-up and size-constrained, so the information-architecture limits hold by construction:
 * key points → chapters (each with at least the minimum number of key points), chapters →
 * subsections (4–9 each), subsections → sections (4–9 each), sections at the root (≤ 9). Same
 * input order, same output: there is no randomness anywhere (no seeds, no Math.random).
 */

/** How many groups `items` things should be cut into so every group has 4–9 members. */
export function groupCount(
  items: number,
  min = HANDBOOK_IA_MIN_CHILDREN,
  max = HANDBOOK_IA_MAX_CHILDREN,
  target = HANDBOOK_IA_TARGET_CHILDREN,
  maxGroups = Infinity,
): number {
  if (items <= 0) return 0;
  // Fewer items than one full group can hold at its minimum: one (thin) group, the only option.
  if (items < min) return 1;
  const lo = Math.ceil(items / max);
  const hi = Math.floor(items / min);
  // Never more groups than the level above can hold (lo still fits: the caller caps `items`).
  return Math.max(
    lo,
    Math.min(hi, maxGroups, Math.max(lo, Math.round(items / target))),
  );
}

/** Subsections: never more than 9 sections x 9 can hold. */
export const MAX_SUBSECTIONS =
  HANDBOOK_IA_MAX_CHILDREN * HANDBOOK_IA_MAX_CHILDREN;

/**
 * How many chapters a corpus of `notes` key points becomes. About ten key points each, never fewer
 * than the minimum, at least four chapters when there is material for four (so a small book still
 * has a real subsection), and never more than 9 x 9 x 9.
 */
export function chapterCount(
  notes: number,
  target = HANDBOOK_TARGET_NOTES_PER_CHAPTER,
  minNotes = HANDBOOK_MIN_NOTES_PER_CHAPTER,
): number {
  if (notes <= 0) return 0;
  const byMin = Math.floor(notes / minNotes);
  if (byMin <= 1) return 1;
  const want = Math.max(
    Math.round(notes / target),
    Math.min(HANDBOOK_IA_MIN_CHILDREN, byMin),
  );
  return Math.max(1, Math.min(want, byMin, HANDBOOK_MAX_CHAPTERS));
}

/**
 * Sections at the root: like `groupCount`, but once there are enough subsections for four full
 * sections (16+), there are at least four, so the front door never shows two or three giant ones.
 */
export function rootGroupCount(subsections: number): number {
  const k = groupCount(
    subsections,
    HANDBOOK_IA_MIN_CHILDREN,
    HANDBOOK_IA_MAX_CHILDREN,
    HANDBOOK_IA_TARGET_CHILDREN,
    HANDBOOK_IA_MAX_CHILDREN,
  );
  const floor = HANDBOOK_IA_MIN_CHILDREN * HANDBOOK_IA_MIN_CHILDREN;
  return subsections >= floor ? Math.max(HANDBOOK_IA_MIN_CHILDREN, k) : k;
}

export function subsectionCount(chapters: number): number {
  return groupCount(
    chapters,
    HANDBOOK_IA_MIN_CHILDREN,
    HANDBOOK_IA_MAX_CHILDREN,
    HANDBOOK_IA_TARGET_CHILDREN,
    MAX_SUBSECTIONS,
  );
}

export interface PlanShape {
  chapters: number;
  subsections: number;
  sections: number;
}

export function planShape(notes: number): PlanShape {
  const chapters = chapterCount(notes);
  const subsections = subsectionCount(chapters);
  const sections = rootGroupCount(subsections);
  return { chapters, subsections, sections };
}

export function centroidOf(vectors: Float32Array[]): Float32Array {
  const dim = vectors[0]?.length ?? 0;
  const sum = new Float32Array(dim);
  for (const v of vectors) for (let i = 0; i < dim; i++) sum[i] += v[i];
  return normalise(sum);
}

/** Farthest-point seeding from item 0: deterministic and spreads the seeds across the space. */
function seedCentroids(vectors: Float32Array[], k: number): Float32Array[] {
  const seeds = [vectors[0]];
  const best = new Float64Array(vectors.length).fill(-Infinity);
  while (seeds.length < k) {
    const last = seeds[seeds.length - 1];
    let pick = -1;
    let pickSim = Infinity;
    for (let i = 0; i < vectors.length; i++) {
      const s = dot(vectors[i], last);
      if (s > best[i]) best[i] = s;
      if (best[i] < pickSim) {
        pickSim = best[i];
        pick = i;
      }
    }
    seeds.push(vectors[pick]);
  }
  return seeds;
}

function nearest(v: Float32Array, centroids: Float32Array[]): number {
  let bi = 0;
  let bs = -Infinity;
  for (let c = 0; c < centroids.length; c++) {
    const s = dot(v, centroids[c]);
    if (s > bs) {
      bs = s;
      bi = c;
    }
  }
  return bi;
}

/**
 * Split `vectors` into exactly `k` groups whose sizes are within [minSize, maxSize]. The caller
 * guarantees `k * minSize <= n <= k * maxSize`. Returns groups of indices into `vectors`, each
 * sorted ascending, and the groups ordered by their first member.
 *
 * k-means (spherical, farthest-point seeds, a fixed number of passes), then a capacitated
 * assignment (most confident items first, each to its best group with room), then a repair pass
 * that tops up any group below the minimum from groups above it, moving the item that costs the
 * least similarity.
 */
export function balancedClusters(
  vectors: Float32Array[],
  k: number,
  minSize: number,
  maxSize: number,
): number[][] {
  const n = vectors.length;
  if (n === 0 || k <= 0) return [];
  if (k === 1) return [vectors.map((_, i) => i)];
  if (k * minSize > n || k * maxSize < n) {
    throw new Error('balancedClusters: infeasible size bounds');
  }

  let centroids = seedCentroids(vectors, k);
  const iterations =
    n * k > 5_000_000
      ? Math.ceil(HANDBOOK_KMEANS_ITERATIONS / 2)
      : HANDBOOK_KMEANS_ITERATIONS;
  for (let it = 0; it < iterations; it++) {
    const members: Float32Array[][] = Array.from({ length: k }, () => []);
    for (const v of vectors) members[nearest(v, centroids)].push(v);
    centroids = members.map((m, c) =>
      m.length ? centroidOf(m) : centroids[c],
    );
  }

  // Capacitated assignment, most confident first.
  const order = vectors
    .map((v, i) => {
      let b1 = -Infinity;
      let b2 = -Infinity;
      for (const c of centroids) {
        const s = dot(v, c);
        if (s > b1) {
          b2 = b1;
          b1 = s;
        } else if (s > b2) b2 = s;
      }
      return { i, margin: b1 - b2 };
    })
    .sort((a, b) => b.margin - a.margin || a.i - b.i);
  const groupOf = new Int32Array(n).fill(-1);
  const size = new Int32Array(k);
  for (const { i } of order) {
    const sims = centroids.map((c, ci) => ({ ci, s: dot(vectors[i], c) }));
    sims.sort((a, b) => b.s - a.s || a.ci - b.ci);
    const target = sims.find((x) => size[x.ci] < maxSize)!;
    groupOf[i] = target.ci;
    size[target.ci] += 1;
  }

  // Top up groups below the minimum. Each move grows a short group and never takes a donor
  // below the minimum, so this terminates.
  for (let g = 0; g < k; g++) {
    while (size[g] < minSize) {
      let pick = -1;
      let pickCost = Infinity;
      for (let i = 0; i < n; i++) {
        const own = groupOf[i];
        if (own === g || size[own] <= minSize) continue;
        const cost =
          dot(vectors[i], centroids[own]) - dot(vectors[i], centroids[g]);
        if (cost < pickCost) {
          pickCost = cost;
          pick = i;
        }
      }
      if (pick < 0) throw new Error('balancedClusters: no donor');
      size[groupOf[pick]] -= 1;
      groupOf[pick] = g;
      size[g] += 1;
    }
  }

  const groups: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) groups[groupOf[i]].push(i);
  return groups.filter((g) => g.length > 0).sort((a, b) => a[0] - b[0]);
}

/** The groups a level of `count` items becomes, sized for the IA limits. */
export function groupForLevel(
  vectors: Float32Array[],
  root = false,
): number[][] {
  const k = root
    ? rootGroupCount(vectors.length)
    : subsectionCount(vectors.length);
  if (k <= 1) return [vectors.map((_, i) => i)];
  return balancedClusters(
    vectors,
    k,
    HANDBOOK_IA_MIN_CHILDREN,
    HANDBOOK_IA_MAX_CHILDREN,
  );
}

export interface SkeletonChapter {
  /** Indices into the note list. */
  notes: number[];
  centroid: Float32Array;
}
export interface SkeletonSubsection {
  chapters: SkeletonChapter[];
  centroid: Float32Array;
}
export interface SkeletonSection {
  subsections: SkeletonSubsection[];
  centroid: Float32Array;
}

/**
 * The whole three-level skeleton from note embeddings (notes must be in a stable order, e.g. by
 * id). Chapters: as many as `chapterCount`, each ≥ the minimum key points; the leaf cap is loose
 * (a dense corpus makes denser chapters, not more of them).
 */
export function buildSkeleton(noteVectors: Float32Array[]): SkeletonSection[] {
  const n = noteVectors.length;
  if (n === 0) return [];
  const c = chapterCount(n);
  const maxPerChapter = Math.max(
    HANDBOOK_TARGET_NOTES_PER_CHAPTER * 3,
    Math.ceil((n / c) * 1.5),
  );
  const minPerChapter = Math.min(
    HANDBOOK_MIN_NOTES_PER_CHAPTER,
    Math.floor(n / c),
  );
  const leafGroups =
    c <= 1
      ? [noteVectors.map((_, i) => i)]
      : balancedClusters(noteVectors, c, minPerChapter, maxPerChapter);
  const chapters: SkeletonChapter[] = leafGroups.map((g) => ({
    notes: g,
    centroid: centroidOf(g.map((i) => noteVectors[i])),
  }));

  const subGroups = groupForLevel(chapters.map((ch) => ch.centroid));
  const subsections: SkeletonSubsection[] = subGroups.map((g) => ({
    chapters: g.map((i) => chapters[i]),
    centroid: centroidOf(g.map((i) => chapters[i].centroid)),
  }));

  const secGroups = groupForLevel(
    subsections.map((s) => s.centroid),
    true,
  );
  return secGroups.map((g) => ({
    subsections: g.map((i) => subsections[i]),
    centroid: centroidOf(g.map((i) => subsections[i].centroid)),
  }));
}

/** Indices of `vectors` ordered by closeness to `centroid` (most central first). */
export function byCentrality(
  vectors: Float32Array[],
  indices: number[],
  centroid: Float32Array,
): number[] {
  return [...indices].sort(
    (a, b) => dot(vectors[b], centroid) - dot(vectors[a], centroid) || a - b,
  );
}

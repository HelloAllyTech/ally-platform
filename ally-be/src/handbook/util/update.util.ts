import {
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_ASSIGN_MARGIN,
  HANDBOOK_ASSIGN_STRONG_SIMILARITY,
  HANDBOOK_COMPACT_EVERY_REVISIONS,
  HANDBOOK_GRADE_SMALL_DIFF_SHARE,
  HANDBOOK_REVISE_MAX_DELTA_SHARE,
} from '../constants/handbook-generation.constants';
import { HandbookChangeGrade } from '../enum/handbook.enum';
import { inputHash } from './outline.util';
import { wordsOf } from './no-copy.util';
import { centroidOf } from './cluster.util';
import { dot } from './vector.util';

/**
 * Incremental updates as pure functions (plans/book-ai §7.1–§7.3): which chapter a new key point
 * belongs to, whether a dirty chapter is revised or written again in full, and when a change is
 * small enough to grade without a model. No database, no model: tested directly.
 */

// ── §7.1 Assignment with a margin rule ─────────────────────────────────────────────────────────

export interface AssignTarget {
  id: string;
  /** Unit vector of the chapter's brief, when embedded. */
  brief: Float32Array | null;
  /** Unit centroid of the chapter's key points, when it has any. */
  centroid: Float32Array | null;
}

export interface MarginAssignment {
  /** Chapter id → key point ids it takes. */
  added: Map<string, string[]>;
  /** Key point ids that fit no chapter: too weak a match, or torn between two. */
  orphans: string[];
  /** How many of the orphans were a strong match that lost on the margin (for the preview). */
  ambiguous: number;
}

/** A key point's score against a chapter: the better of brief and centroid similarity. */
export function assignScore(v: Float32Array, t: AssignTarget): number {
  return Math.max(
    t.brief ? dot(v, t.brief) : -1,
    t.centroid ? dot(v, t.centroid) : -1,
  );
}

/**
 * Each key point goes to its top chapter only when that chapter scores at least `strong` AND beats
 * the runner-up by at least `margin`; otherwise it waits in the orphan pool. Ties are broken by
 * chapter id so the result is repeatable.
 */
export function assignByMargin(
  notes: { id: string; vector: Float32Array }[],
  targets: AssignTarget[],
  strong = HANDBOOK_ASSIGN_STRONG_SIMILARITY,
  margin = HANDBOOK_ASSIGN_MARGIN,
): MarginAssignment {
  const added = new Map<string, string[]>();
  const orphans: string[] = [];
  let ambiguous = 0;
  const sorted = [...targets].sort((a, b) => a.id.localeCompare(b.id));
  for (const note of notes) {
    let best: string | null = null;
    let b1 = -Infinity;
    let b2 = -Infinity;
    for (const t of sorted) {
      const s = assignScore(note.vector, t);
      if (s > b1) {
        b2 = b1;
        b1 = s;
        best = t.id;
      } else if (s > b2) {
        b2 = s;
      }
    }
    if (best && b1 >= strong && b1 - b2 >= margin) {
      added.set(best, [...(added.get(best) ?? []), note.id]);
    } else {
      if (best && b1 >= strong) ambiguous += 1;
      orphans.push(note.id);
    }
  }
  return { added, orphans, ambiguous };
}

/**
 * The orphan pool as topic groups, for the restructure step: each key point (in id order) joins the
 * group whose centroid it is at least `strong` similar to (the best one), else starts a new group.
 * The same threshold as assignment, so "a group" means what "a chapter's material" means. Groups
 * below the minimum key points are left out: too thin to become a chapter, they keep waiting.
 * Deterministic. (The whole-book skeleton clustering is NOT used here: it forces at least four
 * chapters, which would cut one new topic into pieces.)
 */
export function groupOrphans(
  notes: { id: string; vector: Float32Array }[],
  strong = HANDBOOK_ASSIGN_STRONG_SIMILARITY,
  minSize = HANDBOOK_MIN_NOTES_PER_CHAPTER,
): { noteIds: string[]; centroid: Float32Array }[] {
  const groups: { ids: string[]; vecs: Float32Array[]; c: Float32Array }[] = [];
  for (const n of [...notes].sort((a, b) => a.id.localeCompare(b.id))) {
    let best = -1;
    let bestSim = -Infinity;
    groups.forEach((g, i) => {
      const s = dot(n.vector, g.c);
      if (s > bestSim) {
        bestSim = s;
        best = i;
      }
    });
    if (best >= 0 && bestSim >= strong) {
      const g = groups[best];
      g.ids.push(n.id);
      g.vecs.push(n.vector);
      g.c = centroidOf(g.vecs);
    } else {
      groups.push({ ids: [n.id], vecs: [n.vector], c: n.vector });
    }
  }
  return groups
    .filter((g) => g.ids.length >= minSize)
    .map((g) => ({ noteIds: [...g.ids].sort(), centroid: g.c }));
}

// ── §7.3 Revise, don't rewrite ─────────────────────────────────────────────────────────────────

export type ChapterWorkReason =
  /** First version of a chapter. */
  | 'new'
  /** A quality gate held the last attempt: write it again in full. */
  | 'gate'
  /** Key points it was written from were deleted with their document: nothing of them may stay. */
  | 'removed_document'
  /** The brief or the book's voice/style changed: the whole chapter is in question. */
  | 'brief_or_voice'
  /** The change touches more than half its key points: a revision would be a rewrite anyway. */
  | 'large_change'
  /** Every few revisions in a row, a clean full rewrite (compaction). */
  | 'compaction'
  /** Only key points were added or moved away: revise the current text with just those. */
  | 'delta';

export type ChapterWork =
  | { mode: 'skip' }
  | { mode: 'write'; reason: ChapterWorkReason }
  | {
      mode: 'revise';
      reason: 'delta';
      /** Key point ids new to this chapter. */
      added: string[];
      /** Key point ids that left this chapter but still exist (moved to another chapter). */
      removed: string[];
    };

export interface ChapterWorkInput {
  /** The chapter's key point ids now. */
  noteIds: string[];
  brief: string;
  voice: string;
  previous: { noteIds: string[]; inputHash: string } | null;
  /** `revise` versions since its last full `write`. */
  revisionsSinceWrite: number;
  /** Whether a key point id still exists (a removed document's key points do not). */
  exists: (noteId: string) => boolean;
  /** Held by a quality gate last time: rewrite in full. */
  forceRewrite?: boolean;
  compactEvery?: number;
  maxDeltaShare?: number;
}

/** What a chapter needs this run. `skip` is free; it is decided by the input hash alone. */
export function planChapterWork(i: ChapterWorkInput): ChapterWork {
  const hash = inputHash(i.noteIds, i.brief, i.voice);
  const prev = i.previous;
  if (prev && prev.inputHash === hash && !i.forceRewrite) {
    return { mode: 'skip' };
  }
  if (!prev) return { mode: 'write', reason: 'new' };
  if (i.forceRewrite) return { mode: 'write', reason: 'gate' };

  const now = new Set(i.noteIds);
  const before = new Set(prev.noteIds);
  const added = i.noteIds.filter((id) => !before.has(id));
  const removed = prev.noteIds.filter((id) => !now.has(id));
  if (removed.some((id) => !i.exists(id))) {
    return { mode: 'write', reason: 'removed_document' };
  }
  // Same key points as last time but a different hash: the brief, voice or style changed.
  if (inputHash(prev.noteIds, i.brief, i.voice) !== prev.inputHash) {
    return { mode: 'write', reason: 'brief_or_voice' };
  }
  if (!added.length && !removed.length) {
    return { mode: 'write', reason: 'brief_or_voice' };
  }
  const share = i.maxDeltaShare ?? HANDBOOK_REVISE_MAX_DELTA_SHARE;
  if (
    added.length + removed.length >
    share * Math.max(i.noteIds.length, prev.noteIds.length)
  ) {
    return { mode: 'write', reason: 'large_change' };
  }
  if (
    i.revisionsSinceWrite >=
    (i.compactEvery ?? HANDBOOK_COMPACT_EVERY_REVISIONS)
  ) {
    return { mode: 'write', reason: 'compaction' };
  }
  return { mode: 'revise', reason: 'delta', added, removed };
}

// ── Change-grading guards ──────────────────────────────────────────────────────────────────────

/**
 * Share of words that changed between two texts (0 = identical, 1 = nothing in common), from the
 * longest common subsequence of their words. Long texts are compared in a banded way so the cost
 * stays linear-ish; a chapter is ~1,500 words.
 */
export function wordDiffShare(a: string, b: string): number {
  const A = wordsOf(a);
  const B = wordsOf(b);
  const longest = Math.max(A.length, B.length);
  if (!longest) return 0;
  return 1 - lcsLength(A, B) / longest;
}

function lcsLength(A: string[], B: string[]): number {
  // Trim the common head and tail first: revisions mostly change the middle.
  let s = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s += 1;
  let e = 0;
  while (
    e < A.length - s &&
    e < B.length - s &&
    A[A.length - 1 - e] === B[B.length - 1 - e]
  ) {
    e += 1;
  }
  const a = A.slice(s, A.length - e);
  const b = B.slice(s, B.length - e);
  if (!a.length || !b.length) return s + e;
  // Classic DP over two rows. ~1,500 x 1,500 words = 2.25M cells: milliseconds.
  let prev = new Int32Array(b.length + 1);
  let cur = new Int32Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      cur[j] =
        a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    }
    [prev, cur] = [cur, prev];
  }
  return s + e + prev[b.length];
}

export interface GradeText {
  title: string;
  inShort: string;
  bodyMd: string;
  takeaways: string[];
}

const flat = (t: GradeText) =>
  [t.title, t.inShort, t.bodyMd, ...t.takeaways].join('\n');

/**
 * Grades code can give without a model: identical text, or less than the threshold share of words
 * changed, is `small` (silent to readers, no "Updated" mark). `null` means "ask the grader".
 */
export function guardGrade(
  previous: GradeText,
  next: GradeText,
  threshold = HANDBOOK_GRADE_SMALL_DIFF_SHARE,
): { grade: HandbookChangeGrade; whatChanged: null } | null {
  const a = flat(previous);
  const b = flat(next);
  if (a === b || wordDiffShare(a, b) < threshold) {
    return { grade: HandbookChangeGrade.SMALL, whatChanged: null };
  }
  return null;
}

/** A grade a model returned, or null when it is not one of the three. */
export function parseGrade(v: unknown): HandbookChangeGrade | null {
  return v === 'small' || v === 'meaningful' || v === 'major'
    ? (v as HandbookChangeGrade)
    : null;
}

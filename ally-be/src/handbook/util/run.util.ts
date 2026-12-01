import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import {
  HANDBOOK_EST_GRADE_TOKENS,
  HANDBOOK_EST_HIGH_FACTOR,
  HANDBOOK_EST_LOW_FACTOR,
  HANDBOOK_EST_NAME_TOKENS_PER_CHAPTER,
  HANDBOOK_EST_ORDER_TOKENS_PER_SECTION,
  HANDBOOK_EST_RESTRUCTURE_TOKENS,
  HANDBOOK_EST_REVISE_INPUT_TOKENS_BASE,
  HANDBOOK_EST_TOKENS_PER_NOTE,
  HANDBOOK_EST_WRITE_INPUT_TOKENS_BASE,
  HANDBOOK_EST_WRITE_OUTPUT_TOKENS,
  HANDBOOK_WRITER_MAX_NOTES,
} from '../constants/handbook-generation.constants';
import { HandbookRunStatus } from '../enum/handbook.enum';
import { HandbookVersionSummary } from '../entity/handbook-version.entity';
import { textSimilarity } from './chapter.util';

/**
 * The run state machine and the money arithmetic, as pure functions so they are tested without a
 * database (plans/book-ai §7.8, §10.4, CONTRACT "Generation engine rules").
 *
 *   previewed ─run→ running ─┬→ done
 *                            ├→ held        (a quality gate; draft kept)    ─resume→ running
 *                            ├→ paused_cap  (spending limit; work kept)     ─resume→ running
 *                            ├→ failed      (fixed code; work kept)          ─resume→ running
 *                            └→ cancelled
 *   previewed / held / paused_cap / failed ─cancel→ cancelled
 */
const S = HandbookRunStatus;
export const RUN_TRANSITIONS: Record<HandbookRunStatus, HandbookRunStatus[]> = {
  [S.PREVIEWED]: [S.RUNNING, S.CANCELLED],
  [S.RUNNING]: [S.DONE, S.HELD, S.PAUSED_CAP, S.FAILED, S.CANCELLED],
  [S.PAUSED_CAP]: [S.RUNNING, S.CANCELLED],
  [S.FAILED]: [S.RUNNING, S.CANCELLED],
  [S.HELD]: [S.RUNNING, S.CANCELLED],
  [S.DONE]: [],
  [S.CANCELLED]: [],
};

export function canTransition(
  from: HandbookRunStatus,
  to: HandbookRunStatus,
): boolean {
  return RUN_TRANSITIONS[from]?.includes(to) ?? false;
}

export const RESUMABLE: HandbookRunStatus[] = [S.PAUSED_CAP, S.FAILED, S.HELD];
export const TERMINAL: HandbookRunStatus[] = [S.DONE, S.CANCELLED];

/**
 * Whether the next chapter may start. Checked BEFORE each chapter (and each outline call), so a run
 * stops at a boundary, never mid-chapter. Chapters already being written are counted at the
 * average cost so far, so parallel writing cannot sail past the limit.
 */
export function mayStartNext(
  spentUsd: number,
  capUsd: number | null,
  inFlight: number,
  perChapterUsd: number,
): boolean {
  if (capUsd === null) return true;
  return spentUsd + inFlight * perChapterUsd < capUsd;
}

/** Same rounding everywhere money is shown: cents, never negative. */
export const usd = (n: number): number =>
  Math.max(0, Math.round(n * 100) / 100);

export interface EstimateInput {
  /** Chapters that will be written (unchanged ones cost nothing). */
  chaptersToWrite: number;
  /** Average key points per chapter to write. */
  notesPerChapter: number;
  /** First generation also names and orders the outline. */
  outlineChapters: number;
  outlineSections: number;
  /** Rewrites of existing chapters (each graded by the cheap model). */
  rewrites: number;
  /** Revisions (§7.3): read the current chapter instead of all key points; self-graded. */
  revisions?: number;
  /** Restructure calls (§7.4): 0 or 1 per run. */
  restructureCalls?: number;
  writeModel: string;
  cheapModel: string;
}

/** A range, not a promise: reasoning models vary a lot in how much they think. */
export function estimateCost(e: EstimateInput): {
  lowUsd: number;
  highUsd: number;
  chapters: number;
} {
  const perWriteIn =
    HANDBOOK_EST_WRITE_INPUT_TOKENS_BASE +
    Math.min(e.notesPerChapter, HANDBOOK_WRITER_MAX_NOTES) *
      HANDBOOK_EST_TOKENS_PER_NOTE;
  const write = computeCostUsd(
    e.writeModel,
    e.chaptersToWrite * perWriteIn,
    e.chaptersToWrite * HANDBOOK_EST_WRITE_OUTPUT_TOKENS,
  ).costUsd;
  const name = computeCostUsd(
    e.cheapModel,
    e.outlineChapters * HANDBOOK_EST_NAME_TOKENS_PER_CHAPTER.in,
    e.outlineChapters * HANDBOOK_EST_NAME_TOKENS_PER_CHAPTER.out,
  ).costUsd;
  const order = computeCostUsd(
    e.writeModel,
    (e.outlineSections + (e.outlineSections > 1 ? 1 : 0)) *
      HANDBOOK_EST_ORDER_TOKENS_PER_SECTION.in,
    (e.outlineSections + (e.outlineSections > 1 ? 1 : 0)) *
      HANDBOOK_EST_ORDER_TOKENS_PER_SECTION.out,
  ).costUsd;
  const grade = computeCostUsd(
    e.cheapModel,
    e.rewrites * HANDBOOK_EST_GRADE_TOKENS.in,
    e.rewrites * HANDBOOK_EST_GRADE_TOKENS.out,
  ).costUsd;
  const revisions = e.revisions ?? 0;
  const revise = computeCostUsd(
    e.writeModel,
    revisions * HANDBOOK_EST_REVISE_INPUT_TOKENS_BASE,
    revisions * HANDBOOK_EST_WRITE_OUTPUT_TOKENS,
  ).costUsd;
  const calls = e.restructureCalls ?? 0;
  const restructure = computeCostUsd(
    e.writeModel,
    calls * HANDBOOK_EST_RESTRUCTURE_TOKENS.in,
    calls * HANDBOOK_EST_RESTRUCTURE_TOKENS.out,
  ).costUsd;
  const mid = write + name + order + grade + revise + restructure;
  const nothing =
    e.chaptersToWrite === 0 &&
    e.outlineChapters === 0 &&
    revisions === 0 &&
    calls === 0;
  return {
    lowUsd: nothing ? 0 : usd(mid * HANDBOOK_EST_LOW_FACTOR),
    highUsd: nothing ? 0 : Math.max(0.01, usd(mid * HANDBOOK_EST_HIGH_FACTOR)),
    chapters: e.chaptersToWrite + revisions,
  };
}

/** The limit we suggest: the book's default, or a quarter above the high estimate if that is more. */
export function suggestedCap(highUsd: number, defaultCapUsd: number): number {
  return Math.max(defaultCapUsd, Math.ceil(highUsd * 1.25));
}

// ── Version snapshots ───────────────────────────────────────────────────────────────────────────

export interface SnapshotRow {
  nodeId: string;
  parentId: string | null;
  type: string;
  slug: string;
  title: string;
  position: number;
  level: string;
  prerequisiteIds: string[];
  chapterVersionId: string | null;
}

const rowKey = (r: SnapshotRow): string =>
  JSON.stringify([
    r.parentId,
    r.type,
    r.slug,
    r.title,
    r.position,
    r.level,
    [...r.prerequisiteIds].sort(),
    r.chapterVersionId,
  ]);

/** Whether two snapshots would show readers exactly the same book. Equal → no new version. */
export function sameSnapshot(a: SnapshotRow[], b: SnapshotRow[]): boolean {
  if (a.length !== b.length) return false;
  const m = new Map(a.map((r) => [r.nodeId, rowKey(r)]));
  return b.every((r) => m.get(r.nodeId) === rowKey(r));
}

export interface SnapshotChange {
  kind: 'added' | 'updated' | 'merged' | 'removed';
  nodeId: string;
}

/** Chapter-level changes from `prev` (null for the first version) to `next`. */
export function diffSnapshots(
  prev: SnapshotRow[] | null,
  next: SnapshotRow[],
  mergedNodeIds: Set<string> = new Set(),
): SnapshotChange[] {
  const chapters = (rows: SnapshotRow[]) =>
    new Map(rows.filter((r) => r.type === 'chapter').map((r) => [r.nodeId, r]));
  const before = chapters(prev ?? []);
  const after = chapters(next);
  const out: SnapshotChange[] = [];
  for (const [id, r] of after) {
    const old = before.get(id);
    if (!old) out.push({ kind: 'added', nodeId: id });
    else if (old.chapterVersionId !== r.chapterVersionId)
      out.push({ kind: 'updated', nodeId: id });
  }
  for (const id of before.keys()) {
    if (!after.has(id)) {
      out.push({
        kind: mergedNodeIds.has(id) ? 'merged' : 'removed',
        nodeId: id,
      });
    }
  }
  return out;
}

export function summarise(changes: SnapshotChange[]): HandbookVersionSummary {
  const s: HandbookVersionSummary = {
    added: 0,
    updated: 0,
    merged: 0,
    removed: 0,
  };
  for (const c of changes) s[c.kind] += 1;
  return s;
}

/**
 * How a restore is graded (§4): readers who already saw something close to it are not pinged
 * ("small", silent); materially different text is "meaningful". No model: free and repeatable.
 */
export function restoreGrade(
  restoredBody: string,
  currentlyPublishedBody: string | null,
): 'small' | 'meaningful' {
  if (currentlyPublishedBody === null) return 'meaningful';
  return textSimilarity(restoredBody, currentlyPublishedBody) >= 0.6
    ? 'small'
    : 'meaningful';
}

/** One plain reason line for the update preview. `// COPY: needs approval` */
export function changeReason(
  added: number,
  removed: number,
  restyled: boolean,
): string {
  const parts: string[] = [];
  if (added) parts.push(`${added} new key point${added === 1 ? '' : 's'}`);
  if (removed)
    parts.push(`${removed} key point${removed === 1 ? '' : 's'} removed`);
  if (!parts.length && restyled) return 'Rewritten in the new voice';
  if (!parts.length) return 'Brought up to date';
  return parts.join(', ');
}

/**
 * Whether an update would actually do something: change, add, merge or remove a chapter. An update
 * preview with none of these has nothing to publish, so it must not read as "pending" anywhere.
 */
export function updateIsActionable(p: {
  changed: unknown[];
  added: unknown[];
  merged: unknown[];
  removed: unknown[];
}): boolean {
  return (
    p.changed.length > 0 ||
    p.added.length > 0 ||
    p.merged.length > 0 ||
    p.removed.length > 0
  );
}

/**
 * Key points left in the orphan pool after the update's plan: the pool minus the groups the
 * restructure step will really be asked about (those may become new chapters). A group the model
 * has already seen in this very situation is not asked again (same fingerprint), so it is waiting,
 * not proposed: `proposed` is empty then.
 */
export function waitingKeyPoints(
  pool: string[],
  proposed: { noteIds: string[] }[],
): number {
  const taken = new Set(proposed.flatMap((g) => g.noteIds));
  return pool.filter((id) => !taken.has(id)).length;
}

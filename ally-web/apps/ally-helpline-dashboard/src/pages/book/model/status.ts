import { type ChapterProgress, isRead } from "../state/bookLocalState";

import type { TreeNode } from "../types";

/**
 * One mark per Contents row, strict precedence (PLAN §9.5, CONTRACT "Status mark"):
 *
 *   New      never read, first published within the "New" window
 *   Updated  read before, and a meaningful revision has been published since
 *   Read     read at (or after) the latest meaningful revision
 *   none     unread — the quiet default
 *
 * A read chapter is never New; an unread chapter is never Updated.
 */
export type ChapterStatus = "new" | "updated" | "read" | "none";

const DAY_MS = 24 * 60 * 60 * 1000;

export const chapterStatus = (
  node: Pick<TreeNode, "firstPublishedAt" | "meaningfulRevision" | "revision">,
  progress: ChapterProgress | undefined,
  newWindowDays: number,
  now: number = Date.now(),
): ChapterStatus => {
  if (isRead(progress)) {
    const meaningful = node.meaningfulRevision ?? node.revision ?? 0;
    return progress.readRevision < meaningful ? "updated" : "read";
  }
  if (node.firstPublishedAt && newWindowDays > 0) {
    const published = Date.parse(node.firstPublishedAt);
    if (!Number.isNaN(published) && now - published <= newWindowDays * DAY_MS) return "new";
  }
  return "none";
};

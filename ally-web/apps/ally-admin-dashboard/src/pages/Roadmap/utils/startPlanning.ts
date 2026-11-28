import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

/** An idea row or detail: rows carry no holder or timeline, so they read as not started. */
type StartItem = {
  shownStage: string;
  planHolder?: unknown;
  timeline?: { kind: string }[];
};

/**
 * US-13: planning already started on an idea still waiting for review (an author started it
 * before only accepted ideas could be planned). The Owner's Start planning then accepts it, so the
 * button says Accept.
 */
export const planningStartedWhileWaiting = (item: StartItem): boolean =>
  item.shownStage === "submitted" &&
  (!!item.planHolder || !!item.timeline?.some(e => e.kind === "planning_started"));

/**
 * What a Start planning call did, from the idea it returns: never report success when nothing
 * changed. An idea still waiting for review afterwards was not taken on.
 */
export const startPlanningToast = (
  before: StartItem | undefined,
  after: Pick<RoadmapItemDetail, "shownStage"> | undefined,
): { ok: boolean; message: string } => {
  const copy = en.roadmapV2.session;
  if (after?.shownStage === "submitted") return { ok: false, message: copy.planningUnchanged };
  if (before && planningStartedWhileWaiting(before))
    return { ok: true, message: copy.planningAccepted };
  return { ok: true, message: copy.planningStarted };
};

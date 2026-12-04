import React from "react";

import type { RoadmapItemDetail } from "@types";

import { IdeaTitle } from "./IdeaControls";
import { Tracker, type TrackerEdit } from "./Tracker";
import { displayCode } from "../../../constants/ideaCode";
import { useRoadmapRole } from "../roadmapRoleContext";
import { ideaStageOf } from "../utils/copy";

/**
 * The banner's colour says where the idea is at a glance, in the same hues as the stage's Carbon
 * Tag (`STAGE_TAG`), keyed by the one stage (US-01): purple before building (Drafted, Planning,
 * Planned), blue Building, green Released, red Not pursuing, grey Rough idea. A 4px top edge
 * in the strong step, a tint behind. Written out in full so Tailwind keeps them; the tints and edges
 * re-theme in dark mode.
 */
const BEFORE_BUILDING_TONE = "border-t-4 border-t-purple-600 border-b-purple-200 bg-purple-50";
export const BANNER_TONE: Record<string, string> = {
  drafted: BEFORE_BUILDING_TONE,
  planning: BEFORE_BUILDING_TONE,
  planned: BEFORE_BUILDING_TONE,
  building: "border-t-4 border-t-primary-500 border-b-primary-200 bg-primary-50",
  released: "border-t-4 border-t-success-500 border-b-success-200 bg-success-50",
  not_pursuing: "border-t-4 border-t-red-600 border-b-red-200 bg-red-50",
  rough_idea: "border-t-4 border-t-neutral-400 border-b-neutral-200 bg-neutral-50",
  archived: "border-t-4 border-t-neutral-500 border-b-neutral-200 bg-neutral-100",
};

/** The stage's Carbon Tag colour, matching its banner — used by the queue rows. */
export const STAGE_TAG: Record<string, "purple" | "blue" | "green" | "red" | "gray"> = {
  drafted: "purple",
  planning: "purple",
  planned: "purple",
  building: "blue",
  released: "green",
  not_pursuing: "red",
  rough_idea: "gray",
  archived: "gray",
};

/**
 * The card's grounding strip: always on screen, whatever stage the idea is at and whichever tab,
 * panel or scroll position you are in. It carries what says *what this card is*: its code and its
 * title. The stage is the banner's colour and the Drafted → Planning → Planned → Building → Released tracker in the rows
 * below (also inside this sticky strip); a stage chip beside the code repeated that tracker one
 * line up, so it was dropped on 2026-11-19.
 *
 * The title is always shown in full, wrapped over as many lines as it needs, on every layout —
 * web and phone alike (and, for someone who may edit it, it is edited in place). It used to sit on
 * one truncated line behind a show/hide chevron; that was dropped on 2026-11-19 because a cut-off
 * title hid what the card was about, which is the one thing this strip is for.
 *
 * Pinned with `position: sticky`, so it also holds when a parent scrolls it (the phone page);
 * where the header already sits above the scrolling region (reading pane, desktop page) it is
 * simply where it was.
 */
export const OpportunityHeader: React.FC<{
  item: RoadmapItemDetail;
  as: "h1" | "h2";
  headingRef?: React.Ref<HTMLHeadingElement>;
  /** Right-hand controls: votes, star, copy link, open full page, close. */
  actions?: React.ReactNode;
  /** The editable facts: goal, lead, planned month. */
  controls?: React.ReactNode;
  /** Rows under the grounding strip: tracker and status, people, the primary action. */
  children?: React.ReactNode;
}> = ({ item, as, headingRef, actions, controls, children }) => (
  <header
    className={`sticky top-0 z-[3] flex flex-col gap-2 border-b px-4 py-3 ${
      BANNER_TONE[ideaStageOf(item)] ?? BANNER_TONE.rough_idea
    }`}
  >
    <div className="flex items-start gap-2">
      <span className="shrink-0 pt-1 text-xs tabular-nums text-typography-secondary">
        {displayCode(item.code)}
      </span>
      <div className="min-w-0 flex-1">
        <IdeaTitle
          item={item}
          as={as}
          headingRef={headingRef}
          className="m-0 break-words text-lg font-semibold text-typography-primary"
        />
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
    {controls}
    {children}
  </header>
);

/**
 * What the strip needs to set this card's stage by hand, or undefined when the caller may not: the
 * Idea, Builder and Owner roles may, as in the Queue. The laptop strip and the phone strip both
 * read it, so the two cannot disagree about who may.
 */
export const useTrackerEdit = (item: RoadmapItemDetail): TrackerEdit | undefined => {
  const { role } = useRoadmapRole();
  if (role !== "idea" && role !== "builder" && role !== "owner") return undefined;
  return {
    code: item.code,
    // An older server sends no worked-out stage; without a hand-set one, the shown stage is it.
    autoStage: item.autoIdeaStage ?? (item.stageOverride ? undefined : ideaStageOf(item)),
  };
};

/**
 * The stage strip that sits under the banner on laptop and tablet (the phone header draws its own,
 * thinner one). For the people who may set a stage by hand, each stage but the current one is a
 * button, so the strip is the stage control as well as the stage's name.
 */
export const HeaderTracker: React.FC<{
  item: RoadmapItemDetail;
}> = ({ item }) => {
  const edit = useTrackerEdit(item);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <Tracker stage={ideaStageOf(item)} edit={edit} />
    </div>
  );
};

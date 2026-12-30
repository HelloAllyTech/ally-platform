import { en } from "@constants";
import type { RoadmapIdeaStage } from "@types";

import { STAGE_BUCKETS, StageBucket, bucketOf } from "../../Opportunity/components/StageMenu";
import { ideaStageOf } from "../../Opportunity/utils/copy";

/**
 * The stages a card's header shows: the same ones the hand-set stage menu offers (To build,
 * Building, Released, Not pursuing, Archived) with Draft in front, where every card starts
 * (2026-12-03). It replaced the Drafted · Planning · Planned · Building · Released stepper, which
 * said the same thing in different words from the menu and the tabs.
 */
export type StripStage = "draft" | StageBucket;

export const STRIP_STAGES: StripStage[] = ["draft", ...STAGE_BUCKETS];

/** The road a card normally takes; Not pursuing and Archived are where it can end instead. */
export const STRIP_ROAD: StripStage[] = ["draft", "todo", "building", "released"];

export interface StripStep {
  stage: StripStage;
  label: string;
  state: "done" | "current" | "todo";
  /** Not pursuing and Archived: an ending, not a step further along the road. */
  exit: boolean;
}

/** The tab's own word for a stage; Draft is the first stage of the strip only. */
export const stripLabel = (stage: StripStage): string =>
  stage === "draft"
    ? en.roadmapV2.stageStrip.draft
    : ((en.roadmapV2.views as Record<string, string>)[stage] ?? stage);

/** Which stage of the strip an idea's stage sits under. A rough idea is a draft. */
export const stripStageOf = (stage: RoadmapIdeaStage): StripStage =>
  stage === "rough_idea" ? "draft" : (bucketOf(stage) ?? "draft");

/** The strip for a card at `stage`: the road behind it is done, the stages ahead are still to come. */
export const stageStrip = (stage: RoadmapIdeaStage): StripStep[] => {
  const current = stripStageOf(stage);
  const at = STRIP_ROAD.indexOf(current);
  return STRIP_STAGES.map(step => {
    const index = STRIP_ROAD.indexOf(step);
    return {
      stage: step,
      label: stripLabel(step),
      exit: index === -1,
      state:
        step === current ? "current" : at !== -1 && index !== -1 && index < at ? "done" : "todo",
    };
  });
};

/** The stage's word in the strip's vocabulary ("To build", "Building"), for a card or row. */
export const stageWordOf = (item: Parameters<typeof ideaStageOf>[0]): string =>
  stripLabel(stripStageOf(ideaStageOf(item)));

/**
 * Rank is shown only while an idea is To build: it is the place in the queue of ideas waiting to be
 * built, and means nothing once building has started (2026-12-03). The score shows at every stage.
 */
export const showsRank = (item: Parameters<typeof ideaStageOf>[0]): boolean =>
  stripStageOf(ideaStageOf(item)) === "todo";

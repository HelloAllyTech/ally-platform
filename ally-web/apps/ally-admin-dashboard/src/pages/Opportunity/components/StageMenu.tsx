import React from "react";

import { toast } from "sonner";

import { en } from "@constants";
import type { RoadmapIdeaStage, RoadmapItemRow } from "@types";

import { useSetRoadmapItemStageMutation } from "../../../api/roadmapV2Flow";
import { RoadmapDropdown } from "../../ProductHub/components/RoadmapDropdown";
import { ideaStageOf } from "../utils/copy";
import { BEFORE_BUILDING } from "../utils/queueState";

/**
 * The menu's choices are the Queue's stage tabs, by the tab's own id and word: To build (`todo`),
 * Building, Released, Not pursuing (`declined`) and Archived — the card's archive option (picking
 * any other stage brings it back). Each says which stage a hand-set pick stores.
 */
export type StageBucket = "todo" | "building" | "released" | "declined" | "archived";
export const STAGE_BUCKETS: StageBucket[] = [
  "todo",
  "building",
  "released",
  "declined",
  "archived",
];

/** The stage stored when someone picks a tab by hand. To build stores Planned: ready, not started. */
const STAGE_FOR_BUCKET: Record<StageBucket, RoadmapIdeaStage> = {
  todo: "planned",
  building: "building",
  released: "released",
  declined: "not_pursuing",
  archived: "archived",
};

/** Which tab a stage sits under; null for Rough idea, which is never on the board. */
export const bucketOf = (stage: RoadmapIdeaStage): StageBucket | null => {
  if ((BEFORE_BUILDING as readonly string[]).includes(stage)) return "todo";
  if (stage === "building") return "building";
  if (stage === "released") return "released";
  if (stage === "not_pursuing") return "declined";
  if (stage === "archived") return "archived";
  return null;
};

/**
 * What a pick sends: null (back to the worked-out stage) when the idea would be in that tab anyway,
 * else the tab's stage. So there is no separate "Auto" choice: picking the tab the facts put the
 * idea in undoes a hand-set stage.
 */
export const stageForPick = (
  bucket: StageBucket,
  autoStage: RoadmapIdeaStage | undefined,
): RoadmapIdeaStage | null =>
  autoStage && bucketOf(autoStage) === bucket ? null : STAGE_FOR_BUCKET[bucket];

const errorMessage = (error: unknown): string | undefined => {
  const data = (error as { data?: { message?: unknown } } | undefined)?.data;
  return typeof data?.message === "string" ? data.message : undefined;
};

/**
 * The stage menu on a Queue card: the same four choices as the Queue's stage tabs. Anyone who can
 * work on the Roadmap (Idea role and up) can move a card to another tab by hand. It changes what the
 * card shows and which tab it sits under; it never releases, declines or starts anything, so the
 * idea's own actions are unchanged.
 */
export const StageMenu: React.FC<{ row: RoadmapItemRow }> = ({ row }) => {
  const copy = en.roadmapV2;
  const [save, { isLoading }] = useSetRoadmapItemStageMutation();
  const current = bucketOf(ideaStageOf(row));
  // An older server sends no worked-out stage; without a hand-set one, the shown stage is it.
  const autoStage = row.autoIdeaStage ?? (row.stageOverride ? undefined : ideaStageOf(row));

  return (
    <RoadmapDropdown
      id={`stage-${row.code}`}
      labelText={copy.stageMenu.label(row.title)}
      hideLabel
      size="sm"
      disabled={isLoading}
      autoAlign
      className="w-44"
      options={STAGE_BUCKETS.map(bucket => ({
        value: bucket,
        label: copy.views[bucket] ?? bucket,
      }))}
      value={current ?? ""}
      onChange={async next => {
        const bucket = next as StageBucket;
        if (bucket === current) return;
        try {
          await save({ code: row.code, stage: stageForPick(bucket, autoStage) }).unwrap();
          toast.success(copy.stageMenu.saved(copy.views[bucket] ?? bucket));
        } catch (error) {
          toast.error(errorMessage(error) ?? copy.stageMenu.failed);
        }
      }}
    />
  );
};

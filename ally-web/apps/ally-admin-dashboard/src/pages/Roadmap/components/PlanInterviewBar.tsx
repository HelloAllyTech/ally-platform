import React from "react";

import { toast } from "sonner";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import { useTakeOverRoadmapPlanningMutation } from "../../../api/roadmapPlanning";
import {
  useAskRoadmapOwnerToPlanMutation,
  useReleaseRoadmapPlanningMutation,
  useTakeRoadmapPlanningMutation,
} from "../../../api/roadmapV2Flow";
import { haptic } from "../../../motion";
import { errorMessage } from "../drafts/draftUtils";

const PLANNING_OVER_STAGES: readonly string[] = ["planned", "building", "released", "not_pursuing"];
const PLANNING_OVER_SHOWN: readonly string[] = ["closed", "building", "shipped", "declined"];

/** Planning is over once the plan is closed, whatever the idea went on to become. */
export const planningOver = (item: RoadmapItemDetail): boolean =>
  (!!item.ideaStage && PLANNING_OVER_STAGES.includes(item.ideaStage)) ||
  PLANNING_OVER_SHOWN.includes(item.shownStage);

/**
 * Who runs the plan interview. It has one holder at a time, so what shows here depends on who
 * holds it: the author's nudge after submitting (expand it, or ask an Owner), Continue for a
 * started interview nobody holds, Hand over for whoever holds it, and a line naming the holder
 * for everyone else. Everything is gated by `can`; a control you can't use is absent.
 */
export const PlanInterviewBar: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const copy = en.roadmapV2.session.planInterview;
  const can = item.can ?? {};
  const [take, takeState] = useTakeRoadmapPlanningMutation();
  const [release, releaseState] = useReleaseRoadmapPlanningMutation();
  const [ask, askState] = useAskRoadmapOwnerToPlanMutation();
  const [takeOver, takeOverState] = useTakeOverRoadmapPlanningMutation();
  const size = fullWidth ? "lg" : "md";
  const width = fullWidth ? "w-full max-w-none" : "";

  const run = async (fn: () => Promise<unknown>, ok: string, failed: string) => {
    try {
      await fn();
      haptic(10);
      toast.success(ok);
    } catch (error) {
      toast.error(errorMessage(error) ?? failed);
    }
  };

  const help = (label: string) => (
    <Tooltip label={label} align="bottom">
      <DsButton variant="ghost" size="sm" iconOnly icon={<TooltipIcon />} aria-label={label} />
    </Tooltip>
  );

  // Once the plan is closed (Planned, Building, Released, Not pursuing) the interview is over, and a
  // line saying someone "is running" it would be false: nothing here applies any more.
  if (planningOver(item)) return null;

  // Held by someone else, and nothing here is yours to do with it.
  const heldByOther =
    !!item.planHolder && !can.workPlan && !can.releasePlanning && !can.takePlanning;
  const authorHolds = item.planHolder?.as === "author";

  if (can.askOwnerToPlan) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border-default p-3">
        <p className="text-sm font-medium text-typography-primary">{copy.offerTitle}</p>
        <p className="text-sm text-typography-secondary">{copy.offerBody}</p>
        <span className="inline-flex items-center gap-1">
          <Button
            kind="secondary"
            size={size}
            className={width}
            disabled={askState.isLoading}
            onClick={() =>
              run(() => ask(item.code).unwrap(), copy.askOwnerDone, copy.askOwnerFailed)
            }
          >
            {copy.askOwner}
          </Button>
          {!fullWidth && help(copy.askOwnerHelp)}
        </span>
      </div>
    );
  }

  if (can.takePlanning) {
    return (
      <span className="inline-flex items-center gap-1">
        <Button
          kind="primary"
          size={size}
          className={width}
          disabled={takeState.isLoading}
          onClick={() => run(() => take(item.code).unwrap(), copy.taken, copy.takeFailed)}
        >
          {copy.take}
        </Button>
        {!fullWidth && help(copy.takeHelp)}
      </span>
    );
  }

  if (can.releasePlanning) {
    // An author hands it to the Owners; an Owner just frees it.
    const byAuthor = !can.closePlan && !can.review && !can.decline;
    return (
      <span className="inline-flex items-center gap-1">
        <Button
          kind="secondary"
          size={size}
          className={width}
          disabled={releaseState.isLoading}
          onClick={() => run(() => release(item.code).unwrap(), copy.released, copy.releaseFailed)}
        >
          {byAuthor ? copy.releaseAuthor : copy.release}
        </Button>
        {!fullWidth && help(byAuthor ? copy.releaseAuthorHelp : copy.releaseHelp)}
      </span>
    );
  }

  // US-27: an Owner takes over a plan someone else holds (a holder who went quiet).
  if (can.takeOverPlanning && item.planHolder) {
    const over = en.roadmapV2.planPanel;
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <span className="text-sm text-typography-secondary">
          {copy.heldBy(item.planHolder.name)}
        </span>
        <Button
          kind="tertiary"
          size={size}
          disabled={takeOverState.isLoading}
          onClick={() =>
            run(() => takeOver(item.code).unwrap(), over.takenOver, over.takeOverFailed)
          }
        >
          {over.takeOver}
        </Button>
        {!fullWidth && help(over.takeOverHelp)}
      </span>
    );
  }

  if (heldByOther && item.planHolder && (authorHolds || item.planHolder.as === "owner")) {
    return <p className="text-sm text-typography-secondary">{copy.heldBy(item.planHolder.name)}</p>;
  }
  return null;
};

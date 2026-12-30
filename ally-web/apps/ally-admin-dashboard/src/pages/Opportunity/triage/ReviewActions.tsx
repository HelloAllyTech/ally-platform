import React, { useEffect, useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { ROUTES, en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import { ClosePlanDialog } from "./ClosePlanDialog";
import { LeadPicker } from "./LeadPicker";
import { useReviewActions } from "./useReviewActions";
import {
  useMarkRoadmapReleasedMutation,
  useSetRoadmapPlanClosedMutation,
  useStartRoadmapPlanningMutation,
} from "../../../api/roadmapV2Flow";
import { haptic } from "../../../motion/index";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import { errorMessage } from "../utils/apiErrors";
import { primaryActionFor } from "../utils/primaryAction";
import { planningStartedWhileWaiting, startPlanningToast } from "../utils/startPlanning";

/**
 * The idea page's primary action for the Owner's steps and the builder's last one (lifecycle
 * 2026-11-18): Start planning (accepts an idea still waiting), Close plan, Pick a builder once the
 * plan is closed (with Reopen plan beside it), and Mark released for the builder or an Owner.
 * Also two that only show on a declined idea: Reopen for an Owner (§4.6), and New idea pre-filled
 * with the author's own text, for the author alone (§4.7).
 *
 * Returns null for any other step, so the page's own PrimaryAction handles it.
 */
export const IdeaFlowAction: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const action = primaryActionFor(item);
  if (action === "continuePlanning") {
    // US-28: Plan is ready stays reachable beside it for an Owner (with a reason, while open).
    return (
      <OwnerStep item={item} fullWidth={fullWidth}>
        {item.can?.closePlan && <PlanClosedButton item={item} closed secondary />}
        <ContinuePlanningButton item={item} fullWidth={fullWidth} />
      </OwnerStep>
    );
  }
  if (action === "startPlanning" || action === "closePlan" || action === "pickLead") {
    return (
      <OwnerStep item={item} fullWidth={fullWidth}>
        {action === "startPlanning" && <StartPlanningButton item={item} fullWidth={fullWidth} />}
        {action === "closePlan" && <PlanClosedButton item={item} closed fullWidth={fullWidth} />}
        {action === "pickLead" && <PickBuilderButton item={item} fullWidth={fullWidth} />}
      </OwnerStep>
    );
  }
  if (action === "markReleased") return <MarkReleasedButton item={item} fullWidth={fullWidth} />;
  if (item.shownStage === "declined") {
    if (item.can?.reopen) return <ReopenButton item={item} fullWidth={fullWidth} />;
    if (isDeclinedAuthor(item)) return <NewIdeaFromDeclined item={item} fullWidth={fullWidth} />;
  }
  return null;
};

/**
 * The author of a declined idea, without asking who's signed in: only the author and Owners ever
 * receive `declineReason` (P2 contract), and an Owner has `can.reopen` (US-15) — so an Owner who
 * wrote it sees Reopen, not New idea.
 */
const isDeclinedAuthor = (item: RoadmapItemDetail): boolean =>
  item.shownStage === "declined" && !item.can?.reopen && !!item.declineReason;

/** True when {@link IdeaFlowAction} renders something for this item. */
export const hasIdeaFlowAction = (item: RoadmapItemDetail): boolean => {
  const action = primaryActionFor(item);
  if (
    action === "pickLead" ||
    action === "startPlanning" ||
    action === "continuePlanning" ||
    action === "closePlan" ||
    action === "markReleased"
  ) {
    return true;
  }
  return item.shownStage === "declined" && (!!item.can?.reopen || isDeclinedAuthor(item));
};

/** An Owner's step: the next move, with its secondary beside it. Decline is not here (2026-12-03). */
const OwnerStep: React.FC<{
  item: RoadmapItemDetail;
  fullWidth?: boolean;
  children: React.ReactNode;
}> = ({ fullWidth, children }) => (
  <div className={`flex items-center gap-2 ${fullWidth ? "w-full" : ""}`}>{children}</div>
);

/** Pick a builder: only once the plan is closed. Reopen plan sits beside it until one is picked. */
const PickBuilderButton: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const breakpoint = useRoadmapBreakpoint();
  const sheet = breakpoint === "phone" || breakpoint === "tablet";
  const actions = useReviewActions();
  const [open, setOpen] = useState(false);
  return (
    <>
      {item.can?.reopenPlan && <PlanClosedButton item={item} closed={false} />}
      <DsButton variant="primary" fullWidth={fullWidth} onClick={() => setOpen(true)}>
        {en.roadmapV2.review.pickLead}
      </DsButton>
      <LeadPicker
        open={open}
        code={item.code}
        onClose={() => setOpen(false)}
        onPick={lead => actions.pickLead(item.code, lead)}
        sheet={sheet}
      />
    </>
  );
};

/**
 * US-28: the primary step while the plan isn't ready. Takes the planner to the plan agent's box
 * (the composer in the conversation).
 */
export const ContinuePlanningButton: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => (
  <DsButton
    variant="primary"
    fullWidth={fullWidth}
    onClick={() => {
      const box = document.getElementById(`plan-composer-${item.code}`);
      box?.scrollIntoView({ block: "center", behavior: "smooth" });
      box?.focus();
    }}
  >
    {en.roadmapV2.actions.continuePlanning}
  </DsButton>
);

/**
 * Plan is ready (the wire route is still close-plan) or, with `closed` false, Reopen plan: an
 * Owner's call while nobody builds it. `secondary` shows it beside Continue planning (US-28).
 */
export const PlanClosedButton: React.FC<{
  item: RoadmapItemDetail;
  closed: boolean;
  fullWidth?: boolean;
  secondary?: boolean;
}> = ({ item, closed, fullWidth, secondary }) => {
  const copy = en.roadmapV2.session;
  const [setClosed, { isLoading }] = useSetRoadmapPlanClosedMutation();
  const breakpoint = useRoadmapBreakpoint();
  // Close plan opens the dialog of what is still open (audit rec 2); Reopen stays one click.
  const [dialogOpen, setDialogOpen] = useState(false);
  return (
    <span className={`inline-flex items-center gap-1 ${fullWidth ? "flex-1" : ""}`}>
      {closed && (
        <ClosePlanDialog
          item={item}
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          sheet={breakpoint === "phone" || breakpoint === "tablet"}
        />
      )}
      <DsButton
        variant={closed && !secondary ? "primary" : "secondary"}
        fullWidth={fullWidth}
        disabled={isLoading}
        onClick={async () => {
          if (closed) {
            setDialogOpen(true);
            return;
          }
          try {
            await setClosed({ code: item.code, closed }).unwrap();
            haptic(10);
            toast.success(closed ? copy.planClosedToast : copy.planReopened);
          } catch (error) {
            toast.error(errorMessage(error) ?? copy.planFailed);
          }
        }}
      >
        {closed ? copy.closePlan : copy.reopenPlan}
      </DsButton>
      {closed && !fullWidth && (
        <TooltipProvider>
          <Tooltip label={copy.closePlanHelp}>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              icon={<TooltipIcon />}
              aria-label={copy.closePlanHelp}
            />
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
};

/**
 * Mark released: the builder's (or an Owner's) click, and the only way an idea reaches Released.
 * One-way, so the first click asks and the second confirms.
 */
export const MarkReleasedButton: React.FC<{
  item: RoadmapItemDetail;
  fullWidth?: boolean;
  /** Beside another primary step (Build, Merge, Release): a secondary button (US-32). */
  secondary?: boolean;
}> = ({ item, fullWidth, secondary }) => {
  const copy = en.roadmapV2.session;
  const [mark, { isLoading }] = useMarkRoadmapReleasedMutation();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return undefined;
    const timer = window.setTimeout(() => setConfirming(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  return (
    <span className={`inline-flex items-center gap-1 ${fullWidth ? "w-full" : ""}`}>
      <DsButton
        variant={confirming ? "danger" : secondary ? "secondary" : "primary"}
        fullWidth={fullWidth}
        disabled={isLoading}
        onClick={async () => {
          if (!confirming) {
            setConfirming(true);
            return;
          }
          setConfirming(false);
          try {
            await mark(item.code).unwrap();
            haptic([10, 40, 10]);
            toast.success(copy.released);
          } catch (error) {
            toast.error(errorMessage(error) ?? copy.markReleasedFailed);
          }
        }}
      >
        {confirming ? copy.markReleasedConfirm(item.code) : copy.markReleased}
      </DsButton>
      {!fullWidth && (
        <TooltipProvider>
          <Tooltip label={copy.markReleasedHelp}>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              icon={<TooltipIcon />}
              aria-label={copy.markReleasedHelp}
            />
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
};

/** Start planning: an Owner expands the idea into a plan, in its one session. */
export const StartPlanningButton: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const copy = en.roadmapV2.session;
  const [start, { isLoading }] = useStartRoadmapPlanningMutation();
  // US-13: planning already started while it waited for review; starting it now accepts it.
  const accepting = planningStartedWhileWaiting(item);
  const help = accepting ? copy.acceptPlanningHelp : copy.startPlanningHelp;
  return (
    <span className={`inline-flex items-center gap-1 ${fullWidth ? "w-full" : ""}`}>
      <DsButton
        variant="primary"
        fullWidth={fullWidth}
        disabled={isLoading}
        onClick={async () => {
          try {
            const outcome = startPlanningToast(item, await start(item.code).unwrap());
            if (!outcome.ok) {
              toast.error(outcome.message);
              return;
            }
            haptic(10);
            toast.success(outcome.message);
          } catch (error) {
            toast.error(errorMessage(error) ?? copy.startPlanningFailed);
          }
        }}
      >
        {accepting ? copy.acceptPlanning : copy.startPlanning}
      </DsButton>
      {!fullWidth && (
        <TooltipProvider>
          <Tooltip label={help}>
            <DsButton variant="ghost" size="sm" iconOnly icon={<TooltipIcon />} aria-label={help} />
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
};

const ReopenButton: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const actions = useReviewActions();
  return (
    <DsButton
      variant="secondary"
      fullWidth={fullWidth}
      onClick={() => void actions.reopen(item.code)}
    >
      {en.roadmapV2.review.reopen}
    </DsButton>
  );
};

/** §4.7: the author of a declined idea gets New idea pre-filled with their text (never in the URL). */
const NewIdeaFromDeclined: React.FC<{ item: RoadmapItemDetail; fullWidth?: boolean }> = ({
  item,
  fullWidth,
}) => {
  const navigate = useNavigate();
  const text = [item.title, item.summary?.problem].filter(Boolean).join("\n");
  return (
    <DsButton
      variant="primary"
      fullWidth={fullWidth}
      onClick={() => navigate(ROUTES.ROADMAP_NEW_IDEA, { state: { text } })}
    >
      {en.roadmapV2.newIdea.button}
    </DsButton>
  );
};

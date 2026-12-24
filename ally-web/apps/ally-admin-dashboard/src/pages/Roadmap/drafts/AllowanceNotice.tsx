import React, { useState } from "react";

import { toast } from "sonner";

import { Input } from "@ally-ui-mono/design-system";
import { Button } from "@components/design-system-v2/adapters/Button";
import { en } from "@constants";

import { errorMessage } from "./draftUtils";
import { useRaiseRoadmapDraftIdeaCapMutation } from "../../../api/roadmapV2Flow";
import { RoadmapDialog } from "../components/RoadmapDialog";

import type { RoadmapDraftDetail } from "../../../types/roadmapV2Flow";

interface AllowanceNoticeProps {
  draft: RoadmapDraftDetail;
  touch: boolean;
}

/**
 * The idea agent's assistant allowance is used up and its closing turn has graded what there was
 * (US-06). Says so plainly and gives the way on: the checklist shows where the draft stands, and
 * an Owner can raise this draft's allowance right here. Nothing here asks the author to fill the
 * checks in themselves: that was removed.
 */
export const AllowanceNotice: React.FC<AllowanceNoticeProps> = ({ draft, touch }) => {
  const copy = en.roadmapV2.draft.allowance;
  const [raise, { isLoading }] = useRaiseRoadmapDraftIdeaCapMutation();
  const [open, setOpen] = useState(false);
  const max = draft.spend.canRaiseTo ?? null;
  const current = draft.spend.ideaCapUsd;
  const [figure, setFigure] = useState("");

  if (!draft.spend.closed) return null;

  const value = Number(figure);
  const valid = Number.isFinite(value) && value > current && (max === null || value <= max);

  const submit = async () => {
    if (!valid) return;
    try {
      await raise({ code: draft.code, ideaCeilingUsd: value }).unwrap();
      toast.success(copy.raised);
      setOpen(false);
    } catch (error) {
      toast.error(errorMessage(error) ?? copy.raiseFailed);
    }
  };

  return (
    <section
      role="status"
      aria-label={copy.title}
      className="flex flex-col gap-1 rounded border border-border-light bg-neutral-50 p-3"
    >
      <h2 className="m-0 text-sm font-semibold text-typography-primary">{copy.title}</h2>
      <p className="m-0 text-sm text-typography-secondary">
        {copy.body}
        {max !== null && ` ${copy.ownerBody}`}
      </p>
      {max !== null && (
        <>
          <div>
            <Button
              kind="tertiary"
              size="sm"
              onClick={() => {
                setFigure((current + 2).toFixed(2));
                setOpen(true);
              }}
            >
              {copy.raise}
            </Button>
          </div>
          <RoadmapDialog
            open={open}
            onClose={() => setOpen(false)}
            title={copy.raiseTitle}
            primaryText={copy.raiseConfirm}
            onPrimary={() => void submit()}
            primaryDisabled={!valid || isLoading}
            secondaryText={en.roadmapV2.draft.submitCancel}
            sheet={touch}
            closeLabel={en.roadmapV2.draft.submitCancel}
          >
            <label
              htmlFor="draft-allowance"
              className="mb-1 block text-sm font-medium text-typography-primary"
            >
              {copy.raiseLabel}
            </label>
            <div className="mb-1">
              <Input
                id="draft-allowance"
                type="number"
                inputMode="decimal"
                min={current}
                max={max}
                step="0.5"
                value={figure}
                onChange={event => setFigure(event.target.value)}
                aria-describedby="draft-allowance-help"
                aria-invalid={!valid || undefined}
              />
            </div>
            <p id="draft-allowance-help" className="m-0 text-xs text-typography-secondary">
              {valid
                ? copy.raiseHelp(draft.spend.spentUsd, current, max)
                : copy.raiseInvalid(current, max)}
            </p>
          </RoadmapDialog>
        </>
      )}
    </section>
  );
};

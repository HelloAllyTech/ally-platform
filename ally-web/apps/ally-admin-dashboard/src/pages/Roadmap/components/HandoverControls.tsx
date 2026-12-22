import React, { useState } from "react";

import { toast } from "sonner";

import { Button } from "@components/design-system-v2/adapters/Button";
import { TextArea, TextInput } from "@components/design-system-v2/adapters/Controls";
import { InlineNotification } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import {
  useLinkRoadmapPrsMutation,
  useRecordRoadmapOutcomeMutation,
  useSetRoadmapLeadMutation,
  useUnlinkRoadmapPrMutation,
} from "../../../api/roadmapV2Flow";
import { errorMessage } from "../drafts/draftUtils";
import { shortDate } from "../utils/copy";

/**
 * The PRs closed without merging, while nothing open or merged replaces them (US-35): the idea
 * would otherwise drop back with no word.
 */
export const closedOnlyPrs = (item: Pick<RoadmapItemDetail, "prs">): number[] => {
  const prs = Array.isArray(item.prs) ? item.prs : [];
  if (prs.some(pr => pr.state !== "closed")) return [];
  return prs.filter(pr => pr.state === "closed").map(pr => pr.number);
};

/** US-35: a linked pull request was closed without merging. */
export const ClosedPrNotice: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapHandover;
  const closed = closedOnlyPrs(item);
  if (!closed.length) return null;
  return (
    <InlineNotification
      kind="warning"
      lowContrast
      hideCloseButton
      title={copy.prClosedTitle}
      subtitle={copy.prClosed(closed.map(n => `#${n}`).join(", "))}
    />
  );
};

/**
 * Link a PR (US-35): the builder or an Owner attaches a pull request whose title doesn't carry
 * the code. Linking never releases the idea.
 */
export const LinkPrControl: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapHandover;
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  // Tolerates a stubbed hook that returns only the trigger (test doubles).
  const [link, linkState] = useLinkRoadmapPrsMutation();
  const isLoading = !!linkState?.isLoading;
  if (!item.can?.linkPr) return null;
  if (!open) {
    return (
      <div>
        <Button kind="tertiary" size="sm" onClick={() => setOpen(true)}>
          {copy.linkPr}
        </Button>
      </div>
    );
  }
  const submit = async () => {
    const pr = value.trim();
    if (!pr) return;
    try {
      await link({ code: item.code, prs: [pr] }).unwrap();
      toast.success(copy.prLinked);
      setValue("");
      setOpen(false);
    } catch (error) {
      // 503 here is the server saying GitHub isn't configured: its sentence, not a generic one.
      toast.error(errorMessage(error, [503]) ?? copy.linkPrFailed);
    }
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={event => {
        event.preventDefault();
        void submit();
      }}
    >
      <TextInput
        id={`roadmap-link-pr-${item.code}`}
        labelText={copy.linkPrLabel}
        helperText={copy.linkPrHelp}
        placeholder={copy.linkPrPlaceholder}
        value={value}
        onChange={(event: React.ChangeEvent<HTMLInputElement>) => setValue(event.target.value)}
        autoComplete="off"
        spellCheck={false}
      />
      <div className="flex gap-2">
        <Button kind="primary" size="sm" type="submit" disabled={isLoading || !value.trim()}>
          {copy.linkPrSave}
        </Button>
        <Button kind="ghost" size="sm" onClick={() => setOpen(false)}>
          {copy.linkPrCancel}
        </Button>
      </div>
    </form>
  );
};

/** US-35: unlink a pull request that isn't this idea's work; its code no longer links it. */
export const UnlinkPrButton: React.FC<{
  item: RoadmapItemDetail;
  pr: { repo: string; number: number; url: string };
}> = ({ item, pr }) => {
  const copy = en.roadmapHandover;
  // Tolerates a stubbed hook that returns only the trigger (test doubles).
  const [unlink, unlinkState] = useUnlinkRoadmapPrMutation();
  const isLoading = !!unlinkState?.isLoading;
  if (!item.can?.linkPr) return null;
  return (
    <Button
      kind="ghost"
      size="sm"
      disabled={isLoading}
      aria-label={copy.unlinkPrLabel(pr.number)}
      onClick={async () => {
        try {
          await unlink({ code: item.code, pr: pr.url || `#${pr.number}` }).unwrap();
          toast.success(copy.prUnlinked);
        } catch (error) {
          toast.error(errorMessage(error) ?? copy.unlinkPrFailed);
        }
      }}
    >
      {copy.unlinkPr}
    </Button>
  );
};

/**
 * Remove builder (US-29): an Owner takes the builder off the idea, any time before Released. The
 * first click asks, the second confirms.
 */
export const RemoveBuilderButton: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapHandover;
  // Tolerates a stubbed hook that returns only the trigger (test doubles).
  const [setLead, setLeadState] = useSetRoadmapLeadMutation();
  const isLoading = !!setLeadState?.isLoading;
  const [confirming, setConfirming] = useState(false);
  if (!item.can?.unassignLead || !item.lead) return null;
  return (
    <Button
      kind={confirming ? "danger--ghost" : "ghost"}
      size="sm"
      disabled={isLoading}
      title={copy.removeBuilderHelp}
      onBlur={() => setConfirming(false)}
      onClick={async () => {
        if (!confirming) {
          setConfirming(true);
          return;
        }
        setConfirming(false);
        try {
          await setLead({ code: item.code, action: "handBack" }).unwrap();
          toast.success(copy.builderRemoved);
        } catch (error) {
          toast.error(errorMessage(error) ?? copy.removeBuilderFailed);
        }
      }}
    >
      {confirming ? copy.removeBuilderConfirm(item.lead.name) : copy.removeBuilder}
    </Button>
  );
};

/**
 * Record the outcome (US-39): on a released idea whose manual success measure is due, its builder
 * or an Owner says what they saw. The outcome reviewer judges it; the row then shows hit or missed.
 */
export const RecordOutcomeForm: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const copy = en.roadmapHandover;
  const [observed, setObserved] = useState("");
  // Tolerates a stubbed hook that returns only the trigger (test doubles).
  const [record, recordState] = useRecordRoadmapOutcomeMutation();
  const isLoading = !!recordState?.isLoading;
  const due = item.outcome?.due;
  if (!due || !item.can?.recordOutcome) return null;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async event => {
        event.preventDefault();
        const text = observed.trim();
        if (!text) return;
        try {
          await record({ code: item.code, dueDate: due.dueDate, observed: text }).unwrap();
          toast.success(copy.outcomeRecorded);
          setObserved("");
        } catch (error) {
          toast.error(errorMessage(error) ?? copy.outcomeFailed);
        }
      }}
    >
      <h4 className="text-xs font-semibold uppercase tracking-wide text-typography-secondary">
        {copy.outcomeTitle}
      </h4>
      <p className="m-0 text-sm text-typography-primary">
        {copy.outcomeIntro(shortDate(due.dueDate) || due.dueDate, due.metric)}
      </p>
      <TextArea
        id={`roadmap-outcome-${item.code}`}
        labelText={copy.outcomeLabel}
        value={observed}
        maxCount={4000}
        rows={3}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) =>
          setObserved(event.target.value)
        }
      />
      <div>
        <Button kind="primary" size="sm" type="submit" disabled={isLoading || !observed.trim()}>
          {copy.outcomeSave}
        </Button>
      </div>
    </form>
  );
};

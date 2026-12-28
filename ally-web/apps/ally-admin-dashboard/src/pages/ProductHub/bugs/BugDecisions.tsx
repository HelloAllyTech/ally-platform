import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import {
  useApproveBugFindingMutation,
  useMergeBugFindingMutation,
  useRejectBugFindingMutation,
  useReleaseBugFindingMutation,
  useStartBugFixSessionMutation,
} from "@api/bugHunter";
import { ActionConfirmationPopup } from "@components/action-confirmation-popup";
import {
  BUG_FINDING_FIX_SESSION_START_STATUSES,
  type BugFindingDecisionReason,
  type BugFindingDetail,
  BugFindingStatus,
} from "@types";

import { bugsCopy as c } from "./copy";
import { DeclineReasonPicker, canSubmitDecline } from "../../BugHunter/DeclineReasonPicker";
import { canApprove, canReject, isOldHistory } from "../../BugHunter/triage";

type Decision = "approve" | "reject" | "start" | "merge" | "release";

/** Which decisions a bug offers right now: the same rules as Bug Hunter's drawer. */
export const decisionsFor = (finding: BugFindingDetail): Decision[] => {
  if (isOldHistory(finding)) return [];
  const out: Decision[] = [];
  if (canApprove(finding.status)) out.push("approve");
  if (canReject(finding.status)) out.push("reject");
  if (
    BUG_FINDING_FIX_SESSION_START_STATUSES.includes(finding.status) &&
    finding.status !== BugFindingStatus.PENDING_APPROVAL &&
    finding.status !== BugFindingStatus.PR_OPENED
  ) {
    out.push("start");
  }
  if (
    (finding.status === BugFindingStatus.PR_OPENED && finding.prUrl) ||
    finding.attention?.kind === "merge"
  ) {
    out.push("merge");
  }
  if (finding.releasable) out.push("release");
  return out;
};

const errorText = (error: unknown) =>
  (error as { data?: { message?: string } })?.data?.message ?? c.decisionFailed;

/**
 * Approve fix, Reject…, Start fix, Merge and Release on a bug's page. The page renders this ONLY
 * for people with `BUG_HUNTER_V2_VERDICTS` (hidden, not disabled, for everyone else), and ally-be
 * refuses each call without it. Each asks first; Reject asks why, with Bug Hunter's reasons.
 */
export const BugDecisions: React.FC<{ finding: BugFindingDetail }> = ({ finding }) => {
  const [confirm, setConfirm] = useState<Decision | null>(null);
  const [reason, setReason] = useState<BugFindingDecisionReason | null>(null);
  const [note, setNote] = useState("");
  const [approve, approving] = useApproveBugFindingMutation();
  const [reject, rejecting] = useRejectBugFindingMutation();
  const [start, starting] = useStartBugFixSessionMutation();
  const [merge, merging] = useMergeBugFindingMutation();
  const [release, releasing] = useReleaseBugFindingMutation();
  const busy =
    approving.isLoading ||
    rejecting.isLoading ||
    starting.isLoading ||
    merging.isLoading ||
    releasing.isLoading;

  useEffect(() => {
    setConfirm(null);
    setReason(null);
    setNote("");
  }, [finding.id]);

  const offered = decisionsFor(finding);
  if (!offered.length) return null;

  const run = async () => {
    if (!confirm) return;
    try {
      if (confirm === "approve") await approve(finding.id).unwrap();
      else if (confirm === "reject") {
        if (!canSubmitDecline(reason, note)) return;
        await reject({
          id: finding.id,
          reason: reason as BugFindingDecisionReason,
          note,
        }).unwrap();
      } else if (confirm === "start") await start({ id: finding.id }).unwrap();
      else if (confirm === "merge")
        await merge({ id: finding.attention?.stepId ?? finding.id }).unwrap();
      else await release(finding.id).unwrap();
      toast.success(c.decided[confirm]);
      setConfirm(null);
      setReason(null);
      setNote("");
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const label: Record<Decision, string> = {
    approve: c.approve,
    reject: c.reject,
    start:
      finding.status === BugFindingStatus.FAILED || finding.status === BugFindingStatus.CANCELLED
        ? c.retryFix
        : c.startFix,
    merge: c.merge,
    release: c.release,
  };
  const dialog: Record<Decision, { title: string; body: string }> = {
    approve: { title: c.approveTitle, body: c.approveBody },
    reject: { title: c.rejectTitle, body: c.rejectBody },
    start: { title: c.startTitle, body: c.startBody },
    merge: { title: c.mergeTitle, body: c.mergeBody },
    release: { title: c.releaseTitle, body: c.releaseBody },
  };
  // Reject reads as the secondary choice next to Approve, as the board draws it.
  const order: Decision[] = ["reject", "approve", "start", "merge", "release"];

  return (
    <div className="flex shrink-0 flex-wrap gap-2" data-testid="hub-bug-decisions">
      {order
        .filter(d => offered.includes(d))
        .map(d => (
          <Button
            key={d}
            variant={d === "reject" ? "secondary" : "primary"}
            size="sm"
            disabled={busy}
            onClick={() => setConfirm(d)}
          >
            {label[d]}
          </Button>
        ))}
      {confirm && (
        <ActionConfirmationPopup
          isOpen
          onClose={() => setConfirm(null)}
          title={dialog[confirm].title}
          description={dialog[confirm].body}
          primaryButton={{
            label: confirm === "reject" ? c.reject.replace("…", "") : label[confirm],
            onClick: () => void run(),
            disabled: busy || (confirm === "reject" && !canSubmitDecline(reason, note)),
          }}
          secondaryButton={{ label: c.cancel, onClick: () => setConfirm(null) }}
        >
          {confirm === "reject" && (
            <DeclineReasonPicker
              idPrefix={`hub-bug-${finding.id}`}
              reason={reason}
              onReasonChange={setReason}
              note={note}
              onNoteChange={setNote}
            />
          )}
        </ActionConfirmationPopup>
      )}
    </div>
  );
};

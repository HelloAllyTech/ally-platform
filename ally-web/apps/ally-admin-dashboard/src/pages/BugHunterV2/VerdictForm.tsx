import { FC, useState } from "react";

import { toast } from "sonner";

import { RadioButton, RadioButtonGroup } from "@ally-ui-mono/ui-shared";
import { useRecordBugHunterV2VerdictMutation } from "@api";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextArea, Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import {
  BugHunterV2AiDraft,
  BugHunterV2Diagnosis,
  BugHunterV2FixVerdict,
  BugHunterV2Verdict,
} from "@types";

interface VerdictFormProps {
  reportId: number;
  hasPatch: boolean;
  current: BugHunterV2Verdict | null;
  /** The AI reviewer's judgement: a pending one fills the form in for the admin. */
  aiDraft?: BugHunterV2AiDraft | null;
}

const DIAGNOSES: BugHunterV2Diagnosis[] = ["correct", "wrong", "not_a_bug"];
const FIXES: BugHunterV2FixVerdict[] = ["worked", "needed_edits", "wrong", "none"];

const Help: FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <button
      type="button"
      className="ml-1 inline-flex cursor-pointer items-center"
      aria-label={label}
    >
      <TooltipIcon />
    </button>
  </Tooltip>
);

/**
 * The two-part verdict: was the diagnosis right, did the fix work, and why. A new
 * verdict replaces the current one (kept in the history); Bug Hunter's feedback job
 * retracts what the old one taught. With no patch, the fix can only be "none".
 *
 * When the AI reviewer has a pending draft and nobody has decided yet, the form starts
 * filled in with it (user, 2026-12-07: writing every verdict by hand was a chore). It
 * is still the admin's save that records it: the draft alone teaches nothing.
 */
export const VerdictForm: FC<VerdictFormProps> = ({ reportId, hasPatch, current, aiDraft }) => {
  const strings = en.bugHunterV2.verdict;
  const draft = !current && aiDraft?.status === "pending" ? aiDraft : null;
  const [diagnosis, setDiagnosis] = useState<BugHunterV2Diagnosis | "">(
    current?.diagnosis ?? draft?.diagnosis ?? "",
  );
  const [fix, setFix] = useState<BugHunterV2FixVerdict | "">(
    current?.fix ?? draft?.fix ?? (hasPatch ? "" : "none"),
  );
  const [reason, setReason] = useState(draft?.reason ?? "");
  const [showReasonError, setShowReasonError] = useState(false);
  const [record, { isLoading }] = useRecordBugHunterV2VerdictMutation();

  const fixAllowed = (f: BugHunterV2FixVerdict) =>
    (hasPatch || f === "none") &&
    !(diagnosis === "not_a_bug" && (f === "worked" || f === "needed_edits"));

  const submit = async () => {
    if (!reason.trim()) {
      setShowReasonError(true);
      return;
    }
    if (!diagnosis || !fix) return;
    try {
      await record({ id: reportId, diagnosis, fix, reason: reason.trim() }).unwrap();
      toast.success(strings.saved);
      setReason("");
      setShowReasonError(false);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      toast.error(status === 409 ? strings.conflict : strings.saveError);
    }
  };

  return (
    <section
      className="flex flex-col gap-4 rounded border border-neutral-200 p-4"
      aria-label={strings.title}
    >
      <h2 className="text-base font-semibold text-typography-900">
        {current ? strings.amendTitle : strings.title}
      </h2>
      {draft && (
        <div
          className="flex flex-col gap-1 rounded border border-blue-200 bg-blue-50 p-3 text-sm"
          data-testid="ai-draft-note"
        >
          <p className="font-medium text-typography-900">{strings.aiDraftTitle}</p>
          <p className="text-typography-700">{strings.aiDraftBody}</p>
          <p className="text-xs text-typography-600">
            {strings.aiConfidence}: {draft.confidence}
            {draft.heldBecause ? ` · ${strings.aiHeld}: ${draft.heldBecause}` : ""}
          </p>
          {draft.checked.length > 0 && (
            <p className="text-xs text-typography-600">
              {strings.aiChecked}: {draft.checked.join(", ")}
            </p>
          )}
        </div>
      )}
      <RadioButtonGroup
        legendText={
          <span className="inline-flex items-center">
            {strings.diagnosis}
            <Help label={strings.diagnosisHelp} />
          </span>
        }
        name={`diagnosis-${reportId}`}
        valueSelected={diagnosis}
        onChange={(value: unknown) => setDiagnosis(value as BugHunterV2Diagnosis)}
      >
        {DIAGNOSES.map(d => (
          <RadioButton key={d} id={`diagnosis-${d}`} value={d} labelText={strings.diagnoses[d]} />
        ))}
      </RadioButtonGroup>
      <RadioButtonGroup
        legendText={
          <span className="inline-flex items-center">
            {strings.fix}
            <Help label={strings.fixHelp} />
          </span>
        }
        name={`fix-${reportId}`}
        valueSelected={fix}
        onChange={(value: unknown) => setFix(value as BugHunterV2FixVerdict)}
      >
        {FIXES.map(f => (
          <RadioButton
            key={f}
            id={`fix-${f}`}
            value={f}
            labelText={strings.fixes[f]}
            disabled={!fixAllowed(f)}
          />
        ))}
      </RadioButtonGroup>
      <TextArea
        id={`reason-${reportId}`}
        labelText={strings.reason}
        placeholder={strings.reasonPlaceholder}
        value={reason}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
          setReason(e.target.value);
          if (e.target.value.trim()) setShowReasonError(false);
        }}
        invalid={showReasonError}
        invalidText={strings.reasonRequired}
        maxCount={2000}
        rows={3}
      />
      <div>
        <Button
          kind="primary"
          onClick={submit}
          disabled={isLoading || !diagnosis || !fix || !fixAllowed(fix as BugHunterV2FixVerdict)}
        >
          {current ? strings.amend : strings.submit}
        </Button>
      </div>
    </section>
  );
};

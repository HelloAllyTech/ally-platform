import React, { useState } from "react";

import { Button, Tag, TextArea } from "@ally-ui-mono/ui-shared";
import { en } from "@constants";
import { AssistantCopilotHeadsUp } from "@types";

const S = en.assistantCopilot.headsUp;

/** The blocker read from words: an owner can keep the rules (the server checks it's an owner). */
const KEEPABLE_BLOCKERS = new Set(["pack_mismatch"]);

const REASON_MAX = 300;

export interface AssistantCopilotHeadsUpCardProps {
  headsUp: AssistantCopilotHeadsUp;
  /** Fix it: asks the copilot for the fix, which comes back as a card to approve. */
  onFix?: (headsUp: AssistantCopilotHeadsUp) => void;
  /** Leave it, with the reason History keeps. Rejects with the server's error. */
  onLeave?: (headsUp: AssistantCopilotHeadsUp, reason: string) => Promise<void>;
  readOnly?: boolean;
  /** Good Bots phase 3: the card's Why? link. */
  why?: React.ReactNode;
}

/**
 * Good Bots phase 3: a common mistake the checklist found. What is wrong, why it matters, the
 * recommended fix and two ways on: Fix it, or Leave it with a reason [FP-1301]. The four that block
 * going live can't be left, except the rules a purpose seemed to call for, which an owner can keep.
 */
export const AssistantCopilotHeadsUpCard: React.FC<AssistantCopilotHeadsUpCardProps> = ({
  headsUp,
  onFix,
  onLeave,
  readOnly,
  why,
}) => {
  const [leaving, setLeaving] = useState(false);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canLeave = !headsUp.blocking || KEEPABLE_BLOCKERS.has(headsUp.key);
  const reasonId = `heads-up-reason-${headsUp.key}`;

  const leave = async () => {
    if (!onLeave || !reason.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onLeave(headsUp, reason.trim());
      setLeaving(false);
    } catch (e) {
      const message = (e as { data?: { message?: string } } | null)?.data?.message;
      setError(message ?? S.failed);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="rounded border border-warning-300 bg-warning-50 p-3 text-sm"
      aria-label={`${S.label}: ${headsUp.what}`}
      data-testid="copilot-heads-up"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{S.label}</span>
        {headsUp.blocking && (
          <Tag type="red" size="sm">
            {S.blocks}
          </Tag>
        )}
      </div>
      <p className="mt-1 font-medium">{headsUp.what}</p>
      {headsUp.detail && <p className="mt-1">{headsUp.detail}</p>}
      <p className="mt-1 text-typography-600">{headsUp.why}</p>
      <p className="mt-2">
        <span className="font-medium">{S.recommended}:</span> {headsUp.fix}
      </p>
      {why}

      {headsUp.left ? (
        <p className="mt-2 text-typography-600" data-testid="copilot-heads-up-left">
          {S.left(headsUp.left.reason)}
        </p>
      ) : leaving ? (
        <div className="mt-2 flex flex-col gap-2">
          <TextArea
            id={reasonId}
            labelText={S.reasonLabel}
            helperText={S.reasonHelper}
            placeholder={S.reasonPlaceholder}
            value={reason}
            maxCount={REASON_MAX}
            enableCounter
            rows={2}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)}
          />
          {error && (
            <p role="alert" className="text-error-600">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              kind="secondary"
              size="sm"
              disabled={!reason.trim() || saving}
              onClick={() => void leave()}
            >
              {S.confirmLeave}
            </Button>
            <Button kind="ghost" size="sm" onClick={() => setLeaving(false)}>
              {S.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex gap-2">
          <Button
            kind="primary"
            size="sm"
            disabled={!onFix || readOnly}
            onClick={() => onFix?.(headsUp)}
          >
            {S.fix}
          </Button>
          {canLeave && (
            <Button
              kind="ghost"
              size="sm"
              disabled={!onLeave || readOnly}
              onClick={() => setLeaving(true)}
            >
              {headsUp.blocking ? S.keepRules : S.leave}
            </Button>
          )}
        </div>
      )}
    </section>
  );
};

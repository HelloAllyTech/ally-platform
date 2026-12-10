import React, { useState } from "react";

import { Button, StatusPill, Textarea } from "@components/v2";
import { en } from "@constants";
import { AssistantCopilotHeadsUp } from "@types";

import "./copilot.css";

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
      className="ally-copilot__card ally-copilot__card--heads-up"
      aria-label={`${S.label}: ${headsUp.what}`}
      data-testid="copilot-heads-up"
    >
      <div className="ally-copilot__pills">
        <span className="ally-copilot__strong">{S.label}</span>
        {headsUp.blocking && <StatusPill tone="stopped" label={S.blocks} />}
      </div>
      <p className="ally-copilot__strong">{headsUp.what}</p>
      {headsUp.detail && <p>{headsUp.detail}</p>}
      <p className="ally-copilot__muted">{headsUp.why}</p>
      <p>
        <span className="ally-copilot__strong">{S.recommended}:</span> {headsUp.fix}
      </p>
      {why}

      {headsUp.left ? (
        <p className="ally-copilot__muted" data-testid="copilot-heads-up-left">
          {S.left(headsUp.left.reason)}
        </p>
      ) : leaving ? (
        <div className="ally-copilot__stack">
          <div className="ally-field">
            <label className="ally-field__label" htmlFor={reasonId}>
              {S.reasonLabel}
            </label>
            <Textarea
              id={reasonId}
              placeholder={S.reasonPlaceholder}
              value={reason}
              maxLength={REASON_MAX}
              rows={2}
              aria-describedby={`${reasonId}-help`}
              onChange={e => setReason(e.target.value)}
            />
            <p id={`${reasonId}-help`} className="ally-field__hint">
              {S.reasonHelper}
            </p>
            <p className="ally-field__hint ally-copilot__counter" aria-hidden="true">
              {reason.length}/{REASON_MAX}
            </p>
          </div>
          {error && (
            <p role="alert" className="ally-copilot__error">
              {error}
            </p>
          )}
          <div className="ally-copilot__actions">
            <Button
              variant="secondary"
              disabled={!reason.trim() || saving}
              onClick={() => void leave()}
            >
              {S.confirmLeave}
            </Button>
            <Button variant="ghost" onClick={() => setLeaving(false)}>
              {S.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <div className="ally-copilot__actions">
          <Button variant="primary" disabled={!onFix || readOnly} onClick={() => onFix?.(headsUp)}>
            {S.fix}
          </Button>
          {canLeave && (
            <Button
              variant="ghost"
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

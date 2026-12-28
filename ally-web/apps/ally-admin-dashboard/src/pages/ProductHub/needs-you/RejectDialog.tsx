import React, { useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button, Dialog, RadioGroup, Textarea } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubRejectReason,
  useRejectHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { decisionOrderCopy, ownerDecisionCopy } from "../copy";
import { hubPath } from "../hubRoutes";

const c = decisionOrderCopy.reject;
const d = ownerDecisionCopy.decide;
const REASONS = Object.entries(c.reasons).map(([value, label]) => ({ value, label }));

/**
 * 12-28 (owner): why, in one click. A comment is optional, except for Other, which is nothing
 * without its words. `body` says what happens to it: a person hears back, an agent's draft closes.
 */
export const RejectDialog: React.FC<{
  id: string;
  title: string;
  body: string;
  onClose: () => void;
}> = ({ id, title, body, onClose }) => {
  const [reason, setReason] = useState<HubRejectReason | "">("");
  const [words, setWords] = useState("");
  const [reject, rejecting] = useRejectHubOwnerDecisionMutation();
  const navigate = useNavigate();
  const said = words.trim();
  const ready = !!reason && (reason !== "other" || said.length >= 3);
  const go = async () => {
    if (!reason || !ready || rejecting.isLoading) return;
    try {
      await reject({ id, reason, ...(said ? { feedback: said } : {}) }).unwrap();
      toast.success(c.done);
      navigate(hubPath.needsYou());
    } catch (e) {
      toast.error(hubErrorMessage(e, ownerDecisionCopy.chat.failed));
    }
    onClose();
  };
  return (
    <Dialog
      open
      title={title}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {d.cancel}
          </Button>
          <Button
            variant="danger"
            disabled={!ready || rejecting.isLoading}
            onClick={() => void go()}
          >
            {rejecting.isLoading ? c.going : c.go}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="hub-reject-dialog">
        <p className="m-0 text-sm text-typography-900">{body}</p>
        <RadioGroup
          label={c.why}
          value={reason}
          onValueChange={v => setReason(v as HubRejectReason)}
          options={REASONS}
        />
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-900">{reason === "other" ? c.words : c.comment}</span>
          <Textarea
            value={words}
            maxLength={2000}
            rows={3}
            onChange={e => setWords(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
};

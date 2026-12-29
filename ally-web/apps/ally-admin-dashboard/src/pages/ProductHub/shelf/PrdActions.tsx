import React, { useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  Button,
  Checkbox,
  Dialog,
  Field,
  InlineMessage,
  Select,
  Textarea,
} from "@ally-ui-mono/design-system";
import { hubErrorMessage, isHubConflict } from "@api/productHub";
import {
  useAcceptHubOwnerDecisionMutation,
  useSendBackHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { hubPath } from "../hubRoutes";
import { actionCopy as c } from "./copy";
import { ASK_ID } from "./PrdTalk";
import { RejectDialog } from "../needs-you/RejectDialog";
import { useAcceptPerson } from "../needs-you/useAcceptPerson";

/** Radix Select cannot hold an empty value: "nobody picked yet" is this stand-in. */
const NONE = "__none";
/** ally-be's least for a comment. */
const COMMENT_MIN = 3;

/** Approve and pick the builder. With `parts`, only the ticked ones are approved. */
const ApproveDialog: React.FC<{
  id: string;
  version?: string;
  parts?: string[];
  onClose: () => void;
  onStale: (message: string) => void;
}> = ({ id, version, parts, onClose, onStale }) => {
  const { people, person, setPerson, labelOf } = useAcceptPerson();
  const [dropped, setDropped] = useState<number[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [accept, accepting] = useAcceptHubOwnerDecisionMutation();
  const navigate = useNavigate();
  // The parts as they were ticked: they are sent by place, so a change under them must not count.
  const [shown] = useState(parts);
  const [read] = useState(version);
  const keep = shown?.map((_, i) => i).filter(i => !dropped.includes(i));
  const nothing = !!keep && !keep.length;
  const go = async () => {
    if (!person || nothing || accepting.isLoading) return;
    setProblem(null);
    try {
      const out = await accept({
        id,
        assignee: "person",
        assigneeUserId: Number(person),
        ...(keep ? { keep } : {}),
        ...(read ? { version: read } : {}),
      }).unwrap();
      toast.success(c.approved(out.code), {
        action: { label: c.open, onClick: () => navigate(hubPath.opportunity(out.code)) },
      });
      // Back to the shelf: the next one is what waits.
      navigate(hubPath.needsYou());
    } catch (e) {
      const message = hubErrorMessage(e, c.failed);
      // It isn't what was read any more: say so on the page, which is loading again.
      if (isHubConflict(e)) onStale(message);
      else setProblem(message);
    }
  };
  return (
    <Dialog
      open
      title={shown ? c.approvePartTitle : c.approveTitle}
      size={shown ? "md" : "sm"}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!person || nothing}
            loading={accepting.isLoading}
            onClick={() => void go()}
          >
            {accepting.isLoading ? c.approving : c.approveGo}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5" data-testid="hub-prd-approve">
        {shown && (
          <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
            <legend className="p-0 pb-2 text-sm font-semibold text-typography-900">
              {c.parts}
            </legend>
            {shown.map((part, i) => (
              <Checkbox
                key={i}
                label={part}
                checked={!dropped.includes(i)}
                onCheckedChange={on => setDropped(d => (on ? d.filter(x => x !== i) : [...d, i]))}
              />
            ))}
            <p
              role={nothing ? "alert" : undefined}
              className={`m-0 text-sm ${nothing ? "text-destructive-600" : "text-typography-700"}`}
            >
              {nothing ? c.partsNone : c.partsHint}
            </p>
          </fieldset>
        )}
        <Field label={c.who} hint={c.whoHint}>
          <Select
            aria-label={c.who}
            value={person || NONE}
            onValueChange={v => setPerson(v === NONE ? "" : v)}
            options={[
              { value: NONE, label: c.whoPick },
              ...people.map(p => ({ value: String(p.userId), label: labelOf(p) })),
            ]}
          />
        </Field>
        {problem && <InlineMessage tone="danger">{problem}</InlineMessage>}
      </div>
    </Dialog>
  );
};

const SendBackDialog: React.FC<{ id: string; onClose: () => void }> = ({ id, onClose }) => {
  const [words, setWords] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sendBack, sending] = useSendBackHubOwnerDecisionMutation();
  const navigate = useNavigate();
  const comment = words.trim();
  const ready = comment.length >= COMMENT_MIN;
  const go = async () => {
    if (!ready || sending.isLoading) return;
    setProblem(null);
    try {
      await sendBack({ id, comment }).unwrap();
      toast.success(c.sentBack);
      navigate(hubPath.needsYou());
    } catch (e) {
      setProblem(hubErrorMessage(e, c.failed));
    }
  };
  return (
    <Dialog
      open
      title={c.sendBackTitle}
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            loading={sending.isLoading}
            onClick={() => void go()}
          >
            {sending.isLoading ? c.sendingBack : c.sendBackGo}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4" data-testid="hub-prd-send-back">
        <p className="m-0 text-sm text-typography-900">{c.sendBackBody}</p>
        <Field label={c.comment}>
          <Textarea
            value={words}
            rows={5}
            maxLength={2000}
            onChange={e => setWords(e.target.value)}
          />
        </Field>
        {problem && <InlineMessage tone="danger">{problem}</InlineMessage>}
      </div>
    </Dialog>
  );
};

/** What a product owner can do with a waiting PRD. Asking is under the PRD's questions. */
export const PrdActions: React.FC<{
  decisionId: string;
  version?: string;
  parts: string[];
  onEdit: () => void;
  /** An approval was refused because the PRD changed; null when a new try begins. */
  onStale: (message: string | null) => void;
}> = ({ decisionId, version, parts, onEdit, onStale }) => {
  const [dialog, setDialog] = useState<"approve" | "part" | "back" | "reject" | null>(null);
  const close = () => setDialog(null);
  const approve = (which: "approve" | "part") => {
    onStale(null);
    setDialog(which);
  };
  const approval = {
    id: decisionId,
    version,
    onClose: close,
    onStale: (message: string) => {
      close();
      onStale(message);
    },
  };
  return (
    <div
      role="group"
      aria-label={c.label}
      data-testid="hub-prd-actions"
      className="flex flex-wrap gap-2"
    >
      <Button variant="primary" size="sm" onClick={() => approve("approve")}>
        {c.approve}
      </Button>
      {parts.length > 1 && (
        <Button variant="secondary" size="sm" onClick={() => approve("part")}>
          {c.approvePart}
        </Button>
      )}
      <Button variant="secondary" size="sm" onClick={onEdit}>
        {c.edit}
      </Button>
      {/* Beside the page on a desktop; under all of it on a phone. */}
      <span className="contents md:hidden">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => document.getElementById(ASK_ID)?.focus()}
        >
          {c.ask}
        </Button>
      </span>
      <Button variant="secondary" size="sm" onClick={() => setDialog("back")}>
        {c.sendBack}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setDialog("reject")}>
        {c.reject}
      </Button>
      {dialog === "approve" && <ApproveDialog {...approval} />}
      {dialog === "part" && <ApproveDialog {...approval} parts={parts} />}
      {dialog === "back" && <SendBackDialog id={decisionId} onClose={close} />}
      {dialog === "reject" && (
        <RejectDialog id={decisionId} title={c.rejectTitle} body={c.rejectBody} onClose={close} />
      )}
    </div>
  );
};

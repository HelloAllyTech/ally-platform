import React from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button, Dialog, Select } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useMoveHubNoteMutation } from "@api/productHubNotes";

import { hubPath } from "../hubRoutes";
import { captureCopy } from "./captureCopy";
import { useAcceptPerson } from "../needs-you/useAcceptPerson";

const c = captureCopy.note.move;

/**
 * 12-28 (owner): a product owner moves an old Roadmap idea straight to To build when someone asks
 * for it. ally-be decides who may; the button only shows when it says so.
 */
export const MoveNoteDialog: React.FC<{ noteId: string; code: string; onClose: () => void }> = ({
  noteId,
  code,
  onClose,
}) => {
  const { people, person, setPerson, labelOf } = useAcceptPerson();
  const [move, moving] = useMoveHubNoteMutation();
  const navigate = useNavigate();
  const go = async () => {
    if (!person || moving.isLoading) return;
    try {
      const out = await move({ id: noteId, leaderUserId: Number(person) }).unwrap();
      toast.success(c.done(out.code));
      navigate(hubPath.opportunity(out.code));
    } catch (error) {
      toast.error(hubErrorMessage(error, c.failed));
      onClose();
    }
  };
  return (
    <Dialog
      open
      title={c.title}
      size="sm"
      onOpenChange={open => {
        if (!open) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!person || moving.isLoading}
            onClick={() => void go()}
          >
            {moving.isLoading ? c.moving : c.go}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-sm text-typography-900">{c.about(code)}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.who}</span>
          <Select
            aria-label={c.who}
            value={person}
            onValueChange={setPerson}
            placeholder={c.pick}
            options={people.map(p => ({ value: String(p.userId), label: labelOf(p) }))}
          />
        </label>
      </div>
    </Dialog>
  );
};

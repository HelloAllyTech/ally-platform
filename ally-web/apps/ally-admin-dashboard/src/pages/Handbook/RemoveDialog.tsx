import React from "react";

import { Button as DsButton, Dialog } from "@ally-ui-mono/design-system";
import { en } from "@constants";

interface RemoveDialogProps {
  /** The documents about to be removed. Empty closes the dialog. */
  targets: { id: string; label: string; keyPoints: number }[];
  isWorking: boolean;
  /** Set when the last attempt failed, so the dialog can say nothing changed. */
  failed: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Remove from handbook (PLAN §10.3): says what goes (the key points), and that it cannot be undone
 * because the file isn't kept. The same dialog serves one document and a bulk selection.
 */
export const RemoveDialog: React.FC<RemoveDialogProps> = ({
  targets,
  isWorking,
  failed,
  onConfirm,
  onClose,
}) => {
  const copy = en.handbook.removeDialog;
  const many = targets.length > 1;
  const title = many ? copy.titleMany(targets.length) : copy.title(targets[0]?.label ?? "");

  return (
    <Dialog
      open={targets.length > 0}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          <DsButton variant="ghost" onClick={onClose}>
            {copy.cancel}
          </DsButton>
          <DsButton variant="danger" disabled={isWorking} onClick={onConfirm}>
            {copy.confirm}
          </DsButton>
        </>
      }
    >
      <div className="flex flex-col gap-ds-3" data-testid="handbook-remove-dialog">
        <p>{many ? copy.bodyMany : copy.body(targets[0]?.keyPoints ?? 0)}</p>
        <p>{many ? copy.cantUndoMany : copy.cantUndo}</p>
        {failed && <p role="alert">{copy.failed}</p>}
      </div>
    </Dialog>
  );
};

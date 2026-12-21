import React from "react";

import { ComposedModal, ModalBody } from "@ally-ui-mono/ui-shared";
import { Button } from "@components/design-system-v2/adapters/Button";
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
    <ComposedModal open={targets.length > 0} onClose={onClose} size="sm" aria-label={title}>
      <ModalBody>
        <div className="flex flex-col gap-4" data-testid="handbook-remove-dialog">
          <h2 className="text-lg text-typography-900">{title}</h2>
          <div className="flex flex-col gap-3 text-sm text-typography-800">
            <p>{many ? copy.bodyMany : copy.body(targets[0]?.keyPoints ?? 0)}</p>
            <p className="text-typography-900">{many ? copy.cantUndoMany : copy.cantUndo}</p>
            {failed && (
              <p role="alert" className="text-typography-900">
                {copy.failed}
              </p>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button kind="tertiary" onClick={onClose}>
              {copy.cancel}
            </Button>
            <Button kind="danger" disabled={isWorking} onClick={onConfirm}>
              {copy.confirm}
            </Button>
          </div>
        </div>
      </ModalBody>
    </ComposedModal>
  );
};

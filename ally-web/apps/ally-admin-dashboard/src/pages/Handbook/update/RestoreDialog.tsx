import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { useRestoreHandbookVersionMutation } from "@api";
import { en } from "@constants";

import { ConfirmDialog } from "../ConfirmDialog";
import { errorFacts } from "./UpdatePanel";

interface RestoreDialogProps {
  slug: string;
  /** The version to bring back, or null when closed. */
  target: { id: string; number: number } | null;
  /** The number the restore will get: one above the newest version. */
  nextNumber: number;
  /** The book is hidden, so readers won't see the restore until it is made live. */
  bookHidden: boolean;
  /** An update is running: restoring has to wait (the server answers 409). */
  updateRunning: boolean;
  onClose: () => void;
}

/**
 * Restore this version (PLAN §10.6), with the exact consequence first: readers see that version's
 * content again, removed documents stay removed, and it becomes a NEW version, so nothing is
 * deleted and it can be undone the same way.
 */
export const RestoreDialog: React.FC<RestoreDialogProps> = ({
  slug,
  target,
  nextNumber,
  bookHidden,
  updateRunning,
  onClose,
}) => {
  const copy = en.handbook.versions;
  const [failure, setFailure] = useState<string | null>(null);
  const [restore, state] = useRestoreHandbookVersionMutation();

  useEffect(
    () => setFailure(updateRunning ? copy.restoreRunning : null),
    [target, updateRunning, copy],
  );

  return (
    <ConfirmDialog
      open={target !== null}
      title={copy.restoreTitle(target?.number ?? 0)}
      confirmLabel={copy.confirmRestore}
      cancelLabel={copy.cancel}
      danger
      isWorking={state.isLoading || updateRunning}
      failure={failure}
      onClose={onClose}
      onConfirm={() => {
        if (!target) return;
        setFailure(null);
        restore({ slug, id: target.id })
          .unwrap()
          .then(() => {
            toast.success(copy.restored(target.number));
            onClose();
          })
          .catch(error => {
            const { status } = errorFacts(error);
            setFailure(status === 409 ? copy.restoreRunning : copy.restoreFailed);
          });
      }}
      testId="handbook-restore-dialog"
    >
      <p>{copy.restoreBody(target?.number ?? 0, nextNumber)}</p>
      {bookHidden && <p>{copy.restoreHiddenNote}</p>}
    </ConfirmDialog>
  );
};

import React from "react";

import { Button as DsButton, Dialog } from "@ally-ui-mono/design-system";

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  /** The body: what will happen, and to whom. */
  children: React.ReactNode;
  cancelLabel: string;
  confirmLabel: string;
  /** A destructive or hard-to-reverse action wears the legacy system's danger button. */
  danger?: boolean;
  /** Extra gate on the confirm button (a required checkbox, a minimum length). */
  confirmDisabled?: boolean;
  /** True while the request is in flight: both buttons lock so it cannot be sent twice. */
  isWorking?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * The console's one confirm dialog: the legacy system's modal with a heading, the consequences in plain words,
 * and Cancel beside the action. Used for everything that changes what learners experience.
 *
 * Cancel is always on the left and always reachable, including while a request is in flight on the
 * confirm side: closing does not abort the request, but it must not be impossible.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  children,
  cancelLabel,
  confirmLabel,
  danger = false,
  confirmDisabled = false,
  isWorking = false,
  onConfirm,
  onClose,
}) => (
  <Dialog
    open={isOpen}
    onOpenChange={open => {
      if (!open) onClose();
    }}
    title={title}
    size="sm"
    footer={
      <>
        <DsButton variant="ghost" onClick={onClose}>
          {cancelLabel}
        </DsButton>
        <DsButton
          variant={danger ? "danger" : "primary"}
          disabled={confirmDisabled || isWorking}
          onClick={onConfirm}
        >
          {confirmLabel}
        </DsButton>
      </>
    }
  >
    <div className="flex flex-col gap-ds-3">{children}</div>
  </Dialog>
);

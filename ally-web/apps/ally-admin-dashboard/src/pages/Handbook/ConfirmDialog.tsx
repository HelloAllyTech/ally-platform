import React from "react";

import { Button as DsButton, Dialog } from "@ally-ui-mono/design-system";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  /** What will happen, in plain words, before it does. */
  children: React.ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** Danger styling for a step that takes something away (stop, restore). */
  danger?: boolean;
  isWorking: boolean;
  /** A calm line saying the last attempt changed nothing, or null. */
  failure: string | null;
  onConfirm: () => void;
  onClose: () => void;
  testId: string;
}

/**
 * The one shape every consequential step on the Handbook screen takes: a title that asks, a body
 * that says exactly what will happen, Cancel, and the action named for what it does. A failed
 * attempt keeps the dialog open and says nothing changed.
 */
export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  danger = false,
  isWorking,
  failure,
  onConfirm,
  onClose,
  testId,
}) => (
  <Dialog
    open={open}
    onOpenChange={next => {
      if (!next) onClose();
    }}
    title={title}
    size="sm"
    footer={
      <>
        <DsButton variant="ghost" onClick={onClose}>
          {cancelLabel}
        </DsButton>
        <DsButton variant={danger ? "danger" : "primary"} disabled={isWorking} onClick={onConfirm}>
          {confirmLabel}
        </DsButton>
      </>
    }
  >
    <div className="flex flex-col gap-4" data-testid={testId}>
      <div className="flex flex-col gap-3 text-sm text-typography-800">{children}</div>
      {failure && (
        <p role="alert" className="text-sm text-typography-900">
          {failure}
        </p>
      )}
    </div>
  </Dialog>
);

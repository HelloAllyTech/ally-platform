import { FC, ReactNode, useState } from "react";

import { Checkbox } from "@ally-ui-mono/design-system";
import { ActionConfirmationPopup } from "@components/action-confirmation-popup";
import { ButtonVariant } from "@components/types";
import { en } from "@constants/en";

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  /** What will happen. Say the consequence, not "Are you sure?". */
  consequence: string;
  /**
   * Irreversible actions get a destructive button AND an acknowledge checkbox that must be
   * ticked before the button enables. Reversible ones get neither: the checkbox is friction
   * that only earns its place when there is no way back.
   */
  irreversible?: boolean;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  children?: ReactNode;
}

export const ConfirmDialog: FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  consequence,
  irreversible = false,
  confirmLabel,
  cancelLabel = en.adminUx.confirm.cancel,
  onConfirm,
  onCancel,
  isLoading,
  children,
}) => {
  const [acknowledged, setAcknowledged] = useState(false);
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (wasOpen !== isOpen) {
    setWasOpen(isOpen);
    if (!isOpen) setAcknowledged(false);
  }

  return (
    <ActionConfirmationPopup
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      description={consequence}
      primaryButton={{
        label: confirmLabel,
        onClick: onConfirm,
        variant: irreversible ? ButtonVariant.DESTRUCTIVE : ButtonVariant.PRIMARY,
        disabled: isLoading || (irreversible && !acknowledged),
      }}
      secondaryButton={{ label: cancelLabel, onClick: onCancel }}
    >
      {children}
      {irreversible ? (
        <div className="mt-2">
          <Checkbox
            label={en.adminUx.confirm.acknowledge}
            checked={acknowledged}
            onCheckedChange={setAcknowledged}
          />
        </div>
      ) : (
        <p className="mt-1 text-xs text-typography-600">{en.adminUx.confirm.reversibleHint}</p>
      )}
    </ActionConfirmationPopup>
  );
};

import { FC } from "react";

import { Button as DsButton, Dialog } from "@ally-ui-mono/design-system";

import { ActionDialogProps } from "./types";

const ActionDialog: FC<ActionDialogProps> = ({
  children,
  open,
  onClose,
  primaryButton,
  secondaryButton,
  showPrimaryButton = true,
  showSecondaryButton = true,
  title,
}) => {
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      title={title}
      size="sm"
      footer={
        <>
          {showSecondaryButton && (
            <DsButton variant="secondary" onClick={secondaryButton?.onClick}>
              {secondaryButton?.label}
            </DsButton>
          )}
          {showPrimaryButton && (
            <DsButton
              variant={
                primaryButton?.variant === "destructive"
                  ? "danger"
                  : (primaryButton?.variant ?? "primary")
              }
              onClick={primaryButton?.onClick}
            >
              {primaryButton?.label}
            </DsButton>
          )}
        </>
      }
    >
      {children}
    </Dialog>
  );
};

export default ActionDialog;

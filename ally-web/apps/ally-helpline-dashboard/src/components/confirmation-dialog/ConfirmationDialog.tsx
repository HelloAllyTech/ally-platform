import { FC } from "react";

import { Button as DsButton, Dialog } from "@ally-ui-mono/design-system";

import { ButtonVariantType } from "../button";
import { ConfirmationDialogProps } from "./types";

const DS_VARIANT = {
  primary: "primary",
  destructive: "danger",
  secondary: "secondary",
  icon: "ghost",
  text: "ghost",
} as const satisfies Record<ButtonVariantType, "primary" | "danger" | "secondary" | "ghost">;

const ConfirmationDialog: FC<ConfirmationDialogProps> = ({
  isOpen,
  onClose,
  title,
  icon: Icon,
  content,
  buttonText,
  buttonVariant,
  onButtonClick,
  footerText,
  children,
  secondaryButtonText,
  secondaryButtonVariant,
  onSecondaryButtonClick,
}) => {
  const titleText = title.italic ? `${title.normal} ${title.italic}` : title.normal;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={titleText}
      size="sm"
      footer={
        <>
          {secondaryButtonText && (
            <DsButton
              variant={DS_VARIANT[secondaryButtonVariant ?? "secondary"]}
              onClick={onSecondaryButtonClick}
            >
              {secondaryButtonText}
            </DsButton>
          )}
          <DsButton variant={DS_VARIANT[buttonVariant]} onClick={onButtonClick}>
            {buttonText}
          </DsButton>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        {Icon && <Icon />}
        {content && (
          <p id="confirmation-dialog-description" className="text-center text-sm sm:text-base">
            {content}
          </p>
        )}
        {children}
        {footerText && (
          <span className="text-center text-xs text-typography-800">{footerText}</span>
        )}
      </div>
    </Dialog>
  );
};

export default ConfirmationDialog;

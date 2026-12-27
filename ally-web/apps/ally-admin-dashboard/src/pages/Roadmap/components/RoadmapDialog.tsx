import React from "react";

import { Button, Dialog } from "@ally-ui-mono/design-system";

import { BottomSheet } from "./BottomSheet";

interface RoadmapDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  primaryText: string;
  onPrimary: () => void;
  primaryDisabled?: boolean;
  secondaryText: string;
  danger?: boolean;
  /** Phone and tablet: a bottom sheet (§4.17 "Its confirm is a bottom sheet"). */
  sheet: boolean;
  closeLabel: string;
}

/**
 * One confirm for the idea flow: the design-system Dialog on a desktop, Roadmap's bottom sheet on touch.
 * Both trap focus and give it back on close (§4.10).
 */
export const RoadmapDialog: React.FC<RoadmapDialogProps> = ({
  open,
  onClose,
  title,
  children,
  primaryText,
  onPrimary,
  primaryDisabled,
  secondaryText,
  danger,
  sheet,
  closeLabel,
}) => {
  if (sheet) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title={title}
        closeLabel={closeLabel}
        footer={
          <div className="flex gap-2">
            <Button variant="secondary" fullWidth onClick={onClose}>
              {secondaryText}
            </Button>
            <Button
              variant={danger ? "danger" : "primary"}
              fullWidth
              onClick={onPrimary}
              disabled={primaryDisabled}
            >
              {primaryText}
            </Button>
          </div>
        }
      >
        {children}
      </BottomSheet>
    );
  }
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
          <Button variant="secondary" onClick={onClose}>
            {secondaryText}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            disabled={primaryDisabled}
            onClick={() => {
              if (!primaryDisabled) onPrimary();
            }}
          >
            {primaryText}
          </Button>
        </>
      }
    >
      {open ? children : null}
    </Dialog>
  );
};

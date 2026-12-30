import React, { useCallback, useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { DoubleArrowRight } from "@assets";
import { ActionConfirmationPopup, Button } from "@components";
import { useLabelledControl } from "@components/form-label";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

interface EntitySidePanelProps {
  isOpen: boolean;
  title: string;
  /** When true, closing prompts an "unsaved changes" confirmation. */
  dirty?: boolean;
  saveDisabled?: boolean;
  /** Shown as the Save button's tooltip while it is disabled — say WHY, not "invalid". */
  saveDisabledReason?: string;
  /**
   * Warning text for the unsaved-changes confirmation.
   *
   * A prop rather than a single shared string: three en.ts blocks (aiLab, tooltip, simulation)
   * already carry their own copy of this sentence, so consolidating them is a separate cleanup.
   * Passing it in lets each caller keep the string it already uses without this component picking a
   * winner.
   */
  unsavedChangesWarning?: string;
  /**
   * Hide the footer Save.
   *
   * For a panel whose action is not "save this form" — an upload that reports per-row results,
   * say, where the primary button belongs next to the thing it acts on and a second generic
   * Save in the footer would be a second way to fire the same request.
   */
  hideSave?: boolean;
  /**
   * Keep Save / Cancel pinned to the bottom of the panel while the content scrolls.
   *
   * Opt-in: on a phone a long form otherwise buries Save below the fold. It also pads for the
   * home-indicator safe area, and the two buttons share the row equally on a narrow screen.
   */
  stickyFooter?: boolean;
  onClose: () => void;
  /** Not required when `hideSave` is set — such a panel has no footer action to wire. */
  onSave?: () => void;
  children: React.ReactNode;
}

/**
 * Shared slide-over shell for admin create/edit forms.
 *
 * Promoted from AI Lab's LabSidePanel rather than copied. Mirrors TooltipSidePanel's look (overlay +
 * right panel + Save/Cancel footer) and guards against discarding unsaved edits.
 */
export const EntitySidePanel: React.FC<EntitySidePanelProps> = ({
  isOpen,
  title,
  dirty = false,
  saveDisabled = false,
  saveDisabledReason,
  unsavedChangesWarning,
  hideSave = false,
  stickyFooter = false,
  onClose,
  onSave,
  children,
}) => {
  const [showConfirm, setShowConfirm] = useState(false);

  const handleClose = useCallback(() => {
    if (dirty) {
      setShowConfirm(true);
    } else {
      onClose();
    }
  }, [dirty, onClose]);

  const confirmClose = useCallback(() => {
    setShowConfirm(false);
    onClose();
  }, [onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      <div className="flex-1 bg-black bg-opacity-50" onClick={handleClose} />
      <div className="w-full md:w-[50%] md:min-w-[700px] bg-white shadow-xl border-l-[1px] border-border-light flex flex-col">
        <div className="flex items-center justify-between p-4 md:p-6">
          <DsButton
            variant="ghost"
            onClick={handleClose}
            icon={<DoubleArrowRight width={14} height={14} />}
          >
            {title}
          </DsButton>
        </div>

        <div className="flex-1 min-h-0 px-4 md:px-10 pt-2 overflow-y-auto custom-scrollbar">
          <div className="space-y-4">{children}</div>

          <div
            className={
              stickyFooter
                ? "sticky bottom-0 z-10 -mx-4 md:-mx-10 mt-4 flex gap-3 justify-center border-t border-border-light bg-white px-4 md:px-10 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] [&>button]:flex-1 md:[&>button]:flex-none"
                : "flex gap-3 mt-8 pb-6 justify-center"
            }
            data-testid="entity-panel-footer"
          >
            {!hideSave && (
              <Button
                variant={ButtonVariant.PRIMARY}
                onClick={onSave}
                disabled={saveDisabled}
                title={saveDisabled ? saveDisabledReason : undefined}
              >
                {en.common.save}
              </Button>
            )}
            <Button variant={ButtonVariant.SECONDARY} onClick={handleClose}>
              {en.common.cancel}
            </Button>
          </div>
        </div>
      </div>

      <ActionConfirmationPopup
        isOpen={showConfirm}
        onClose={() => setShowConfirm(false)}
        title="Unsaved Changes"
        description={
          unsavedChangesWarning ?? "You have unsaved changes. Are you sure you want to close?"
        }
        primaryButton={{ label: "Close Anyway", onClick: confirmClose }}
        secondaryButton={{ label: "Keep Editing", onClick: () => setShowConfirm(false) }}
      />
    </div>
  );
};

/** Labelled field wrapper used inside the admin side panels. */
export const EntityField: React.FC<{
  label: string;
  required?: boolean;
  help?: string;
  children: React.ReactNode;
}> = ({ label, required, help, children }) => {
  const { htmlFor, control } = useLabelledControl(children);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm text-typography-900 font-primary">
        {label}
        {required && <span className="text-destructive-500 ml-1">*</span>}
      </label>
      {control}
      {help && <span className="text-xs text-typography-400">{help}</span>}
    </div>
  );
};

import React, { useEffect, useState } from "react";

import { Button, Dialog, Input, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { en } from "@constants";

/** The server's own limit (ally-be `HANDBOOK_ALIAS_MAX_LENGTH`). */
export const ALIAS_MAX_LENGTH = 80;

interface AliasDialogProps {
  /** The document being named, or null when closed. */
  target: { id: string; label: string; alias: string | null } | null;
  isWorking: boolean;
  failed: boolean;
  onSave: (alias: string | null) => void;
  onClose: () => void;
}

/**
 * An optional private alias for a document: a code only the team sees, to tell documents apart
 * without ever knowing their real titles. Empty clears it.
 */
export const AliasDialog: React.FC<AliasDialogProps> = ({
  target,
  isWorking,
  failed,
  onSave,
  onClose,
}) => {
  const copy = en.handbook.alias;
  const [value, setValue] = useState("");

  useEffect(() => {
    setValue(target?.alias ?? "");
  }, [target]);

  const title = copy.title(target?.label ?? "");

  return (
    <Dialog
      open={target !== null}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="secondary" type="button" onClick={onClose} size="sm">
            {copy.cancel}
          </Button>
          <Button type="submit" form="handbook-alias-form" disabled={isWorking} size="sm">
            {copy.save}
          </Button>
        </>
      }
    >
      <form
        id="handbook-alias-form"
        className="flex flex-col gap-4"
        data-testid="handbook-alias-dialog"
        onSubmit={event => {
          event.preventDefault();
          const cleaned = value.replace(/\s+/g, " ").trim();
          onSave(cleaned === "" ? null : cleaned);
        }}
      >
        <div className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-xs text-typography-600">
            {copy.field}
            <TooltipProvider>
              <Tooltip label={en.handbook.actions.aliasTip}>
                <Button
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon={<TooltipIcon />}
                  aria-label={en.handbook.actions.aliasTip}
                />
              </Tooltip>
            </TooltipProvider>
          </span>
          <Input
            id="handbook-alias-input"
            aria-label={copy.field}
            aria-describedby="handbook-alias-hint"
            value={value}
            maxLength={ALIAS_MAX_LENGTH}
            autoComplete="off"
            onChange={event => setValue(event.target.value)}
          />
          <span id="handbook-alias-hint" className="text-xs text-typography-600">
            {copy.hint}
          </span>
        </div>
        {failed && (
          <p role="alert" className="text-sm text-typography-900">
            {copy.failed}
          </p>
        )}
      </form>
    </Dialog>
  );
};

import React, { useEffect, useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { ComposedModal, ModalBody } from "@ally-ui-mono/ui-shared";
import { TooltipIcon } from "@assets";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextInput, Tooltip } from "@components/design-system-v2/adapters/Controls";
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
    <ComposedModal open={target !== null} onClose={onClose} size="sm" aria-label={title}>
      <ModalBody>
        <form
          className="flex flex-col gap-4"
          data-testid="handbook-alias-dialog"
          onSubmit={event => {
            event.preventDefault();
            const cleaned = value.replace(/\s+/g, " ").trim();
            onSave(cleaned === "" ? null : cleaned);
          }}
        >
          <h2 className="text-lg text-typography-900">{title}</h2>
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1 text-xs text-typography-600">
              {copy.field}
              <Tooltip label={en.handbook.actions.aliasTip} align="top">
                <DsButton
                  variant="ghost"
                  size="sm"
                  iconOnly
                  icon={<TooltipIcon />}
                  aria-label={en.handbook.actions.aliasTip}
                />
              </Tooltip>
            </span>
            <TextInput
              id="handbook-alias-input"
              labelText={copy.field}
              hideLabel
              value={value}
              maxLength={ALIAS_MAX_LENGTH}
              helperText={copy.hint}
              autoComplete="off"
              onChange={event => setValue(event.target.value)}
            />
          </div>
          {failed && (
            <p role="alert" className="text-sm text-typography-900">
              {copy.failed}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button kind="tertiary" type="button" onClick={onClose}>
              {copy.cancel}
            </Button>
            <Button kind="primary" type="submit" disabled={isWorking}>
              {copy.save}
            </Button>
          </div>
        </form>
      </ModalBody>
    </ComposedModal>
  );
};

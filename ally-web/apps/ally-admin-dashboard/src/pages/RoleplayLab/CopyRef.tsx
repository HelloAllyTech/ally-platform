import React from "react";

import { toast } from "sonner";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { en } from "@constants";

/** Copy text to the clipboard, with a toast either way. */
export const copyToClipboard = async (value: string): Promise<void> => {
  const t = en.roleplayLab;
  try {
    await navigator.clipboard.writeText(value);
    toast.success(t.copied);
  } catch {
    toast.error(t.copyFailed);
  }
};

/**
 * A roleplay code (`LAB-001`) or run reference (`LAB-001-R12`): the name staff use with Claude
 * Code. Shown in a monospace chip; a click copies it.
 */
export const CopyRef: React.FC<{ value: string; help: string }> = ({ value, help }) => {
  const t = en.roleplayLab;
  return (
    <TooltipProvider>
      <Tooltip label={help}>
        <DsButton
          variant="secondary"
          size="sm"
          aria-label={t.copy(value)}
          onClick={() => void copyToClipboard(value)}
        >
          {value}
        </DsButton>
      </Tooltip>
    </TooltipProvider>
  );
};

import React from "react";

import { toast } from "sonner";

import { Tooltip } from "@components/design-system-v2/adapters/Controls";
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
    <Tooltip description={help} align="bottom">
      <button
        type="button"
        aria-label={t.copy(value)}
        onClick={() => void copyToClipboard(value)}
        className="inline-flex cursor-pointer items-center rounded border border-border-light bg-gray-50 px-2 py-0.5 font-mono text-xs text-typography-900 hover:bg-gray-100"
      >
        {value}
      </button>
    </Tooltip>
  );
};

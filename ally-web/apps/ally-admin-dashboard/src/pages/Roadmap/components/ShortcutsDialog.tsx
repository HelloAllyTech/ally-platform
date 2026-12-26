import React from "react";

import { Dialog } from "@ally-ui-mono/design-system";
import { en } from "@constants";

interface ShortcutsDialogProps {
  open: boolean;
  onClose: () => void;
  /** To triage is open: its single keys join the list. */
  triage?: boolean;
}

/** "?" lists the Queue's keys (§4.10); in To triage, A / L / D / X / U join them (§4.6). */
export const ShortcutsDialog: React.FC<ShortcutsDialogProps> = ({ open, onClose, triage }) => {
  const copy = en.roadmapV2.shortcuts;
  const rows: [string, string][] = [
    ["J", copy.next],
    ["K", copy.previous],
    ["Enter", copy.open],
    ["Esc", copy.close],
    ["⌘K / Ctrl K", copy.quickOpen],
    ["?", copy.help],
  ];
  if (triage) {
    const t = en.roadmapV2.triage.shortcuts;
    rows.push(["L", t.lead], ["D", t.decline], ["U", t.undo]);
  }
  return (
    <Dialog
      open={open}
      size="sm"
      title={copy.title}
      onOpenChange={o => {
        if (!o) onClose();
      }}
    >
      <p className="mb-3 text-sm text-typography-secondary">{copy.intro}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {rows.map(([key, label]) => (
          <React.Fragment key={key}>
            <dt>
              <kbd className="rounded border border-border-light px-1.5 py-0.5 text-xs">{key}</kbd>
            </dt>
            <dd className="m-0 text-typography-primary">{label}</dd>
          </React.Fragment>
        ))}
      </dl>
    </Dialog>
  );
};

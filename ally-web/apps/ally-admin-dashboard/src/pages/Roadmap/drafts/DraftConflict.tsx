import React from "react";

import { Button } from "@components/design-system-v2/adapters/Button";
import { en } from "@constants";

interface DraftConflictProps {
  /** The words on this screen. */
  mine: string;
  /** The words the other tab saved. */
  other: string;
  onChoose: (choice: "mine" | "theirs") => void;
}

/**
 * Two tabs saved different words (US-09). Nothing is overwritten until the person chooses: both
 * versions are shown side by side and either can stay. Saving is paused meanwhile; this screen's
 * words are still safe on the device.
 */
export const DraftConflict: React.FC<DraftConflictProps> = ({ mine, other, onChoose }) => {
  const copy = en.roadmapV2.draft;
  const version = (label: string, text: string) => (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-xs font-semibold text-typography-secondary">{label}</span>
      <p className="m-0 max-h-40 overflow-y-auto whitespace-pre-wrap rounded bg-white p-2 text-sm text-typography-primary">
        {text || "—"}
      </p>
    </div>
  );
  return (
    <section
      role="alertdialog"
      aria-label={copy.conflictTitle}
      className="flex flex-col gap-3 bg-warning-50 px-4 py-3"
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="m-0 text-sm font-semibold text-typography-primary">{copy.conflictTitle}</h2>
        <p className="m-0 text-xs text-typography-secondary">{copy.conflictBody}</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        {version(copy.conflictThisScreen, mine)}
        {version(copy.conflictOther, other)}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" size="sm" onClick={() => onChoose("mine")}>
          {copy.conflictKeepMine}
        </Button>
        <Button kind="tertiary" size="sm" onClick={() => onChoose("theirs")}>
          {copy.conflictUseOther}
        </Button>
      </div>
    </section>
  );
};

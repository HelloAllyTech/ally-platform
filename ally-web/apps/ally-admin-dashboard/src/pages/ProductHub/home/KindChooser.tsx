import React from "react";

import type { HubKindChoice } from "@api/productHubFrontDoor";

import { captureCopy } from "./captureCopy";

const c = captureCopy.auto;

/**
 * 12-18 (owner): Home's one box was not sure what a message is, so it did nothing. One line and a
 * button per kind, most likely first (the first is the primary); a click sends the same words as
 * that kind. The words stay in the thread above, unchanged.
 */
export const KindChooser: React.FC<{
  choices: HubKindChoice[];
  busy?: boolean;
  onPick: (kind: HubKindChoice) => void;
}> = ({ choices, busy, onPick }) => (
  <div
    role="group"
    aria-label={c.unsure}
    data-testid="kind-chooser"
    className="flex flex-col gap-2"
  >
    <p className="m-0 text-sm text-typography-700">{c.unsure}</p>
    <div className="flex flex-wrap gap-2">
      {choices.map((kind, i) => (
        <button
          key={kind}
          type="button"
          disabled={busy}
          onClick={() => onPick(kind)}
          className={
            i === 0
              ? "min-h-9 border border-primary-500 bg-primary-500 px-3 text-sm text-white hover:bg-primary-600 disabled:opacity-50"
              : "min-h-9 border border-primary-500 bg-white px-3 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50"
          }
        >
          {c.choices[kind]}
        </button>
      ))}
    </div>
  </div>
);

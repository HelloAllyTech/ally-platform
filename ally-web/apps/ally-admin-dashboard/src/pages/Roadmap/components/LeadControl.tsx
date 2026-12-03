import React from "react";

import { en } from "@constants";
import type { RoadmapItemRow } from "@types";

import { leaderOf } from "./LeadChip";
import { TransferMenu, TransferPending } from "./TransferControls";

/**
 * Who leads the card, and every way to change that, in one place: the name, and beside it the ⋯
 * menu to claim it or hand it over (each a request its recipient accepts), with a request still
 * waiting said plainly underneath. It sits in the card's action strip, next to the stage menu, and
 * nowhere else on the row: the "Led by" tag and the ⋯ that used to sit apart are gone (2026-12-03).
 * Shown to whoever may set the stage by hand (Idea role and up); everyone else keeps the read-only
 * "Led by" tag.
 */
export const LeadControl: React.FC<{
  row: RoadmapItemRow;
  currentUserId?: number;
}> = ({ row, currentUserId }) => {
  const copy = en.roadmapV2.leadChip;
  const leader = leaderOf(row);
  const label =
    leader?.kind === "builder"
      ? copy.builder(leader.name)
      : leader?.kind === "planning"
        ? copy.planning(leader.name)
        : leader?.kind === "none"
          ? copy.none
          : copy.noLeadNeeded;
  const help =
    leader?.kind === "builder"
      ? copy.builderHelp
      : leader?.kind === "planning"
        ? copy.planningHelp
        : copy.noneHelp;
  return (
    <div className="flex flex-col items-end gap-1">
      <div
        role="group"
        aria-label={copy.controlLabel}
        title={help}
        className="inline-flex min-h-8 min-w-0 items-center gap-1 rounded border border-border-light bg-white pl-3 text-sm text-typography-primary"
      >
        <span className="min-w-0 max-w-[14rem] truncate">{label}</span>
        {/* Hand the card's lead over, or claim it: a request its recipient accepts. */}
        <TransferMenu
          subject="card"
          code={row.code}
          title={row.title}
          holderId={row.lead?.id ?? null}
          holderName={row.lead?.name}
          pending={row.pendingTransfer}
          currentUserId={currentUserId}
        />
      </div>
      <TransferPending pending={row.pendingTransfer} currentUserId={currentUserId} />
    </div>
  );
};

import React from "react";

import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapItemRow } from "@types";

import { ideaStageOf } from "../utils/copy";

export type Leader =
  | { kind: "builder"; name: string }
  | { kind: "planning"; name: string }
  | { kind: "none" }
  | null;

/**
 * Who leads an idea right now: its builder once one is assigned, else whoever holds the planning,
 * else nobody. Released and Not pursuing ideas without a builder say nothing (nobody needs to lead
 * them any more).
 */
export const leaderOf = (
  row: Pick<RoadmapItemRow, "lead" | "planningBy"> &
    Partial<Pick<RoadmapItemRow, "ideaStage" | "shownStage" | "statusParts">>,
): Leader => {
  if (row.lead?.name) return { kind: "builder", name: row.lead.name };
  if (row.planningBy?.name) return { kind: "planning", name: row.planningBy.name };
  const stage = row.ideaStage || row.shownStage ? ideaStageOf(row as RoadmapItemRow) : null;
  if (stage === "released" || stage === "not_pursuing" || stage === "rough_idea") return null;
  return { kind: "none" };
};

/** The lead, as one clear tag on a card: "Led by Arjun Rao", "Led by Ravi · planning", "No lead yet". */
export const LeadChip: React.FC<{
  row: Pick<RoadmapItemRow, "lead" | "planningBy"> &
    Partial<Pick<RoadmapItemRow, "ideaStage" | "shownStage" | "statusParts">>;
}> = ({ row }) => {
  const copy = en.roadmapV2.leadChip;
  const leader = leaderOf(row);
  if (!leader) return null;
  if (leader.kind === "none") {
    return (
      <Tag type="outline" size="sm" className="!m-0 shrink-0" title={copy.noneHelp}>
        {copy.none}
      </Tag>
    );
  }
  const builder = leader.kind === "builder";
  return (
    <Tag
      type={builder ? "blue" : "cool-gray"}
      size="sm"
      className="!m-0 max-w-[16rem] shrink-0 truncate"
      title={builder ? copy.builderHelp : copy.planningHelp}
    >
      {builder ? copy.builder(leader.name) : copy.planning(leader.name)}
    </Tag>
  );
};

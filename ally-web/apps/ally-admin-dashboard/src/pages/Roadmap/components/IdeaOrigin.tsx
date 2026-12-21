import React from "react";

import { useGetPmAgentIdeaCardQuery } from "@api";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import { ImpactLine } from "../../PmAgent/TrackingView";

const o = en.roadmapV2.origin;

/**
 * Where an idea came from, when it was not written by a person: a PM Agent or Debrief agent
 * chip, who accepted it (they are not its author), and for a PM Agent idea how it performed
 * once released. Renders nothing for an idea a person wrote.
 */
export const IdeaOrigin: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const fromPm = item.source === "pm_agent";
  const fromDebrief = item.source === "debrief";
  const { data } = useGetPmAgentIdeaCardQuery(item.code, {
    skip: !fromPm || item.shownStage !== "shipped",
  });
  if (!fromPm && !fromDebrief) return null;
  const impact = data?.card?.impact ?? null;
  return (
    <div className="flex flex-col gap-1" aria-label={o.sourceLabel}>
      <div className="flex flex-wrap items-center gap-2 text-sm text-typography-secondary">
        <Tag type="cyan" size="sm" className="!m-0">
          {fromPm ? o.pmAgent : o.debrief}
        </Tag>
        {item.acceptedBy?.name && <span>{o.acceptedBy(item.acceptedBy.name)}</span>}
      </div>
      {fromPm && item.shownStage === "shipped" && data?.card && (
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-typography-secondary">{o.impactTitle}</span>
          <ImpactLine impact={impact} />
        </div>
      )}
    </div>
  );
};

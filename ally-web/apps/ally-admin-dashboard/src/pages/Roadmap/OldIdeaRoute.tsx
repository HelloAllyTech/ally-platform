import React from "react";

import { Navigate, useParams } from "react-router-dom";

import { Skeleton } from "@ally-ui-mono/design-system";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";
import { hubTakesOverOldRoadmap, oldRoadmapClosed } from "@utils";

import { storedCode } from "../Opportunity/access/ideaCode";
import { useRoadmapAccess } from "../Opportunity/access/useRoadmapAccess";
import { hubPath } from "../ProductHub/hubRoutes";

/**
 * `/roadmap/i/:code` since the old Roadmap closed (2026-12-30): an idea that is on the Hub's Roadmap
 * opens there, under the same number. One that stayed behind (an old draft, an idea now a note), or
 * a failed lookup, still opens its old page, so no old link goes nowhere.
 */
export const OldIdeaRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { code: raw = "" } = useParams<{ code: string }>();
  const code = storedCode(raw) ?? raw;
  const { features } = useRoadmapAccess();
  const look = oldRoadmapClosed.on && !!code && hubTakesOverOldRoadmap(features);
  const { data, isLoading } = useGetHubOpportunityQuery(code, { skip: !look });
  if (look && isLoading) {
    return (
      <div className="p-6" aria-busy="true">
        <Skeleton lines={6} />
      </div>
    );
  }
  return look && data ? <Navigate to={hubPath.opportunity(code)} replace /> : <>{children}</>;
};

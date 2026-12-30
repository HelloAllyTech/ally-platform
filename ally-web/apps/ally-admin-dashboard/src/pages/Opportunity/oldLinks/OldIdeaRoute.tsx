import React from "react";

import { Navigate, useParams } from "react-router-dom";

import { Skeleton } from "@ally-ui-mono/design-system";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";
import { useUser } from "@hooks";
import { holdsProductHub } from "@utils";

import { OldIdeaPage } from "./OldIdeaPage";
import { RoadmapMovedNotice } from "./OldRoadmapRoutes";
import { hubPath } from "../../ProductHub/hubRoutes";
import { storedCode } from "../access/ideaCode";

/**
 * `/roadmap/i/:code` since the old Roadmap closed (2026-12-30): an idea that is on the Hub's Roadmap
 * opens there, under the same number. One that stayed behind opens a read-only page of what it said.
 */
export const OldIdeaRoute: React.FC = () => {
  const { code: raw = "" } = useParams<{ code: string }>();
  // `/roadmap/i/IDEA-0388` and an old `/roadmap/i/OPP-0388` are one idea.
  const code = storedCode(raw) ?? raw;
  const { features } = useUser();
  const inHub = holdsProductHub(features);
  const { data, isLoading } = useGetHubOpportunityQuery(code, { skip: !inHub || !code });
  if (!inHub) return <RoadmapMovedNotice />;
  if (isLoading)
    return (
      <div className="p-6" aria-busy="true">
        <Skeleton lines={6} />
      </div>
    );
  return data ? <Navigate to={hubPath.opportunity(code)} replace /> : <OldIdeaPage code={code} />;
};

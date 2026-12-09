import React, { useEffect } from "react";

import { Navigate, useSearchParams } from "react-router-dom";

import { useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { roadmapCopy as c } from "../copy";
import { HubRoadmapPage } from "../HubPages";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { linkButton } from "./OpportunityParts";
import { setListView } from "./RoadmapList";

/**
 * The old Roadmap address (`/product-hub/roadmap`, `?open=OPP-0142`). The Roadmap is now the left
 * panel's list, so this sets it to All Opportunities and opens the Opportunity the link named, or
 * the newest. With none yet, the empty page that was here before.
 */
export const RoadmapPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const [params] = useSearchParams();
  const { userId } = useHubSignedIn();
  useEffect(() => setListView(userId, "all"), [userId]);

  if (isLoading) return <p className="m-0 p-6 text-sm text-typography-700">{c.loading}</p>;
  if (isError) {
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{c.failed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {c.retry}
        </button>
      </div>
    );
  }
  const open = params.get("open") ?? data?.items[0]?.code;
  if (!open) return <HubRoadmapPage />;
  return <Navigate to={hubPath.opportunity(open)} replace />;
};

import React from "react";

import { useGetRoadmapMeRoleQuery } from "@api";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

import { RoadmapRoleContext, useRoadmapRole } from "./roadmapRoleContext";

interface RoadmapGateProps {
  children: React.ReactNode;
  /** Shown when the role read fails or the caller has no Roadmap role. */
  fallback: React.ReactNode;
}

/**
 * Roadmap access is the caller's Roadmap role, read from `GET /v1/roadmap/me/role`: a role other
 * than none renders the page, and a failed read or a role of none renders `fallback` (the app's
 * not-found page).
 */
export const RoadmapGate: React.FC<RoadmapGateProps> = ({ children, fallback }) => {
  const { data, isLoading, isError } = useGetRoadmapMeRoleQuery();
  if (isLoading) {
    return (
      <div className="p-6" aria-busy="true">
        <SkeletonText heading />
        <SkeletonText paragraph lineCount={6} />
      </div>
    );
  }
  if (isError || !data || data.role === "none") return <>{fallback}</>;
  return <RoadmapRoleContext.Provider value={data}>{children}</RoadmapRoleContext.Provider>;
};

export { useRoadmapRole };

/** For tests and stories: provide a role without the request. */
export const RoadmapRoleProvider = RoadmapRoleContext.Provider;

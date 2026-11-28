import React from "react";

import { SkeletonText } from "@ally-ui-mono/ui-shared";
import { useGetRoadmapMeRoleQuery } from "@api";
import { en } from "@constants";

import { RoadmapRoleContext, useRoadmapRole, useRoadmapRoleIfKnown } from "./roadmapRoleContext";

interface RoadmapGateProps {
  children: React.ReactNode;
  /** Shown when the flag is off or the caller has no Roadmap role. */
  fallback: React.ReactNode;
}

/** Shown to someone with Roadmap access while the flag is off: says so, instead of "not found". */
export const RoadmapOffNotice: React.FC = () => {
  const copy = en.roadmapV2Tools.off;
  return (
    <div className="mx-auto max-w-xl p-6" role="status">
      <h1 className="m-0 text-lg font-semibold text-typography-primary">{copy.title}</h1>
      <p className="m-0 pt-2 text-sm text-typography-600">{copy.body}</p>
    </div>
  );
};

/**
 * The server's `roadmap_v2` flag: every `/v1/roadmap/*` route answers 404 while it is off, and
 * `GET /v1/roadmap/me/role` succeeding is the flag check plus the caller's role in one request.
 * The app has no switch for it any more (US-44), but a server-side off must not look like a missing
 * page to someone who holds Roadmap access: a 404 on the role read renders `<RoadmapOffNotice />`,
 * and only other failures and a role of none render `fallback` (the app's not-found page).
 */
export const RoadmapGate: React.FC<RoadmapGateProps> = ({ children, fallback }) => {
  const { data, isLoading, isError, error } = useGetRoadmapMeRoleQuery();
  if (isLoading) {
    return (
      <div className="p-6" aria-busy="true">
        <SkeletonText heading />
        <SkeletonText paragraph lineCount={6} />
      </div>
    );
  }
  if (isError && (error as { status?: unknown } | undefined)?.status === 404) {
    return <RoadmapOffNotice />;
  }
  if (isError || !data || data.role === "none") return <>{fallback}</>;
  return <RoadmapRoleContext.Provider value={data}>{children}</RoadmapRoleContext.Provider>;
};

export { useRoadmapRole, useRoadmapRoleIfKnown };

/** For tests and stories: provide a role without the request. */
export const RoadmapRoleProvider = RoadmapRoleContext.Provider;

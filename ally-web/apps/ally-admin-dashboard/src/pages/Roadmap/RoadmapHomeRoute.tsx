import React from "react";

import { Navigate } from "react-router-dom";

import { en } from "@constants";
import { hubClosesOldRoadmap, oldRoadmapClosed } from "@utils";

import { useRoadmapAccess } from "../Opportunity/access/useRoadmapAccess";
import { hubPath } from "../ProductHub/hubRoutes";

/** For someone without the Hub: the old Roadmap moved, and who can let them in. */
export const RoadmapMovedNotice: React.FC = () => {
  const copy = en.roadmapV2Closed;
  return (
    <main className="flex flex-col gap-3 p-6" data-testid="old-roadmap-closed">
      <h1 className="m-0 text-xl font-semibold text-typography-900">{copy.title}</h1>
      <p className="m-0 max-w-prose text-base text-typography-900">{copy.body}</p>
      <p className="m-0 max-w-prose text-sm text-typography-700">{copy.next}</p>
    </main>
  );
};

/**
 * A page of the old Roadmap that closed (2026-12-30): the list, drafts, voting, measures, New idea
 * and the email's pick page. A Hub holder lands on the Hub page that replaces it (`to`); anyone else reads
 * that it moved. With `oldRoadmapClosed` off it is as it was from 12-28: closed to Hub holders only.
 */
export const RoadmapHomeRoute: React.FC<{ children: React.ReactNode; to?: string }> = ({
  children,
  to = hubPath.roadmap(),
}) => {
  const { features } = useRoadmapAccess();
  if (hubClosesOldRoadmap(features)) return <Navigate to={to} replace />;
  return oldRoadmapClosed.on ? <RoadmapMovedNotice /> : <>{children}</>;
};

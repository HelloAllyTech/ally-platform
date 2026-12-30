import React from "react";

import { Navigate } from "react-router-dom";

import { Permissions, ROUTES, en } from "@constants";
import { useUser } from "@hooks";
import { hubTakesOverOldRoadmap } from "@utils";

import { BugsTab } from "./areas/BugsTab";
import { InterviewsTab } from "./areas/InterviewsTab";
import { RoadmapAreaHeader } from "../Builder/roadmap/components/RoadmapAreaHeader";
import { RoadmapBottomBar } from "../Builder/roadmap/components/RoadmapBottomBar";
import { RoadmapFrame } from "../Builder/roadmap/RoadmapFrame";
import { canManageRoadmap } from "../Opportunity/access/access";
import { useRoadmapBreakpoint } from "../Opportunity/hooks/useRoadmapBreakpoint";

/** Roadmap → Bugs (§4.1): Bug Hunter's table, read-only and unchanged. */
export const RoadmapBugsPage: React.FC = () => {
  const phone = useRoadmapBreakpoint() === "phone";
  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <RoadmapAreaHeader phone={phone} current={en.roadmapV2.mobile.bugs} />
      <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-4 ${phone ? "pb-24" : ""}`}>
        <BugsTab />
      </div>
      {phone && <RoadmapBottomBar hidden={false} />}
    </div>
  );
};

/**
 * User Interviews, its own sidebar entry (D14): the existing `InterviewsTab`, unchanged inside.
 * Voting and managing keep the board's rules (the VOTE permission; manage = permission AND toggle).
 */
export const UserInterviewsPage: React.FC = () => {
  const { user, permissions, features } = useUser();
  const copy = en.roadmapV2Tools.interviews;
  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <header>
        <h1 className="m-0 text-xl font-semibold text-typography-900">{copy.title}</h1>
        <p className="m-0 mt-1 text-sm text-typography-600">{copy.intro}</p>
      </header>
      <InterviewsTab
        canVote={!!permissions?.includes(Permissions.VOTE_PRODUCT_ROADMAP)}
        canManage={canManageRoadmap(permissions, features)}
        currentUserId={user?.id}
      />
    </div>
  );
};

/**
 * `/user-interviews`: a Product Hub holder is sent to the Hub's Interviews, which shows the same
 * notes (chunk 10e). Everyone else gets the page exactly as before.
 */
export const UserInterviewsRoute: React.FC = () => {
  const { features } = useUser();
  if (hubTakesOverOldRoadmap(features)) {
    return <Navigate to={`${ROUTES.PRODUCT_HUB}/interviews`} replace />;
  }
  return (
    <RoadmapFrame>
      <UserInterviewsPage />
    </RoadmapFrame>
  );
};

/**
 * `/roadmap/bugs`: a Product Hub holder is sent to the Hub's Bugs, which lists the same bugs
 * (chunk 10l). Everyone else gets the old tab exactly as before. The route's own gate
 * (VIEW_PRODUCT_ROADMAP + PRODUCT_ROADMAP) runs first, so only people who pass it are redirected.
 */
export const RoadmapBugsRoute: React.FC = () => {
  const { features } = useUser();
  if (hubTakesOverOldRoadmap(features)) {
    return <Navigate to={`${ROUTES.PRODUCT_HUB}/bugs`} replace />;
  }
  return (
    <RoadmapFrame>
      <RoadmapBugsPage />
    </RoadmapFrame>
  );
};

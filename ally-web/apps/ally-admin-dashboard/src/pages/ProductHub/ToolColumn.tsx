import React, { Suspense, lazy } from "react";

import { Outlet } from "react-router-dom";

import { Spinner } from "@ally-ui-mono/design-system";

import { BugsList } from "./bugs/BugsList";
import { useHubBugs } from "./bugs/useHubBugs";
import { InterviewsList, useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { useHubStrategy } from "./strategy/access";
import { StrategyPane } from "./strategy/StrategyPane";
import { UpdatesList } from "./updates/UpdatesList";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

// The Manual's tree (chunk 10j) brings the old Manual's components: loaded only on Manual pages.
const ManualPane = lazy(() =>
  import("./manual/ManualPane").then(module => ({ default: module.ManualPane })),
);

const loading = (
  <div className="flex-1 px-[18px] py-3">
    <Spinner label="Loading" />
  </div>
);

export type Tool = "interviews" | "manual" | "updates" | "bugs" | "strategy" | "pmAgent";

/**
 * A tool's own list beside its pages (canvas "Revamp · act first": the left panel is the same
 * everywhere, so Interviews, Manual, Updates, Strategy and Bugs keep their lists in the page). On a phone
 * (and on a tablet, where the column would squeeze the page) the list is the tool's front page
 * instead, so the column shows from lg up.
 */
export const ToolColumn: React.FC<{ tool: Tool }> = ({ tool }) => {
  const interviews = useCanSeeInterviews();
  const manual = useManualAccess().see;
  const updates = useCanSeeUpdates().allowed;
  const bugs = useHubBugs().allowed;
  const strategy = useHubStrategy().see;
  let list: React.ReactNode = null;
  if (tool === "interviews" && interviews) list = <InterviewsList />;
  else if (tool === "updates" && updates) list = <UpdatesList />;
  else if (tool === "bugs" && bugs) list = <BugsList />;
  else if (tool === "strategy" && strategy) list = <StrategyPane />;
  else if (tool === "manual" && manual) {
    list = (
      <WithRoadmapRole>
        <Suspense fallback={loading}>
          <ManualPane />
        </Suspense>
      </WithRoadmapRole>
    );
  }
  return (
    <div className="flex h-full min-h-0" data-testid={`hub-tool-${tool}`}>
      {list && (
        <div
          className="hidden min-h-0 w-[300px] shrink-0 flex-col border-0 border-r border-solid border-border-light bg-white lg:flex"
          data-testid="hub-tool-list"
        >
          {list}
        </div>
      )}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </div>
    </div>
  );
};

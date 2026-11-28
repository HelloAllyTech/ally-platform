import React from "react";

import { PmAgentFeed } from "../PmAgent";

/**
 * Suggested drafts: the PM Agent's cards, as a page of the Roadmap (US-41). The frame draws the
 * same top menu above it with the Suggested drafts tab selected, and the agent's own Review,
 * Tracking and Agent views sit underneath. What each role may do there is decided inside.
 */
export const RoadmapSuggestedPage: React.FC = () => (
  <div className="h-full overflow-auto">
    <PmAgentFeed />
  </div>
);

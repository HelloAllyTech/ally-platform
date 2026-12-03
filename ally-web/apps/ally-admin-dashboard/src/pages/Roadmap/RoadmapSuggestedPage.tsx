import React from "react";

import { PmAgentFeed } from "../PmAgent";

/**
 * The PM Agent's page in the Roadmap (US-41), opened from the ⋯ More menu: its questions, filings
 * that stopped and need a person, tracking of what it filed, and its settings. Its suggestions are
 * filed straight into To build (as Drafted ideas marked "PM Agent"), so they are not reviewed here.
 * The route keeps its old path (`/roadmap/suggested`) so existing links and notices still open it.
 */
export const RoadmapSuggestedPage: React.FC = () => (
  <div className="h-full overflow-auto">
    <PmAgentFeed />
  </div>
);

import React from "react";

import { PmAgentFeed } from "@pages/PmAgent";

/**
 * The PM Agent in the Hub (owner, 2026-12-20): the page that was the Roadmap's Suggested tab, its
 * questions, filings that stopped, tracking and settings, unchanged. Its questions and ideas to
 * file are also answered in Decisions.
 */
export const HubPmAgentPage: React.FC = () => (
  <div data-testid="hub-pm-agent" className="h-full overflow-auto">
    <PmAgentFeed />
  </div>
);

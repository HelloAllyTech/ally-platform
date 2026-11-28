import React from "react";

import { Navigate, useLocation } from "react-router-dom";

import { ROUTES } from "@constants";

/**
 * `/pm-agent` (the PM Agent's old sidebar page): Suggested drafts inside the Roadmap, with the
 * query and hash kept so a link to Tracking (`?view=tracking`) or a card still lands there.
 */
export const PmAgentRedirect: React.FC = () => {
  const { search, hash } = useLocation();
  return <Navigate to={`${ROUTES.ROADMAP_SUGGESTED}${search}${hash}`} replace />;
};

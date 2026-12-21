import React from "react";

import { Navigate, useLocation } from "react-router-dom";

import { FeatureToggleKey } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils";

import { RoadmapSuggestedPage } from "./RoadmapSuggestedPage";
import { hubPath } from "../ProductHub/hubRoutes";

/**
 * `/roadmap/suggested`: the PM Agent moved into the Product Hub (owner, 2026-12-20), so a Hub
 * holder lands there, with the query and hash kept so a link to Tracking or a card still opens it.
 * Everyone else gets the page exactly as before. Not held back by `oldRoadmapTakeover`: the
 * Strategy Agent and PM Agent moved together, with their questions already in Decisions.
 */
export const RoadmapSuggestedRoute: React.FC = () => {
  const { features } = useUser();
  const { search, hash } = useLocation();
  if (hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB))
    return <Navigate to={`${hubPath.pmAgent()}${search}${hash}`} replace />;
  return <RoadmapSuggestedPage />;
};

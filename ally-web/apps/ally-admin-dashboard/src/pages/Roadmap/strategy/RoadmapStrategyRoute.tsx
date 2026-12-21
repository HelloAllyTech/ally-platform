import React from "react";

import { Navigate, useLocation } from "react-router-dom";

import { FeatureToggleKey } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils";

import { RoadmapStrategyPage } from "./RoadmapStrategyPage";
import { hubPath } from "../../ProductHub/hubRoutes";

/**
 * `/roadmap/strategy`: the Strategy Agent moved into the Product Hub (owner, 2026-12-20), so a Hub
 * holder lands there (the query and hash kept, so `?view=` still picks a view). Its questions are
 * answered in Decisions and nowhere else. Everyone else gets the page exactly as before. Unlike
 * the page takeovers (`hubTakesOverOldRoadmap`), this is not held back while the Hub is tested.
 */
export const RoadmapStrategyRoute: React.FC = () => {
  const { features } = useUser();
  const { search, hash } = useLocation();
  if (hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB))
    return <Navigate to={`${hubPath.strategy()}${search}${hash}`} replace />;
  return <RoadmapStrategyPage />;
};

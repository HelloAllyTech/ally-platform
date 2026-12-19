import React from "react";

import { FeatureToggleKey } from "@constants";
import { useUser } from "@hooks";
import { hasFeature } from "@utils";

import { RoadmapStrategyPage } from "./RoadmapStrategyPage";

/**
 * `/roadmap/strategy`: for a Product Hub holder the Questions view only points to Decisions, where
 * Strategy's questions are answered and nowhere else (owner, 2026-12-19). Everyone else gets the
 * page exactly as before. Unlike the page takeovers (`hubTakesOverOldRoadmap`), this is not held
 * back while the Hub is tested: one place to answer is the point.
 */
export const RoadmapStrategyRoute: React.FC = () => {
  const { features } = useUser();
  return (
    <RoadmapStrategyPage
      questionsInDecisions={hasFeature([...(features ?? [])], FeatureToggleKey.PRODUCT_HUB)}
    />
  );
};

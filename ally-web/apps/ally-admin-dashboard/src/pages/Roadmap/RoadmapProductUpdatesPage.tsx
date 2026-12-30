import React from "react";

import { Navigate } from "react-router-dom";

import { ROUTES } from "@constants";
import { useUser } from "@hooks";
import { hubTakesOverOldRoadmap } from "@utils";

import { RoadmapFrame } from "../Builder/roadmap/RoadmapFrame";
import { RoadmapGate } from "../Opportunity/access/RoadmapGate";
import { ProductUpdates } from "../ProductUpdates/ProductUpdates";

/**
 * Product updates, as a page of the Roadmap: the frame draws the same sub navigation above it, with
 * the Updates tab selected, and the existing page sits underneath.
 */
const RoadmapProductUpdatesPage: React.FC = () => (
  <div className="h-full overflow-auto p-4 md:p-6">
    <ProductUpdates />
  </div>
);

/**
 * `/product-updates`, inside the route's EDIT_BLOG and `product_updates` gates: a Product Hub holder
 * is sent to the Hub's Updates, which shows the same updates (chunk 10k). Everyone else gets the
 * page exactly as before: in the Roadmap's frame with a Roadmap role, the page alone without one.
 */
export const ProductUpdatesRoute: React.FC = () => {
  const { features } = useUser();
  if (hubTakesOverOldRoadmap(features)) {
    return <Navigate to={`${ROUTES.PRODUCT_HUB}/updates`} replace />;
  }
  return (
    <RoadmapGate fallback={<RoadmapProductUpdatesPage />}>
      <RoadmapFrame>
        <RoadmapProductUpdatesPage />
      </RoadmapFrame>
    </RoadmapGate>
  );
};

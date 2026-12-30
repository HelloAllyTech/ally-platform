import React from "react";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import { hasFeature, hasPermissions, hubClosesOldRoadmap } from "@utils";

import { hubCopy } from "./copy";
import { HubEmptyPage } from "./HubEmptyPage";

const e = hubCopy.empty;

export const HubRoadmapPage: React.FC = () => {
  const { permissions, features } = useRoadmapAccess();
  // Offer the old Roadmap only to someone who can open it.
  const canOpenOld =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP) &&
    !hubClosesOldRoadmap(features);
  return (
    <HubEmptyPage
      testId="product-hub-roadmap"
      title={e.roadmap.title}
      what={e.roadmap.what}
      now={e.roadmap.now}
      action={canOpenOld ? { label: e.roadmap.action, to: ROUTES.ROADMAP } : undefined}
    />
  );
};

import React from "react";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { hubCopy } from "./copy";
import { HubEmptyPage } from "./HubEmptyPage";
import { hubPath } from "./hubRoutes";

const e = hubCopy.empty;

export const HubHomePage: React.FC = () => (
  <HubEmptyPage
    testId="product-hub-home"
    title={e.home.title}
    what={e.home.what}
    now={e.home.now}
    action={{ label: e.home.action, to: hubPath.settings() }}
  />
);

export const HubNeedsYouPage: React.FC = () => (
  <HubEmptyPage
    testId="product-hub-needs-you"
    title={e.needsYou.title}
    what={e.needsYou.what}
    now={e.needsYou.now}
  />
);

export const HubRoadmapPage: React.FC = () => {
  const { permissions, features } = useRoadmapAccess();
  // Offer the old Roadmap only to someone who can open it.
  const canOpenOld =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);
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

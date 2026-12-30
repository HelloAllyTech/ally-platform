import React from "react";

import { useGetRoadmapMeRoleQuery } from "@api";
import { FeatureToggleKey, Permissions } from "@constants";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

/**
 * Who sees the Manual in the Hub (chunk 10j): whoever could open `/roadmap/manual` today, that is
 * the Roadmap's view permission and the `product_manual` toggle (the Hub itself is behind
 * `product_hub`), plus a Roadmap role (`WithRoadmapRole`, the old route's RoadmapGate).
 */
export const canSeeManual = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL);

/** Manual settings: the old drawer's gate, `product_roadmap_manage` (ally-be's admin routes). */
export const canManageManual = (permissions: string[], features: string[]): boolean =>
  canSeeManual(permissions, features) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP_MANAGE);

export const useManualAccess = (): { see: boolean; manage: boolean; known: boolean } => {
  const { permissions, features } = useRoadmapAccess();
  return {
    see: canSeeManual(permissions, features),
    manage: canManageManual(permissions, features),
    // The store is filled one render after the page first draws (PrivateLayout copies its reads
    // in an effect), so for that render everything reads "no". Inside the Hub the list always holds
    // `product_hub` once it has arrived: an empty list means "not read yet", not "no access".
    known: features.length > 0,
  };
};

/**
 * Renders its children only for someone with a Roadmap role (`GET /v1/roadmap/me/role`), the same
 * read the old route's RoadmapGate makes; anything else (still loading, failed, none) renders
 * `fallback`.
 */
export const WithRoadmapRole: React.FC<{
  children: React.ReactNode;
  fallback?: React.ReactNode;
}> = ({ children, fallback = null }) => {
  const { data } = useGetRoadmapMeRoleQuery();
  return <>{data && data.role !== "none" ? children : fallback}</>;
};

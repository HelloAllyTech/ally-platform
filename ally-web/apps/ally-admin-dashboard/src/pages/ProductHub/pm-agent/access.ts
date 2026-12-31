import { useGetRoadmapMeRoleQuery } from "@api";
import { FeatureToggleKey, Permissions } from "@constants";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

/**
 * Who sees the PM Agent in the Hub: whoever could open `/roadmap/suggested` (its Roadmap view
 * permission, the `pm_agent` and `product_roadmap` toggles, and a Roadmap role, the old route's
 * RoadmapGate). The Hub itself is behind `product_hub`.
 */
export const canSeePmAgent = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
  hasFeature(features, FeatureToggleKey.PM_AGENT) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

export const useHubPmAgent = (): { see: boolean; known: boolean } => {
  const { permissions, features } = useRoadmapAccess();
  const gated = canSeePmAgent(permissions, features);
  const role = useGetRoadmapMeRoleQuery(undefined, { skip: !gated });
  const hasRole = !!role.data && role.data.role !== "none";
  return {
    see: gated && hasRole,
    // An empty feature list means "not read yet" inside the Hub (see manual/access.tsx).
    known: features.length > 0 && (!gated || !role.isLoading || role.isError),
  };
};

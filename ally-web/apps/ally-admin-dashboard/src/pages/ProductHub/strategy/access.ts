import { useSearchParams } from "react-router-dom";

import { useGetRoadmapMeRoleQuery, useGetStrategyAgentMeQuery } from "@api";
import { FeatureToggleKey, Permissions } from "@constants";
import { useRoadmapAccess } from "@pages/Opportunity/access/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

/** The old Strategy page's polling interval, repeated so the panel doesn't load that page. */
export const HUB_STRATEGY_POLL_MS = 30_000;

/**
 * Who sees Strategy in the Hub (11 Dec): whoever could open `/roadmap/strategy` today, that is the
 * Roadmap's view permission and the `product_roadmap` toggle, plus a Roadmap role (the old route's
 * RoadmapGate). The Hub itself is behind `product_hub`.
 */
export const canSeeStrategy = (permissions: string[], features: string[]): boolean =>
  hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
  hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

export type HubStrategyView = "questions" | "strategy" | "plan" | "targets" | "goals" | "settings";

/**
 * The views someone gets, in the panel's order. The strategy's owner (`GET /strategy-agent/me`)
 * gets the old page's four; Goals is for the Roadmap's owner role, who edits goals on the old
 * Settings page today. Everyone else reads the strategy
 * and the plan the Hub agent goes by (01-01).
 */
export const strategyViewsFor = (isOwner: boolean, roadmapOwner: boolean): HubStrategyView[] => [
  ...(isOwner ? (["questions"] as const) : []),
  "strategy",
  "plan",
  ...(isOwner ? (["targets"] as const) : []),
  ...(roadmapOwner ? (["goals"] as const) : []),
  ...(isOwner ? (["settings"] as const) : []),
];

export interface HubStrategyAccess {
  /** The toggle, the permission and a Roadmap role. */
  see: boolean;
  /** False until the permissions, the Roadmap role and the strategy owner have been read. */
  known: boolean;
  isOwner: boolean;
  views: HubStrategyView[];
}

export const useHubStrategy = (): HubStrategyAccess => {
  const { permissions, features } = useRoadmapAccess();
  const gated = canSeeStrategy(permissions, features);
  const role = useGetRoadmapMeRoleQuery(undefined, { skip: !gated });
  const me = useGetStrategyAgentMeQuery(undefined, { skip: !gated });
  const hasRole = !!role.data && role.data.role !== "none";
  const isOwner = Boolean(me.data?.isOwner);
  return {
    see: gated && hasRole,
    // An empty feature list means "not read yet" inside the Hub (see manual/access.tsx).
    known: features.length > 0 && (!gated || ((!role.isLoading || role.isError) && !me.isLoading)),
    isOwner,
    views: strategyViewsFor(isOwner, role.data?.role === "owner"),
  };
};

/** The view in `?view=`, or the first one this person has. */
export const useStrategyView = (views: HubStrategyView[]): HubStrategyView => {
  const [params] = useSearchParams();
  const requested = params.get("view");
  return (views as string[]).includes(requested ?? "") ? (requested as HubStrategyView) : views[0];
};

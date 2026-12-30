import React from "react";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions, oldRoadmapClosed } from "@utils";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { useHubPmAgent } from "./pm-agent/access";
import { useHubStrategy } from "./strategy/access";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

/**
 * The old Roadmap's tools the person can open today, for the Tools menu during the transition: since it
 * closed (12-30), Builder's pages and settings, for whoever runs the Hub's Settings, until they move.
 * User Interviews, Bugs, the Product Manual and Strategy are not among them: they are in the Hub's own
 * panel (chunks 10e, 10l, 10j).
 */
export const hubToolLinks = (
  permissions: string[],
  features: string[],
): { key: string; label: string; to: string }[] => {
  const roadmap =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_HUB_SETTINGS);
  if (!roadmap) return [];
  const t = hubCopy.tools;
  if (oldRoadmapClosed.on) return [{ key: "builder", label: t.builder, to: ROUTES.ROADMAP_AGENT }];
  // Strategy is in the Hub's own panel since 11 Dec; the old Roadmap still has it under its tabs.
  return [{ key: "roadmap", label: t.oldRoadmap, to: ROUTES.ROADMAP }];
};

/** One tool: since 12-15 a Settings tab (`settings/SettingsTabs.tsx`), before that a Tools menu entry. */
export interface HubToolLink {
  key: string;
  label: string;
  about: string;
  to: string;
  /** Opens outside the Hub (the old Roadmap). */
  leaves: boolean;
  /** The Manual also needs a Roadmap role, read from the server when the menu draws. */
  needsRole?: boolean;
  /** How many wait on me there (Bugs). */
  waiting?: number;
}

/**
 * Every tool the person can open, in the board's order: Strategy, Bugs, Interviews, Manual, Updates,
 * Builder. Each keeps the gate it had as a panel item.
 */
export const useToolLinks = (): HubToolLink[] => {
  const { permissions, features } = useRoadmapAccess();
  const old = hubToolLinks(permissions, features);
  const strategy = useHubStrategy().see;
  const pmAgent = useHubPmAgent().see;
  const interviews = useCanSeeInterviews();
  const manual = useManualAccess().see;
  const updates = useCanSeeUpdates().allowed;
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const t = hubCopy.tools;
  const links: (HubToolLink | false)[] = [
    strategy && {
      key: "strategy",
      label: t.strategy,
      about: t.about.strategy,
      to: hubPath.strategy(),
      leaves: false,
    },
    // 12-30 (owner): the menu is Ideas, Decisions, Roadmap and Settings; Bugs is one of the tools.
    bugs && {
      key: "bugs",
      label: t.bugs,
      about: t.about.bugs,
      to: hubPath.bugs(),
      leaves: false,
      waiting: bugsWaiting,
    },
    pmAgent && {
      key: "pm-agent",
      label: t.pmAgent,
      about: t.about.pmAgent,
      to: hubPath.pmAgent(),
      leaves: false,
    },
    interviews && {
      key: "interviews",
      label: t.interviews,
      about: t.about.interviews,
      to: hubPath.interviews(),
      leaves: false,
    },
    manual && {
      key: "manual",
      label: t.manual,
      about: t.about.manual,
      to: hubPath.manual(),
      leaves: false,
      needsRole: true,
    },
    updates && {
      key: "updates",
      label: t.updates,
      about: t.about.updates,
      to: hubPath.updates(),
      leaves: false,
    },
    ...old.map(link => ({
      ...link,
      about: oldRoadmapClosed.on ? t.about.builder : t.about.roadmap,
      leaves: true,
    })),
  ];
  return links.filter((l): l is HubToolLink => !!l);
};

/** Draws `node` only for someone with a Roadmap role when the tool needs one. */
export const withToolGate = (link: HubToolLink, node: React.ReactNode) =>
  link.needsRole ? <WithRoadmapRole key={link.key}>{node}</WithRoadmapRole> : node;

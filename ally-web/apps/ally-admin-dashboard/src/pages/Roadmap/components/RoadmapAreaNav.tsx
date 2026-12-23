import React, { useState } from "react";

import { ThreeDot } from "@icons";
import { createPortal } from "react-dom";
import { NavLink, useNavigate } from "react-router-dom";

import { OverflowMenuItem } from "@ally-ui-mono/ui-shared";
import { OverflowMenu } from "@components/design-system-v2/adapters/Controls";
import { FeatureToggleKey, ROUTES, en } from "@constants";
import type { RoadmapRole } from "@types";
import { hasFeature, hubHoldsAgents, hubTakesOverOldRoadmap } from "@utils";

import { requestShortcuts } from "../RoadmapFrame";
import { MyBugReportsModal } from "./MyBugReportsModal";
import { useRoadmapAccess } from "../hooks/useRoadmapAccess";
import { copy as strategyCopy } from "../strategy/copy";
import { canSeeAgent, canSeeMeasures, canSeeSettings } from "../utils/redirects";

export type RoleTabKey = "agent" | "settings" | "measures";

/** The tabs past Queue · My drafts · Bugs, for the roles that have them (§4.1, §4.15; P8). */
export const roleTabsFor = (role: RoadmapRole): { key: RoleTabKey; to: string }[] => [
  ...(canSeeAgent(role) ? [{ key: "agent" as const, to: ROUTES.ROADMAP_AGENT }] : []),
  ...(canSeeSettings(role) ? [{ key: "settings" as const, to: ROUTES.ROADMAP_SETTINGS }] : []),
  ...(canSeeMeasures(role) ? [{ key: "measures" as const, to: ROUTES.ROADMAP_MEASURES }] : []),
];

/** A tab's label. Measures' copy lives in its own block (P8). */
export const tabLabel = (key: RoleTabKey): string =>
  key === "measures" ? en.roadmapV2Measures.tab : en.roadmapV2Tools.tabs[key];

/** Agent (Builders, Owners), Settings and Measures (Owners), as links in the Roadmap's tab row. */
export const RoadmapRoleTabs: React.FC<{ role: RoadmapRole }> = ({ role }) => {
  return (
    <>
      {roleTabsFor(role).map(tab => (
        <NavLink
          key={tab.key}
          to={tab.to}
          className={({ isActive }) =>
            isActive ? "font-semibold text-typography-900" : "text-typography-600 hover:underline"
          }
        >
          {tabLabel(tab.key)}
        </NavLink>
      ))}
    </>
  );
};

/**
 * The Roadmap's one "more" menu, the last item of the top tabs: Agent, Settings and Measures
 * (whichever the role has) as sub-options, the PM Agent's page (for its toggle's holders), User
 * Interviews (moved here from the tab row, 2026-12-03), then Keyboard shortcuts (on the Queue, where
 * they apply) (§4.15), then Your bug reports (a modal, portalled to <body> so the side nav cannot
 * paint over it). Core concepts is no longer here: it is a link in the Product Manual's toolbar.
 * One icon, so the tab row is the same on every page.
 */
export const RoadmapMoreMenu: React.FC<{
  role: RoadmapRole;
  /** The page from this menu that is open, if any, to tick it. */
  active?: RoleTabKey | "suggested" | "interviews";
  showShortcuts?: boolean;
}> = ({ role, active, showShortcuts = false }) => {
  const copy = en.roadmapV2Tools.help;
  const navigate = useNavigate();
  const { features } = useRoadmapAccess();
  // The PM Agent is in the Hub for a Product Hub holder (2026-12-20).
  const canSeePmAgent =
    hasFeature(features, FeatureToggleKey.PM_AGENT) && !hubHoldsAgents(features);
  // A Product Hub holder finds User Interviews in the Hub (chunk 10e); nobody else sees a change.
  const interviewsInHub = hubTakesOverOldRoadmap(features);
  const label = en.roadmapV2Tools.tabs.moreTitle;
  const [isMyReportsOpen, setIsMyReportsOpen] = useState(false);
  return (
    <>
      <OverflowMenu
        aria-label={label}
        iconDescription={label}
        flipped
        menuOptionsClass="!z-[9100] !w-72 [&_.cds--overflow-menu-options\_\_btn]:!max-w-none"
        renderIcon={() => <ThreeDot size={16} aria-hidden />}
        className="!h-8 !w-8"
      >
        {roleTabsFor(role).map(tab => (
          <OverflowMenuItem
            key={tab.key}
            itemText={`${active === tab.key ? "✓ " : ""}${tabLabel(tab.key)}`}
            onClick={() => navigate(tab.to)}
          />
        ))}
        {canSeePmAgent && (
          <OverflowMenuItem
            itemText={`${active === "suggested" ? "✓ " : ""}${en.pmAgent.tabLabel}`}
            onClick={() => navigate(ROUTES.ROADMAP_SUGGESTED)}
          />
        )}
        {!interviewsInHub && (
          <OverflowMenuItem
            itemText={`${active === "interviews" ? "✓ " : ""}${en.nav.items.userInterviews}`}
            onClick={() => navigate(ROUTES.USER_INTERVIEWS)}
          />
        )}
        {showShortcuts && <OverflowMenuItem itemText={copy.shortcuts} onClick={requestShortcuts} />}
        <OverflowMenuItem
          itemText={en.roadmapV2.newIdea.myBugReports}
          hasDivider
          onClick={() => setIsMyReportsOpen(true)}
        />
      </OverflowMenu>
      {isMyReportsOpen &&
        createPortal(
          <MyBugReportsModal open onClose={() => setIsMyReportsOpen(false)} />,
          document.body,
        )}
    </>
  );
};

/** Agent and Settings on a phone: the bottom bar's ⋯ opens these (§4.17). */
export const MoreSheetContent: React.FC<{ role: RoadmapRole; onNavigate: () => void }> = ({
  role,
  onNavigate,
}) => {
  const copy = en.roadmapV2Tools;
  const { features } = useRoadmapAccess();
  // The Product Manual and Strategy have no room in the phone's bottom bar: they live here, before
  // the role tabs.
  const tabs = [
    ...(hasFeature(features, FeatureToggleKey.PM_AGENT) && !hubHoldsAgents(features)
      ? [{ key: "suggested", to: ROUTES.ROADMAP_SUGGESTED, label: en.pmAgent.tabLabel }]
      : []),
    // In the Hub instead for a Product Hub holder (chunk 10e).
    ...(hubTakesOverOldRoadmap(features)
      ? []
      : [{ key: "interviews", to: ROUTES.USER_INTERVIEWS, label: en.nav.items.userInterviews }]),
    // The Product Manual is in the Hub instead for a Product Hub holder (chunk 10j).
    ...(hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL) && !hubTakesOverOldRoadmap(features)
      ? [{ key: "manual", to: ROUTES.ROADMAP_MANUAL, label: en.productManual.tab }]
      : []),
    // Strategy is in the Hub instead for a Product Hub holder (2026-12-20).
    ...(hubHoldsAgents(features)
      ? []
      : [{ key: "strategy", to: ROUTES.ROADMAP_STRATEGY, label: strategyCopy.tabLabel }]),
    ...roleTabsFor(role).map(tab => ({ ...tab, label: tabLabel(tab.key) })),
  ];
  return (
    <div className="flex flex-col gap-4">
      {tabs.length > 0 && (
        <nav aria-label={copy.tabs.moreTitle} className="flex flex-col gap-2">
          {tabs.map(tab => (
            <NavLink
              key={tab.key}
              to={tab.to}
              onClick={onNavigate}
              className="flex min-h-12 items-center rounded border border-border-light px-4 text-base text-typography-900"
            >
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
};

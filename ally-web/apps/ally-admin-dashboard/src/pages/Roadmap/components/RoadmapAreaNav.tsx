import React from "react";

import { ThreeDot } from "@icons";
import { NavLink, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { CarbonToggle, OverflowMenu, OverflowMenuItem } from "@ally-ui-mono/ui-shared";
import { useGetRoadmapPreferencesQuery, useSetRoadmapPreferencesMutation } from "@api";
import { FeatureToggleKey, ROUTES, en } from "@constants";
import type { RoadmapRole } from "@types";
import { hasFeature } from "@utils";

import { requestShortcuts, useRoadmapFrame } from "../RoadmapFrame";
import { CONCEPTS_WIKI_URL, ConceptsButton } from "./ConceptsLink";
import { useRoadmapAccess } from "../hooks/useRoadmapAccess";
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
 * "Your ideas this week" by email (§4.14, §5.7b). Off until turned on; any Roadmap role (Idea and
 * up) may turn it on, so it lives with the person, not in the Owner's Settings.
 */
export const DigestToggle: React.FC<{ id?: string }> = ({ id = "roadmap-weekly-digest" }) => {
  const copy = en.roadmapV2Tools.help;
  const { data, isError } = useGetRoadmapPreferencesQuery();
  const [save, { isLoading }] = useSetRoadmapPreferencesMutation();
  if (isError) return null;
  return (
    <div className="flex flex-col gap-1">
      <CarbonToggle
        id={id}
        size="sm"
        labelText={copy.digest}
        labelA=""
        labelB=""
        toggled={!!data?.weeklyDigest}
        disabled={!data || isLoading}
        onToggle={(on: boolean) => {
          save({ weeklyDigest: on })
            .unwrap()
            .then(() => toast.success(on ? copy.digestOn : copy.digestOff))
            .catch(() => toast.error(copy.digestFailed));
        }}
      />
      <p className="m-0 text-xs text-typography-600">{copy.digestHelp}</p>
    </div>
  );
};

/**
 * The Roadmap's one "more" menu, the last item of the top tabs: Agent, Settings and Measures
 * (whichever the role has) as sub-options, then Keyboard shortcuts (on the Queue, where they apply),
 * What moved, and the weekly email (§4.15). One icon, so the tab row is the same on every page.
 */
export const RoadmapMoreMenu: React.FC<{
  role: RoadmapRole;
  /** The role tab the page is on, if any, to tick it. */
  active?: RoleTabKey;
  showShortcuts?: boolean;
}> = ({ role, active, showShortcuts = false }) => {
  const copy = en.roadmapV2Tools.help;
  const navigate = useNavigate();
  const { openWhatMoved } = useRoadmapFrame();
  const { data } = useGetRoadmapPreferencesQuery();
  const [save] = useSetRoadmapPreferencesMutation();
  const on = !!data?.weeklyDigest;
  const label = en.roadmapV2Tools.tabs.moreTitle;
  return (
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
      {showShortcuts && <OverflowMenuItem itemText={copy.shortcuts} onClick={requestShortcuts} />}
      <OverflowMenuItem itemText={copy.whatMoved} onClick={openWhatMoved} />
      {data && (
        <OverflowMenuItem
          itemText={`${on ? "✓ " : ""}${copy.digest}`}
          onClick={() => {
            save({ weeklyDigest: !on })
              .unwrap()
              .then(() => toast.success(!on ? copy.digestOn : copy.digestOff))
              .catch(() => toast.error(copy.digestFailed));
          }}
        />
      )}
    </OverflowMenu>
  );
};

/** The book icon beside ? in the Roadmap header: the Core Concepts wiki page, for every role. */
export const RoadmapConceptsButton: React.FC = () => <ConceptsButton />;

/** Agent and Settings on a phone: the bottom bar's ⋯ opens these (§4.17). */
export const MoreSheetContent: React.FC<{ role: RoadmapRole; onNavigate: () => void }> = ({
  role,
  onNavigate,
}) => {
  const copy = en.roadmapV2Tools;
  const { openWhatMoved } = useRoadmapFrame();
  const { features } = useRoadmapAccess();
  // The Product Manual has no room in the phone's bottom bar: it lives here, before the role tabs.
  const tabs = [
    ...(hasFeature(features, FeatureToggleKey.PM_AGENT)
      ? [{ key: "suggested", to: ROUTES.ROADMAP_SUGGESTED, label: en.pmAgent.tabLabel }]
      : []),
    { key: "interviews", to: ROUTES.USER_INTERVIEWS, label: en.nav.items.userInterviews },
    ...(hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL)
      ? [{ key: "manual", to: ROUTES.ROADMAP_MANUAL, label: en.productManual.tab }]
      : []),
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
      <DigestToggle id="roadmap-weekly-digest-sheet" />
      <button
        type="button"
        onClick={() => {
          onNavigate();
          openWhatMoved();
        }}
        className="flex min-h-12 items-center text-left text-base text-primary-700"
      >
        {copy.help.whatMoved}
      </button>
      <a
        href={CONCEPTS_WIKI_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={onNavigate}
        className="flex min-h-12 items-center text-left text-base text-primary-700"
      >
        {copy.concepts.button}
      </a>
    </div>
  );
};

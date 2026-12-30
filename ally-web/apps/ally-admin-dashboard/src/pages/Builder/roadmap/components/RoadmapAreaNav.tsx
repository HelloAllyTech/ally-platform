import React, { useState } from "react";

import { MoreHorizontal } from "lucide-react";
import { createPortal } from "react-dom";
import { NavLink, useNavigate } from "react-router-dom";

import { Button, Menu, type MenuItem } from "@ally-ui-mono/design-system";
import { ROUTES, en } from "@constants";
import type { RoadmapRole } from "@types";

import { MyBugReportsModal } from "../../../ProductHub/report-bug/MyBugReportsModal";
import { canSeeAgent, canSeeSettings } from "../utils/redirects";

export type RoleTabKey = "agent" | "settings";

/** The two pages left of the old Roadmap, for the roles that have them. */
export const roleTabsFor = (role: RoadmapRole): { key: RoleTabKey; to: string }[] => [
  ...(canSeeAgent(role) ? [{ key: "agent" as const, to: ROUTES.ROADMAP_AGENT }] : []),
  ...(canSeeSettings(role) ? [{ key: "settings" as const, to: ROUTES.ROADMAP_SETTINGS }] : []),
];

export const tabLabel = (key: RoleTabKey): string => en.roadmapV2Tools.tabs[key];

/**
 * The "more" menu beside the tab: Agent and Settings (whichever the role has), then Your bug reports
 * (a modal, portalled to <body> so the side nav cannot paint over it).
 */
export const RoadmapMoreMenu: React.FC<{
  role: RoadmapRole;
  /** The page from this menu that is open, to tick it. */
  active?: RoleTabKey;
}> = ({ role, active }) => {
  const navigate = useNavigate();
  const [isMyReportsOpen, setIsMyReportsOpen] = useState(false);
  const menuItems: MenuItem[] = [
    ...roleTabsFor(role).map(tab => ({
      id: tab.key,
      label: `${active === tab.key ? "✓ " : ""}${tabLabel(tab.key)}`,
      onSelect: () => navigate(tab.to),
    })),
    {
      id: "my-bug-reports",
      label: en.roadmapV2.newIdea.myBugReports,
      onSelect: () => setIsMyReportsOpen(true),
    },
  ];
  return (
    <>
      <Menu
        trigger={
          <Button
            variant="ghost"
            size="sm"
            iconOnly
            aria-label={en.roadmapV2Tools.tabs.moreTitle}
            icon={<MoreHorizontal aria-hidden />}
          />
        }
        items={menuItems}
      />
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
  const tabs = roleTabsFor(role);
  if (!tabs.length) return null;
  return (
    <nav aria-label={en.roadmapV2Tools.tabs.moreTitle} className="flex flex-col gap-2">
      {tabs.map(tab => (
        <NavLink
          key={tab.key}
          to={tab.to}
          onClick={onNavigate}
          className="flex min-h-12 items-center rounded border border-border-light px-4 text-base text-typography-900"
        >
          {tabLabel(tab.key)}
        </NavLink>
      ))}
    </nav>
  );
};

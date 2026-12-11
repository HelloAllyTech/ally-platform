import React, { useEffect, useId, useRef, useState } from "react";

import { ChevronDown } from "@carbon/icons-react";
import { Link } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { hubCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { useHubStrategy } from "./strategy/access";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

const c = hubCopy.header;

/**
 * The old Roadmap's tools the person can open today, for the Tools menu during the transition.
 * User Interviews, Bugs, the Product Manual and Strategy are not among them: they are in the Hub's own
 * panel (chunks 10e, 10l, 10j).
 */
export const hubToolLinks = (
  permissions: string[],
  features: string[],
): { key: string; label: string; to: string }[] => {
  const roadmap =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);
  if (!roadmap) return [];
  const t = hubCopy.tools;
  // Strategy is in the Hub's own panel since 11 Dec; the old Roadmap still has it under its tabs.
  return [{ key: "roadmap", label: t.oldRoadmap, to: ROUTES.ROADMAP }];
};

/** One entry of the Tools menu (canvas "Revamp · act first", board 2). */
export interface HubToolLink {
  key: string;
  label: string;
  about: string;
  to: string;
  /** Opens outside the Hub (the old Roadmap). */
  leaves: boolean;
  /** The Manual also needs a Roadmap role, read from the server when the menu draws. */
  needsRole?: boolean;
}

/**
 * Every tool the person can open, in the board's order: Strategy, Interviews, Manual, Updates,
 * Old Roadmap. Each keeps the gate it had as a panel item.
 */
export const useToolLinks = (): HubToolLink[] => {
  const { permissions, features } = useRoadmapAccess();
  const old = hubToolLinks(permissions, features);
  const strategy = useHubStrategy().see;
  const interviews = useCanSeeInterviews();
  const manual = useManualAccess().see;
  const updates = useCanSeeUpdates().allowed;
  const t = hubCopy.tools;
  const links: (HubToolLink | false)[] = [
    strategy && {
      key: "strategy",
      label: t.strategy,
      about: t.about.strategy,
      to: hubPath.strategy(),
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
    ...old.map(link => ({ ...link, about: t.about.roadmap, leaves: true })),
  ];
  return links.filter((l): l is HubToolLink => !!l);
};

/** Draws `node` only for someone with a Roadmap role when the tool needs one. */
export const withToolGate = (link: HubToolLink, node: React.ReactNode) =>
  link.needsRole ? <WithRoadmapRole key={link.key}>{node}</WithRoadmapRole> : node;

/**
 * The Tools button and its menu (board 2): a name and one line for each tool, ↗ on the one that
 * leaves the Hub. Escape and a click outside close it, and focus goes back to the button.
 */
export const ToolsMenu: React.FC<{ links: HubToolLink[] }> = ({ links }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(v => !v)}
        data-testid="hub-tools"
        className="inline-flex h-9 items-center gap-1 border border-solid border-border-medium bg-white px-3 text-sm text-typography-900 hover:bg-background-secondary focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
      >
        {c.tools}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={c.tools}
          className="absolute right-0 top-[calc(100%+4px)] z-30 m-0 w-[300px] list-none border border-solid border-border-medium bg-white p-0 py-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.16)]"
        >
          {links.map(link =>
            withToolGate(
              link,
              <li key={link.key} role="none">
                <Link
                  role="menuitem"
                  to={link.to}
                  onClick={() => setOpen(false)}
                  className="flex flex-col gap-0.5 px-4 py-2.5 text-typography-900 no-underline hover:bg-background-secondary"
                >
                  <span className="text-sm font-medium">
                    {link.label}
                    {link.leaves && (
                      <span
                        className="ml-1 font-normal text-typography-700"
                        title={hubCopy.tools.leaves}
                      >
                        ↗<span className="sr-only">{` (${hubCopy.tools.leaves})`}</span>
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-typography-700">{link.about}</span>
                </Link>
              </li>,
            ),
          )}
        </ul>
      )}
    </div>
  );
};

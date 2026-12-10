import React from "react";

import { Link } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { hubCopy, shellCopy } from "./copy";

/**
 * The old Roadmap's tools the person can open today, during the transition. User Interviews, Bugs
 * and the Product Manual are not among them: they are in the Hub's own panel (chunks 10e, 10l, 10j).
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
  return [
    { key: "roadmap", label: t.oldRoadmap, to: ROUTES.ROADMAP },
    { key: "strategy", label: t.strategy, to: ROUTES.ROADMAP_STRATEGY },
  ];
};

/**
 * "Old Roadmap tools" in the open panel, above Settings (board F §6; was the header's Tools menu).
 * Every link leaves the Hub, and the group says so (audit #25). Not on the collapsed rail: they are
 * rare. When the old Roadmap retires, the group goes.
 */
export const OldRoadmapTools: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { permissions, features } = useRoadmapAccess();
  const links = hubToolLinks(permissions, features);
  if (!links.length) return null;
  return (
    <section
      aria-label={shellCopy.tools.title}
      data-testid="hub-old-roadmap-tools"
      className="shrink-0 border-0 border-t border-solid border-border-light px-2 pb-1 pt-2"
    >
      <h2 className="m-0 px-2.5 py-1 text-xs font-semibold text-typography-700">
        {shellCopy.tools.title}
      </h2>
      {links.map(link => (
        <Link
          key={link.key}
          to={link.to}
          onClick={onNavigate}
          className="flex h-9 items-center px-2.5 text-sm text-typography-900 no-underline hover:bg-[#e8e8e8]"
        >
          {link.label}
          <span aria-hidden className="ml-1 text-typography-700">
            ↗
          </span>
        </Link>
      ))}
      <p className="m-0 px-2.5 pb-1.5 pt-0.5 text-xs text-typography-700">
        {hubCopy.header.toolsLeave}
      </p>
    </section>
  );
};

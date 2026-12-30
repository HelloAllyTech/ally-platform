import React from "react";

import { Link, useLocation } from "react-router-dom";

import { ROUTES, en } from "@constants";

import { RoadmapMoreMenu, tabLabel } from "./RoadmapAreaNav";
import { useRoadmapRole } from "../../../Opportunity/access/RoadmapGate";

/**
 * The top bar of the two pages left of the old Roadmap: the title, the page you are on (Builder agent
 * or Settings) as a tab, and the ⋯ menu that opens the other one. A phone shows the page's title
 * only; the bottom bar's ⋯ reaches the other page there (§4.17).
 */
export const RoadmapTopNav: React.FC<{
  phone: boolean;
  /** The phone's title: the page you are on. */
  phoneTitle?: string;
}> = ({ phone, phoneTitle }) => {
  const { role } = useRoadmapRole();
  const { pathname } = useLocation();
  const title = en.roadmapV2.title;
  const active = pathname.startsWith(ROUTES.ROADMAP_SETTINGS) ? "settings" : "agent";
  return (
    <header className="sticky top-0 z-[5] flex h-12 items-stretch gap-4 border-b border-border-light bg-white px-4">
      <h1 className="m-0 flex shrink-0 items-center text-lg font-semibold text-typography-primary">
        {phone ? (phoneTitle ?? title) : title}
      </h1>
      {!phone && (
        <>
          <span className="my-3 w-px shrink-0 bg-border-light" aria-hidden />
          <nav aria-label={title} className="-mb-px flex min-w-0 items-stretch">
            <Link
              to={active === "agent" ? ROUTES.ROADMAP_AGENT : ROUTES.ROADMAP_SETTINGS}
              aria-current="page"
              className="relative inline-flex h-full shrink-0 items-center whitespace-nowrap px-4 text-base font-semibold text-typography-primary"
            >
              {tabLabel(active)}
              {/* The strip reaches 1px into the bar's border (-mb-px), so bottom-0 sits on it. */}
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary-500" aria-hidden />
            </Link>
            <span className="flex shrink-0 items-center pl-1">
              <RoadmapMoreMenu role={role} active={active} />
            </span>
          </nav>
        </>
      )}
    </header>
  );
};

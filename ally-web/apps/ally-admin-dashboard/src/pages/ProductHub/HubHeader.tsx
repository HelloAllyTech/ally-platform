import React, { useEffect, useState } from "react";

import { useLocation } from "react-router-dom";

import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import "@components/admin-hub/adminHub.css";
import { en } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { PageBreadcrumbs } from "@routes/PageBreadcrumbs";
import type { Crumb } from "@routes/routeMeta";

import { hubCopy, searchCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { HubSearch } from "./HubSearch";
import { ToolsMenu, hubToolLinks } from "./HubTools";

const c = hubCopy.header;

// Kept here too: the Tools links were first written for this file, and suites import them from it.
export { hubToolLinks };

/** An idea's title in the trail: one short line (the page under it has the whole title). */
const CRUMB_MAX = 48;
export const crumbTitle = (title: string) =>
  title.length > CRUMB_MAX ? `${title.slice(0, CRUMB_MAX - 1).trimEnd()}…` : title;

/**
 * The trail above every Hub page, in the admin's own words ("Product › Product Hub", the sidebar's
 * section and item, as `routes/routeMeta.ts` names them). An Opportunity (and its documents) adds
 * its OPP code; an idea adds its title, cut short. Built here rather than by the shell, which knows
 * only the route's fixed title.
 */
export const useHubCrumbs = (): Crumb[] => {
  const { pathname } = useLocation();
  const ideaId = /\/product-hub\/ideas\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  const code = /\/product-hub\/roadmap\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  // `currentData`: once skipped (another page) the query still holds the last idea (audit #10).
  const { currentData: idea } = useGetHubIdeaQuery(ideaId, { skip: !ideaId });
  const base: Crumb[] = [
    { label: en.nav.sections.product },
    { label: en.nav.items.productHub, to: hubPath.home() },
  ];
  if (code) return [...base, { label: decodeURIComponent(code) }];
  if (ideaId) return [...base, { label: idea ? crumbTitle(idea.idea.title) : c.idea }];
  return base;
};

/**
 * The top of every Hub page (board K, 11 Dec), drawn as the rest of Ally Admin draws a page top:
 * the shell's own breadcrumb (`PageBreadcrumbs`), then the title row with the admin hubs' h1
 * (`hub__title`, IBM Plex Serif 28/400; the Hub's body text stays Plex Sans). The Hub search and
 * Tools sit right on the title row. The routes stay full-bleed (`routeMeta.ts`) so the Hub's panel
 * can run to the edges, which is why the Hub draws the trail itself.
 *
 * On a phone the admin's own top bar is the only bar: the title row carries a search button (it
 * opens the search under the title) and a small "Menu" button that opens the Hub's panel as a
 * drawer, with a red dot when something is waiting on you. Tools moves into that drawer.
 */
export const HubHeader: React.FC<{ needsYouCount?: number; onMenu?: () => void }> = ({
  needsYouCount = 0,
  onMenu,
}) => {
  const { permissions, features } = useRoadmapAccess();
  const tools = hubToolLinks(permissions, features);
  const p = hubCopy.panel;
  const crumbs = useHubCrumbs();
  const { pathname } = useLocation();
  const [phoneSearch, setPhoneSearch] = useState(false);
  useEffect(() => setPhoneSearch(false), [pathname]);

  return (
    <header data-testid="product-hub-header" className="shrink-0 bg-white">
      <PageBreadcrumbs crumbs={crumbs} />
      <div className="border-0 border-b border-solid border-border-light px-4 py-3 md:py-4 lg:px-6">
        <div className="flex items-center gap-2 md:gap-3">
          <h1 className="hub__title min-w-0 flex-1 truncate font-serif text-typography-900">
            {hubCopy.title}
          </h1>
          <HubSearch />
          {tools.length > 0 && (
            <div className="hidden md:block">
              <ToolsMenu links={tools} />
            </div>
          )}
          <button
            type="button"
            aria-label={searchCopy.label}
            aria-expanded={phoneSearch}
            title={searchCopy.label}
            onClick={() => setPhoneSearch(v => !v)}
            data-testid="hub-phone-search-button"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center border border-solid border-border-medium bg-white text-typography-900 md:hidden"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden
            >
              <circle cx="11" cy="11" r="6" />
              <path d="M20 20l-4.5-4.5" />
            </svg>
          </button>
          {onMenu && (
            <button
              type="button"
              aria-label={needsYouCount > 0 ? `${p.openMenu}. ${p.somethingWaits}` : p.openMenu}
              onClick={onMenu}
              data-testid="hub-menu-button"
              className="relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 border border-solid border-border-medium bg-white px-2.5 text-sm text-typography-900 md:hidden"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden
              >
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
              {c.menu}
              {needsYouCount > 0 && (
                <span
                  aria-hidden
                  className="absolute -right-1 -top-1 size-2 rounded-full bg-destructive-500 ring-2 ring-white"
                />
              )}
            </button>
          )}
        </div>
        {phoneSearch && (
          <div className="mt-2 md:hidden">
            <HubSearch phone />
          </div>
        )}
      </div>
    </header>
  );
};

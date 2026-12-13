import React, { useState } from "react";

import { useLocation } from "react-router-dom";

import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import "@components/admin-hub/adminHub.css";
import { en } from "@constants";
import { PageBreadcrumbs } from "@routes/PageBreadcrumbs";
import type { Crumb } from "@routes/routeMeta";

import { hubCopy, searchCopy, workCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { HubSearch } from "./HubSearch";
import { ToolsMenu, hubToolLinks, useToolLinks } from "./HubTools";

const c = hubCopy.header;

// Kept here too: the Tools links were first written for this file, and suites import them from it.
export { hubToolLinks, useToolLinks };

/** An idea's title in the trail: one short line (the page under it has the whole title). */
const CRUMB_MAX = 48;
export const crumbTitle = (title: string) =>
  title.length > CRUMB_MAX ? `${title.slice(0, CRUMB_MAX - 1).trimEnd()}…` : title;

const pg = hubCopy.page;

/** Where a page sits: the trail after "Product › Product Hub", its title and a line under it. */
export interface HubPageHead {
  crumbs: Crumb[];
  title: string;
  about?: string;
}

/**
 * The trail and the title above every Hub page (canvas "Revamp · act first"): the trail in the
 * admin's own words ("Product › Product Hub", the sidebar's section and item, as
 * `routes/routeMeta.ts` names them) plus the page's section; the title names the page. An idea is
 * titled by its own title (one line, in full on hover); an Opportunity's page keeps its big title
 * under the top, so the top names its OPP code.
 */
export const useHubPageHead = (): HubPageHead => {
  const { pathname, search } = useLocation();
  const ideaId = /\/product-hub\/ideas\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  // `currentData`: once skipped (another page) the query still holds the last idea (audit #10).
  const { currentData: idea } = useGetHubIdeaQuery(ideaId, { skip: !ideaId });
  const base: Crumb[] = [
    { label: en.nav.sections.product },
    { label: en.nav.items.productHub, to: hubPath.home() },
  ];
  const rest = pathname.replace(/^.*?\/product-hub\/?/, "");
  const [first, second] = rest.split("/");
  const needs: Crumb = { label: pg.needsYou, to: hubPath.needsYou() };
  const page = (title: string, crumbs: Crumb[] = [], about?: string): HubPageHead => ({
    crumbs: [...base, ...crumbs],
    title,
    about,
  });
  switch (first) {
    case "roadmap":
      return second
        ? page(decodeURIComponent(second), [{ label: pg.roadmap, to: hubPath.roadmap() }])
        : page(pg.roadmap, [], pg.roadmapAbout);
    case "ideas":
      return page(idea?.idea.title ?? c.idea, [{ label: pg.ideas, to: hubPath.home() }]);
    case "needs-you": {
      // Revamp R7: `?show=` opens Edits to review or Replies & mentions.
      const show = new URLSearchParams(search).get("show");
      if (show === "edits") return page(workCopy.editsTitle, [needs], workCopy.editsAbout);
      if (show === "replies") return page(workCopy.repliesTitle, [needs], workCopy.repliesAbout);
      if (show === "ready") return page(workCopy.readyTitle, [needs], workCopy.readyAbout);
      if (show === "stuck") return page(workCopy.stuckTitle, [needs], workCopy.stuckAbout);
      return page(pg.questions, [needs], pg.questionsAbout);
    }
    case "bugs":
      return page(pg.bugs, [needs]);
    case "interviews":
      return page(pg.interviews);
    case "manual":
      return page(pg.manual);
    case "updates":
      return page(pg.updates);
    case "strategy":
      return page(pg.strategy);
    case "settings":
      return page(pg.settings);
    default:
      return page(pg.home);
  }
};

/** The trail alone, for the suites that read it. */
export const useHubCrumbs = (): Crumb[] => useHubPageHead().crumbs;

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
  const tools = useToolLinks();
  const p = hubCopy.panel;
  const head = useHubPageHead();
  const { pathname } = useLocation();
  const [phoneSearch, setPhoneSearch] = useState(false);
  // A new page closes the phone search: adjusted while rendering, not in an effect.
  const [searchPath, setSearchPath] = useState(pathname);
  if (searchPath !== pathname) {
    setSearchPath(pathname);
    setPhoneSearch(false);
  }

  return (
    <header data-testid="product-hub-header" className="shrink-0 bg-white">
      <PageBreadcrumbs crumbs={head.crumbs} />
      <div className="border-0 border-b border-solid border-border-light px-4 py-3 md:py-4 lg:px-6">
        <div className="flex items-center gap-2 md:gap-3">
          <div className="min-w-0 flex-1">
            <h1
              className="hub__title truncate font-serif text-typography-900"
              title={head.title}
              data-testid="hub-page-title"
            >
              {head.title}
            </h1>
            {head.about && (
              <p className="m-0 mt-0.5 hidden text-sm text-typography-700 md:block">{head.about}</p>
            )}
          </div>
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

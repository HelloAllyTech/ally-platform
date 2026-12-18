import React from "react";

import { useLocation } from "react-router-dom";

import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import "@components/admin-hub/adminHub.css";
import { en } from "@constants";
import { PageBreadcrumbs } from "@routes/PageBreadcrumbs";
import type { Crumb } from "@routes/routeMeta";

import { hubCopy, workCopy } from "./copy";
import { hubPath } from "./hubRoutes";
import { hubToolLinks, useToolLinks } from "./HubTools";

const c = hubCopy.header;

// Kept here too: the tool links were first written for this file, and suites import them from it.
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
  const settings: Crumb = { label: pg.settings, to: hubPath.settings() };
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
      // HP11: the page itself is Decisions, one list of everything that waits on you.
      return page(pg.needsYou, [], pg.decisionsAbout);
    }
    case "bugs":
      return page(pg.bugs, [needs]);
    // 12-15: the tools are Settings tabs, so their trail runs through Settings.
    case "interviews":
      return page(pg.interviews, [settings]);
    case "manual":
      return page(pg.manual, [settings]);
    case "updates":
      return page(pg.updates, [settings]);
    case "strategy":
      return page(pg.strategy, [settings]);
    case "settings":
      return page(pg.settings);
    default:
      return page(pg.home);
  }
};

/** The trail alone, for the suites that read it. */
export const useHubCrumbs = (): Crumb[] => useHubPageHead().crumbs;

/**
 * The top of every Hub page. 12-15 (owner, canvas "Product Hub · design"): the admin's own trail
 * (`PageBreadcrumbs`) ending in the page's name, and nothing else. The search lives on the Roadmap
 * now, and the tools are Settings tabs, so the title row they shared is gone and the Hub's tabs sit
 * straight under the trail. The page's name stays the h1 for screen readers.
 *
 * On a phone the trail carries a small "Menu" button that opens Recent chats as a drawer, with a
 * red dot when something is waiting on you.
 */
export const HubHeader: React.FC<{ needsYouCount?: number; onMenu?: () => void }> = ({
  needsYouCount = 0,
  onMenu,
}) => {
  const p = hubCopy.panel;
  const head = useHubPageHead();
  const last = head.crumbs[head.crumbs.length - 1];
  // The trail ends on the page itself, unless its name is already the last step (Home).
  const crumbs: Crumb[] =
    last?.label === head.title ? head.crumbs : [...head.crumbs, { label: crumbTitle(head.title) }];

  return (
    <header data-testid="product-hub-header" className="flex shrink-0 items-stretch bg-white">
      <h1 className="sr-only" data-testid="hub-page-title">
        {head.title}
      </h1>
      <div className="min-w-0 flex-1">
        <PageBreadcrumbs crumbs={crumbs} oneLine />
      </div>
      {onMenu && (
        <div className="flex shrink-0 items-center border-0 border-b border-solid border-border-light pr-3 md:hidden">
          <button
            type="button"
            aria-label={needsYouCount > 0 ? `${p.openMenu}. ${p.somethingWaits}` : p.openMenu}
            onClick={onMenu}
            data-testid="hub-menu-button"
            className="relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border border-solid border-border-medium bg-white px-2.5 text-sm text-typography-900"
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
        </div>
      )}
    </header>
  );
};

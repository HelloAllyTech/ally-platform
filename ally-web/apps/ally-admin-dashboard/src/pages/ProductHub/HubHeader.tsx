import React from "react";

import { Link, useLocation } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import "@components/admin-hub/adminHub.css";
import { en } from "@constants";
import { PageBreadcrumbs } from "@routes/PageBreadcrumbs";
import type { Crumb } from "@routes/routeMeta";

import { hubCopy, workCopy } from "./copy";
import { decisionFeedFor, hubPath } from "./hubRoutes";
import { hubToolLinks, useToolLinks } from "./HubTools";
import { usePhone } from "./usePhone";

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
    case "notes":
      // 12-24: notes are on Home, so a note sits straight under the Hub.
      return page(pg.note);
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
      // 12-30: Decisions is two places, PRDs and Questions.
      return decisionFeedFor(pathname) === "prds"
        ? page(pg.prds, [needs], pg.prdsAbout)
        : page(pg.questions, [needs], pg.decisionsAbout);
    }
    case "bugs":
      return page(pg.bugs, [settings]);
    // 12-15: the tools are Settings tabs, so their trail runs through Settings.
    case "interviews":
      return page(pg.interviews, [settings]);
    case "manual":
      return page(pg.manual, [settings]);
    case "updates":
      return page(pg.updates, [settings]);
    case "strategy":
      return page(pg.strategy, [settings]);
    case "pm-agent":
      return page(pg.pmAgent, [settings]);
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
  const phone = usePhone();
  const last = head.crumbs[head.crumbs.length - 1];
  // The trail ends on the page itself, unless its name is already the last step (Home).
  const crumbs: Crumb[] =
    last?.label === head.title ? head.crumbs : [...head.crumbs, { label: crumbTitle(head.title) }];

  if (phone) return <PhoneBar head={head} needsYouCount={needsYouCount} onMenu={onMenu} />;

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
          <span className="relative inline-flex shrink-0">
            <Button
              variant="secondary"
              size="sm"
              aria-label={needsYouCount > 0 ? `${p.openMenu}. ${p.somethingWaits}` : p.openMenu}
              onClick={onMenu}
              data-testid="hub-menu-button"
              icon={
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
              }
            >
              {c.menu}
            </Button>
            {needsYouCount > 0 && (
              <span
                aria-hidden
                className="absolute -right-1 -top-1 size-2 rounded-full bg-destructive-500 ring-2 ring-white"
              />
            )}
          </span>
        </div>
      )}
    </header>
  );
};

/** The phone's back arrow (24px, a thumb-sized target around it). */
const Icon: React.FC<{ d: string }> = ({ d }) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    aria-hidden
  >
    <path d={d} />
  </svg>
);

/**
 * The Hub's top on a phone (12-18, owner: "it still looks like the web version trimmed"). One app
 * bar instead of the trail and a tab row that scrolled sideways: a back arrow to the page above
 * (when there is one), the page's name and Menu (a word, not a second
 * ≡ under the admin's own), which opens the Hub's sections and Recent chats as a drawer, with how
 * many decisions wait on you. Nothing in it scrolls sideways.
 */
const PhoneBar: React.FC<{ head: HubPageHead; needsYouCount: number; onMenu?: () => void }> = ({
  head,
  needsYouCount,
  onMenu,
}) => {
  const p = hubCopy.panel;
  const { pathname } = useLocation();
  // The page above: the trail's last step past "Product › Product Hub" (an idea's Ideas, an
  // Opportunity's Roadmap); a section's own page has none. An Opportunity's PRD or document goes
  // back to the Opportunity (its own page's "Back to the PRD" is the same link, so a phone hides it).
  const doc = /\/roadmap\/([^/?#]+)\/(?:prd|documents)/.exec(pathname)?.[1];
  const parent: Crumb | undefined = doc
    ? { label: decodeURIComponent(doc), to: hubPath.opportunity(decodeURIComponent(doc)) }
    : head.crumbs.length > 2
      ? head.crumbs[head.crumbs.length - 1]
      : undefined;
  return (
    <header
      data-testid="product-hub-header"
      className="flex h-14 shrink-0 items-center gap-1 border-0 border-b border-solid border-border-light bg-white px-1"
    >
      <h1 className="sr-only" data-testid="hub-page-title">
        {head.title}
      </h1>
      {parent?.to ? (
        <Link
          to={parent.to}
          aria-label={c.back(parent.label)}
          data-testid="hub-phone-back"
          className="flex size-11 shrink-0 items-center justify-center text-typography-900"
        >
          <Icon d="M15 5l-7 7 7 7" />
        </Link>
      ) : (
        <span className="w-3 shrink-0" />
      )}
      <span
        aria-hidden
        data-testid="hub-phone-title"
        title={head.title}
        className="min-w-0 flex-1 truncate text-lg font-semibold text-typography-900"
      >
        {head.title}
      </span>
      {onMenu && (
        <Button
          variant="secondary"
          aria-label={needsYouCount > 0 ? `${p.openMenu}. ${p.somethingWaits}` : p.openMenu}
          onClick={onMenu}
          data-testid="hub-menu-button"
        >
          {c.menu}
          {needsYouCount > 0 && (
            <span
              aria-hidden
              className="rounded-ds-full bg-destructive-500 px-ds-2 text-xs font-semibold text-white"
            >
              {needsYouCount}
            </span>
          )}
        </Button>
      )}
    </header>
  );
};

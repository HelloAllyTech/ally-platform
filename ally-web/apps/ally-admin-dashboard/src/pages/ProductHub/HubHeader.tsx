import React from "react";

import { useLocation } from "react-router-dom";

import { useGetHubIdeaQuery } from "@api/productHubIdeas";

import { hubCopy } from "./copy";
import { HubSearch } from "./HubSearch";
import { useHubSignedIn } from "./useHubSignedIn";

// The Tools menu moved into the open panel (board F §6); its links still come from here for callers.
export { hubToolLinks } from "./OldRoadmapTools";

const phoneTitle = (path: string) => {
  const t = hubCopy.phoneTitle;
  if (path.includes("/needs-you")) return t.needsYou;
  if (path.includes("/product-hub/interviews")) return t.interviews;
  if (path.includes("/product-hub/manual")) return t.manual;
  if (path.includes("/product-hub/updates")) return t.updates;
  if (path.includes("/product-hub/bugs")) return t.bugs;
  if (path.includes("/roadmap")) return t.roadmap;
  if (path.includes("/settings")) return t.settings;
  if (path.includes("/ideas/")) return t.idea;
  return t.home;
};

const c = hubCopy.header;

/**
 * The Product Hub's top bar, the same on every Hub page (canvas: HubNav with no tabs): the name
 * and search. Where to go lives in the left panel, and the old Roadmap's tools sit in the open
 * panel above Settings (board F §6). On a phone a menu button at the left opens that panel as a drawer, with a red
 * dot when something is waiting on you.
 *
 * The Hub search (chunk 10c) sits in the middle on wider screens: ideas and Opportunities the
 * person may see, with jumps by OPP code or title.
 */
export const HubHeader: React.FC<{ needsYouCount?: number; onMenu?: () => void }> = ({
  needsYouCount = 0,
  onMenu,
}) => {
  const p = hubCopy.panel;
  const { pathname } = useLocation();
  const me = useHubSignedIn();
  // On an idea the phone bar names the idea (canvas: InterviewMobile); the page has it cached.
  const ideaId = /\/product-hub\/ideas\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  // `currentData`: once skipped (another page) the query still holds the last idea (audit #10).
  const { currentData: idea } = useGetHubIdeaQuery(ideaId, { skip: !ideaId });

  return (
    <header
      data-testid="product-hub-header"
      className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 whitespace-nowrap bg-gray-900 pl-1 pr-4 text-white md:gap-5 md:pl-4"
    >
      {onMenu && (
        <button
          type="button"
          aria-label={needsYouCount > 0 ? `${p.openMenu}. ${p.somethingWaits}` : p.openMenu}
          onClick={onMenu}
          data-testid="hub-menu-button"
          className="relative flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-white md:hidden"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden
          >
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          {needsYouCount > 0 && (
            <span
              aria-hidden
              className="absolute right-2 top-2 size-2 rounded-full bg-[#da1e28] ring-2 ring-gray-900"
            />
          )}
        </button>
      )}
      <span className="hidden shrink-0 text-[14px] font-semibold md:inline">{c.nav}</span>
      <span
        className="line-clamp-2 min-w-0 flex-1 whitespace-normal break-words text-[14px] leading-[18px] md:hidden"
        data-testid="hub-phone-title"
        title={idea?.idea.title ?? phoneTitle(pathname)}
      >
        {idea?.idea.title ?? phoneTitle(pathname)}
      </span>
      <span className="flex-1" />
      <HubSearch />
      {/* Phone bar: who is signed in, 28px, as the phone boards draw it. */}
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#8a3ffc] text-[11px] font-semibold md:hidden"
      >
        {me.initials}
      </span>
    </header>
  );
};

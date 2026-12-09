import React, { useEffect, useId, useRef, useState } from "react";

import { ChevronDown } from "@carbon/icons-react";
import { Link, useLocation } from "react-router-dom";

import { useGetHubIdeaQuery } from "@api/productHubIdeas";
import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { ComingSoonTag } from "./ComingSoon";
import { hubCopy } from "./copy";
import { useHubSignedIn } from "./useHubSignedIn";

const phoneTitle = (path: string) => {
  const t = hubCopy.phoneTitle;
  if (path.includes("/needs-you")) return t.needsYou;
  if (path.includes("/roadmap")) return t.roadmap;
  if (path.includes("/settings")) return t.settings;
  return t.ideas;
};

const c = hubCopy.header;

/** The old Roadmap's tools the person can open today, for the Tools menu during the transition. */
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
    { key: "bugs", label: t.bugs, to: ROUTES.ROADMAP_BUGS },
    { key: "strategy", label: t.strategy, to: ROUTES.ROADMAP_STRATEGY },
    ...(hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL)
      ? [{ key: "manual", label: t.manual, to: ROUTES.ROADMAP_MANUAL }]
      : []),
    { key: "interviews", label: t.interviews, to: ROUTES.USER_INTERVIEWS },
  ];
};

/** A small menu button: Escape and a click outside close it, and focus goes back to the button. */
const ToolsMenu: React.FC<{ links: ReturnType<typeof hubToolLinks> }> = ({ links }) => {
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
        title={c.toolsHint}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(v => !v)}
        className="inline-flex h-9 items-center gap-1 px-3 text-sm text-white hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        {c.tools}
        <ChevronDown size={16} aria-hidden />
      </button>
      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={c.tools}
          className="fixed right-4 z-20 mt-1 min-w-[200px] border border-border-light bg-white py-1 text-sm text-typography-900 shadow-lg"
        >
          {links.map(link => (
            <li key={link.key} role="none">
              <Link
                role="menuitem"
                to={link.to}
                onClick={() => setOpen(false)}
                className="block px-4 py-2.5 text-typography-900 no-underline hover:bg-gray-100"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * The Product Hub's top bar, the same on every Hub page (canvas: HubNav with no tabs): the name,
 * and Tools (the old Roadmap's tools while the Hub takes over) on the right. Where to go lives in
 * the left panel. On a phone a menu button at the left opens that panel as a drawer, with a red
 * dot when something is waiting on you.
 *
 * The search box (300px, as the canvas draws it) is there but disabled and marked Coming soon:
 * nothing searches ideas, Opportunities and people together yet. The panel searches My ideas and
 * the Roadmap.
 */
export const HubHeader: React.FC<{ needsYouCount?: number; onMenu?: () => void }> = ({
  needsYouCount = 0,
  onMenu,
}) => {
  const { permissions, features } = useRoadmapAccess();
  const tools = hubToolLinks(permissions, features);
  const p = hubCopy.panel;
  const { pathname } = useLocation();
  const me = useHubSignedIn();
  // On an idea the phone bar names the idea (canvas: InterviewMobile); the page has it cached.
  const ideaId = /\/product-hub\/ideas\/([^/?#]+)/.exec(pathname)?.[1] ?? "";
  const { data: idea } = useGetHubIdeaQuery(ideaId, { skip: !ideaId });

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
      <span className="min-w-0 truncate text-[14px] md:hidden" data-testid="hub-phone-title">
        {idea?.idea.title ?? phoneTitle(pathname)}
      </span>
      <span className="flex-1" />
      <div className="hidden shrink-0 items-center gap-2 md:flex" title={hubCopy.comingSoon}>
        <label htmlFor="hub-search" className="sr-only">
          {hubCopy.searchLabel}
        </label>
        <input
          id="hub-search"
          type="search"
          disabled
          aria-describedby="hub-search-soon"
          placeholder={hubCopy.search}
          className="h-8 w-[300px] cursor-not-allowed border-0 border-b border-solid border-[#6f6f6f] bg-[#262626] px-3 text-[13px] text-[#f4f4f4] placeholder:text-[#8d8d8d]"
        />
        <span id="hub-search-soon">
          <ComingSoonTag />
        </span>
      </div>
      {tools.length > 0 && <ToolsMenu links={tools} />}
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

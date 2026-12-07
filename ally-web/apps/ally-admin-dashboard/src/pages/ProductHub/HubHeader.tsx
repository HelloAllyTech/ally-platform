import React, { useEffect, useId, useRef, useState } from "react";

import { ChevronDown, Settings as SettingsIcon } from "@carbon/icons-react";
import { Link, useLocation } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import { hubCopy } from "./copy";
import { HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { useHubSignedIn } from "./useHubSignedIn";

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
        className="inline-flex h-10 items-center gap-1 px-3 text-sm text-white hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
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
 * The Product Hub's header, the same on every Hub page (design canvas board "HubNav"): the name,
 * Home · Needs you (with its count) · Roadmap, then Tools (the old Roadmap's tools while the Hub
 * takes over), Settings and the signed-in person. It scrolls sideways on a narrow screen instead of
 * wrapping.
 */
export const HubHeader: React.FC<{ needsYouCount?: number }> = ({ needsYouCount = 0 }) => {
  const { pathname } = useLocation();
  const active = hubTabFor(pathname);
  const { permissions, features } = useRoadmapAccess();
  const tools = hubToolLinks(permissions, features);
  const me = useHubSignedIn();

  const tab = (
    key: Exclude<HubTab, "settings">,
    label: string,
    to: string,
    extra?: React.ReactNode,
  ) => (
    <Link
      to={to}
      aria-current={active === key ? "page" : undefined}
      className={`relative flex shrink-0 items-center gap-2 px-4 text-sm no-underline ${
        active === key ? "text-white" : "text-gray-300 hover:text-white"
      }`}
    >
      {label}
      {extra}
      {active === key && (
        <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#78a9ff]" aria-hidden />
      )}
    </Link>
  );

  return (
    <header
      data-testid="product-hub-header"
      className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-6 overflow-x-auto whitespace-nowrap bg-gray-900 px-4 text-white md:px-6"
    >
      <span className="shrink-0 text-sm font-semibold">{c.nav}</span>
      <nav aria-label={c.nav} className="flex h-14 shrink-0 items-stretch">
        {tab("home", c.home, hubPath.home())}
        {tab(
          "needsYou",
          c.needsYou,
          hubPath.needsYou(),
          <span
            aria-label={c.needsYouCount(needsYouCount)}
            className={`rounded-full px-[7px] py-px text-xs font-semibold ${
              needsYouCount > 0 ? "bg-[#da1e28] text-white" : "bg-gray-700 text-gray-200"
            }`}
          >
            {needsYouCount}
          </span>,
        )}
        {tab("roadmap", c.roadmap, hubPath.roadmap())}
      </nav>
      <span className="flex-1" />
      {tools.length > 0 && <ToolsMenu links={tools} />}
      <Link
        to={hubPath.settings()}
        aria-label={c.settings}
        aria-current={active === "settings" ? "page" : undefined}
        title={c.settings}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center text-white hover:bg-gray-800 ${
          active === "settings" ? "bg-gray-800" : ""
        }`}
      >
        <SettingsIcon size={20} aria-hidden />
        {active === "settings" && (
          <span className="absolute inset-x-0 bottom-0 h-[3px] bg-[#78a9ff]" aria-hidden />
        )}
      </Link>
      <span
        role="img"
        aria-label={c.signedInAs(me.name || c.you)}
        title={me.name || undefined}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#8a3ffc] text-[13px] font-semibold text-white"
      >
        {me.initials}
      </span>
    </header>
  );
};

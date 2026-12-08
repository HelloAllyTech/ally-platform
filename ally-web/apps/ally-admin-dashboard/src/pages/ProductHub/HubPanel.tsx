import React, { useEffect, useRef } from "react";

import { Link, useLocation } from "react-router-dom";

import { hubCopy } from "./copy";
import { MyLists } from "./home/MyLists";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { NeedsQueue } from "./needs-you/NeedsQueue";
import { RoadmapViews } from "./roadmap/RoadmapViews";

const p = hubCopy.panel;

const icon = {
  newIdea: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  needsYou: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M4 5h16v11H8l-4 4z" />
    </svg>
  ),
  roadmap: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M4 6h10M4 12h16M4 18h7" />
    </svg>
  ),
  settings: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" />
    </svg>
  ),
};

/**
 * The Hub's left panel, the same on every Hub page (canvas: IdeasPane, 300px). Three buttons at the
 * top (New idea, Needs you with its count, Roadmap), the current one lit; then what belongs to
 * where you are: My ideas on Ideas, an idea and Settings; the Needs you list on Needs you; the
 * Roadmap's search and views on the Roadmap, an Opportunity and a document. Settings is pinned at
 * the bottom. On a phone the same panel opens as a drawer from the header's menu button.
 */
export const HubPanel: React.FC<{
  needsYouCount: number;
  onNavigate?: () => void;
  className?: string;
}> = ({ needsYouCount, onNavigate, className = "" }) => {
  const { pathname } = useLocation();
  const tab = hubTabFor(pathname);
  // "New idea" is lit on the capture box only; an open idea lights nothing (canvas: Interview).
  const lit: HubTab | null = tab === "home" && pathname !== hubPath.home() ? null : tab;

  const nav = (key: HubTab, label: string, to: string, extra?: React.ReactNode) => (
    <Link
      to={to}
      onClick={onNavigate}
      aria-current={lit === key ? "page" : undefined}
      className={`flex h-9 items-center gap-2.5 px-2.5 text-[14px] text-typography-900 no-underline hover:bg-[#e8e8e8] ${
        lit === key ? "bg-[#e8e8e8] font-medium" : "font-normal"
      }`}
    >
      {icon[key === "home" ? "newIdea" : key]}
      <span className="flex-1">{label}</span>
      {extra}
    </Link>
  );

  let middle: React.ReactNode;
  if (tab === "needsYou") middle = <NeedsQueue onNavigate={onNavigate} />;
  else if (tab === "roadmap") middle = <RoadmapViews onNavigate={onNavigate} />;
  else middle = <MyLists onNavigate={onNavigate} />;

  return (
    <aside
      data-testid="hub-panel"
      aria-label={p.label}
      className={`flex h-full min-h-0 w-full flex-col border-0 border-r border-solid border-border-light bg-white ${className}`}
    >
      <nav aria-label={p.label} className="flex shrink-0 flex-col px-2 pb-1.5 pt-2.5">
        {nav("home", p.newIdea, hubPath.home())}
        {nav(
          "needsYou",
          p.needsYou,
          hubPath.needsYou(),
          needsYouCount > 0 ? (
            <span
              aria-label={hubCopy.header.needsYouCount(needsYouCount)}
              className="rounded-[10px] bg-[#da1e28] px-[7px] py-px text-xs font-semibold text-white"
            >
              {needsYouCount}
            </span>
          ) : undefined,
        )}
        {nav("roadmap", p.roadmap, hubPath.roadmap())}
      </nav>
      {middle}
      <Link
        to={hubPath.settings()}
        onClick={onNavigate}
        aria-current={lit === "settings" ? "page" : undefined}
        className={`flex h-11 shrink-0 items-center gap-2.5 border-0 border-t border-solid border-border-light px-[18px] text-sm text-typography-900 no-underline hover:bg-[#e8e8e8] ${
          lit === "settings" ? "bg-[#e8e8e8] font-medium" : "font-normal"
        }`}
      >
        {icon.settings}
        {p.settings}
      </Link>
    </aside>
  );
};

/**
 * The panel as a phone drawer (canvas: MenuMobile): 320px from the left over a dimmed page, with a
 * "Product Hub ×" row. A tap outside, Escape or following a link closes it.
 */
export const HubDrawer: React.FC<{ needsYouCount: number; onClose: () => void }> = ({
  needsYouCount,
  onClose,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 md:hidden" data-testid="hub-drawer">
      <button
        type="button"
        aria-label={p.closeMenu}
        onClick={onClose}
        className="absolute inset-0 border-0 bg-[rgba(22,22,22,0.5)]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={p.label}
        className="absolute inset-y-0 left-0 flex w-[320px] max-w-[85vw] flex-col bg-white shadow-[2px_0_12px_rgba(0,0,0,0.25)]"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-0 border-b border-solid border-border-light pl-[18px] pr-2">
          <span className="flex-1 text-sm font-semibold text-typography-900">{p.label}</span>
          <button
            ref={closeRef}
            type="button"
            aria-label={p.closeMenu}
            onClick={onClose}
            className="flex size-10 cursor-pointer items-center justify-center border-0 bg-transparent text-typography-900"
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
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <HubPanel needsYouCount={needsYouCount} onNavigate={onClose} className="border-r-0" />
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef } from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import type { HubNeedsYouCount } from "@api/productHubNeedsYou";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy, shellCopy } from "./copy";
import { type HubIconKey, hubIcon } from "./hubIcons";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { useToolLinks, withToolGate } from "./HubTools";
import { HubUpdatesBell } from "./HubUpdatesBell";
import {
  isNeedsShow,
  NEEDS_SHOW_PARAM,
  NEEDS_SHOWS,
  type NeedsShow,
  needsShowHref,
} from "./needs-you/NeedsWork";
import { RecentChats } from "./RecentChats";
import { useNeedsYouOpen } from "./shellPrefs";
import { useHubSignedIn } from "./useHubSignedIn";

const p = hubCopy.panel;

/** A count beside a tab: red for questions, grey for bugs, a quiet 0 when none wait. */
const Count: React.FC<{ n: number; red?: boolean; label: string; testId?: string }> = ({
  n,
  red,
  label,
  testId,
}) =>
  n > 0 ? (
    <span
      aria-label={label}
      data-testid={testId}
      className={`shrink-0 rounded-[10px] px-[7px] py-px text-xs font-semibold ${
        red ? "bg-destructive-500 text-white" : "bg-background-tertiary text-typography-900"
      }`}
    >
      {n}
    </span>
  ) : (
    <span className="text-xs text-typography-500">0</span>
  );

/**
 * The Hub's left panel, the same on every Hub page (canvas "Revamp · act first"): Home and
 * Roadmap; Needs you with its total and the tabs built so far (Questions, Bugs); Recent chats,
 * my ideas with their stage; Settings pinned at the bottom. Strategy, Interviews, Manual and
 * Updates are in the page top's Tools menu, and keep their own lists beside their pages
 * (`ToolColumn`). On a phone the same panel opens as a drawer from the page top's Menu.
 *
 * Board E (10 Dec): on desktop the panel collapses to the rail with `onCollapse`'s ‹, top-right
 * (the person's choice, `shellPrefs.ts`). Board F: the missed-updates bell sits beside it. Board H
 * (11 Dec): the panel's width is the person's to set by dragging its right edge (`HubPanelEdge`).
 */
export const HubPanel: React.FC<{
  needsYouCount: number;
  /** Revamp R7: the count split by row; older ally-be sends the total only. */
  needs?: HubNeedsYouCount;
  onNavigate?: () => void;
  onCollapse?: () => void;
  className?: string;
}> = ({ needsYouCount, needs, onNavigate, onCollapse, className = "" }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const show = new URLSearchParams(search).get(NEEDS_SHOW_PARAM);
  const tab = hubTabFor(pathname);
  // Home is lit on Home itself only; an open idea lights its chat in Recent chats instead.
  const lit: HubTab | null = tab === "home" && pathname !== hubPath.home() ? null : tab;

  // Bugs (chunk 10l), for whoever could open the old Roadmap's Bugs tab. The count is the bugs
  // waiting on a decision, so only people who may decide (BUG_HUNTER_V2_VERDICTS) are counted for.
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const total = needsYouCount + (bugs ? bugsWaiting : 0);
  // Revamp R7: Questions, Edits to review and Replies & mentions are Needs you's rows; `?show=`
  // picks the list, so only one of them is lit.
  const on = (key: HubTab, sub?: NeedsShow) =>
    lit === key && (key !== "needsYou" || (sub ?? null) === (isNeedsShow(show) ? show : null));
  const split = needs?.edits !== undefined;
  // 12-15 (owner): Needs you's rows fold under its heading; open while one of them is on screen.
  const [needsOpen, setNeedsOpen] = useNeedsYouOpen(useHubSignedIn().userId);
  const onNeedsPage = lit === "needsYou" || lit === "bugs";
  const showNeeds = needsOpen || onNeedsPage;

  const nav = (
    key: HubTab,
    label: string,
    to: string,
    icon: HubIconKey,
    extra?: React.ReactNode,
    sub?: NeedsShow,
  ) => (
    <Link
      to={to}
      onClick={e => {
        // Home always opens a clean Home, not the last conversation (owner, 12-10): a new
        // `freshHome` on each click, stamped when clicked rather than while drawing.
        if (key === "home" && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault();
          navigate(to, { state: { freshHome: Date.now() } });
        }
        onNavigate?.();
      }}
      title={label}
      aria-current={on(key, sub) ? "page" : undefined}
      data-testid={`hub-nav-${sub ?? key}`}
      className={`flex h-9 min-w-0 items-center gap-2.5 border-0 border-l-[3px] border-solid px-3.5 text-sm text-typography-900 no-underline ${
        on(key, sub)
          ? "border-primary-500 bg-primary-50 font-medium"
          : "border-transparent font-normal hover:bg-gray-100"
      }`}
    >
      <span className="flex shrink-0">{hubIcon[icon]}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {extra}
    </Link>
  );

  return (
    <aside
      data-testid="hub-panel"
      aria-label={p.label}
      className={`flex h-full min-h-0 w-full flex-col border-0 border-r border-solid border-border-light bg-white ${className}`}
    >
      <nav aria-label={p.label} className="flex shrink-0 flex-col pt-2">
        <div className="flex items-start">
          <div className="flex min-w-0 flex-1 flex-col">
            {nav("home", p.home, hubPath.home(), "home")}
            {nav("roadmap", p.roadmap, hubPath.roadmap(), "roadmap")}
          </div>
          {onCollapse && (
            <span className="flex shrink-0 items-center pr-1">
              <HubUpdatesBell place="panel" onNavigate={onNavigate} />
              <button
                type="button"
                aria-label={shellCopy.rail.collapse}
                title={shellCopy.rail.collapse}
                onClick={onCollapse}
                data-testid="hub-panel-collapse"
                className="flex size-9 cursor-pointer items-center justify-center border-0 bg-transparent text-typography-700 hover:bg-gray-100"
              >
                {hubIcon.collapse}
              </button>
            </span>
          )}
        </div>
        <h2 className="m-0 mt-2.5 border-0 border-t border-solid border-border-light">
          <button
            type="button"
            aria-expanded={showNeeds}
            aria-controls="hub-needs-rows"
            disabled={onNeedsPage}
            onClick={() => setNeedsOpen(!needsOpen)}
            data-testid="hub-needs-heading"
            className="flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-[18px] pb-1.5 pt-2.5 text-left text-xs font-semibold text-typography-700 hover:bg-gray-100 disabled:cursor-default disabled:hover:bg-transparent"
          >
            <span
              aria-hidden
              className={`inline-block transition-transform ${showNeeds ? "rotate-90" : ""}`}
            >
              ›
            </span>
            <span className="flex-1">{p.needsYou}</span>
            <span
              className={
                total > 0 && !showNeeds ? "font-semibold text-destructive-600" : "font-normal"
              }
            >
              {total}
            </span>
          </button>
        </h2>
        <div id="hub-needs-rows" hidden={!showNeeds} className="flex flex-col">
          {nav(
            "needsYou",
            p.questions,
            hubPath.needsYou(),
            "needsYou",
            <Count
              n={split ? (needs?.questions ?? 0) : needsYouCount}
              red
              label={hubCopy.header.needsYouCount(split ? (needs?.questions ?? 0) : needsYouCount)}
            />,
          )}
          {/* Revamp R7/R8: each further row only where this ally-be counts it. */}
          {NEEDS_SHOWS.map(key => {
            const n = needs?.[key];
            return n === undefined
              ? null
              : nav(
                  "needsYou",
                  p[key],
                  needsShowHref(key),
                  key,
                  <Count n={n} label={p[key]} />,
                  key,
                );
          })}
          {bugs &&
            nav(
              "bugs",
              p.bugs,
              hubPath.bugs(),
              "bugs",
              <Count
                n={bugsWaiting}
                label={p.bugsWaiting(bugsWaiting)}
                testId="hub-bugs-waiting"
              />,
            )}
        </div>
      </nav>
      <RecentChats onNavigate={onNavigate} />
      <Link
        to={hubPath.settings()}
        onClick={onNavigate}
        aria-current={lit === "settings" ? "page" : undefined}
        className={`shrink-0 border-0 border-t border-solid border-border-light px-[18px] py-3 text-sm text-typography-900 no-underline hover:bg-gray-100 ${
          lit === "settings" ? "bg-primary-50 font-medium" : "font-normal"
        }`}
      >
        {p.settings}
      </Link>
    </aside>
  );
};

/**
 * The panel as a phone drawer (canvas: MenuMobile): 320px from the left over a dimmed page, with a
 * "Product Hub ×" row. A tap outside, Escape or following a link closes it. Board K §4: on a phone
 * the old Roadmap's Tools live here, at the foot of the drawer, not on the page top.
 */
export const HubDrawer: React.FC<{ needsYouCount: number; onClose: () => void }> = ({
  needsYouCount,
  onClose,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Revamp R1: every tool, as in the page top's Tools menu (Updates is one, so the bell stays up here).
  const tools = useToolLinks();
  const t = hubCopy.header;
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
        className="absolute inset-0 border-0 bg-black/50"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={p.label}
        className="absolute inset-y-0 left-0 flex w-[320px] max-w-[85vw] flex-col bg-white shadow-[2px_0_12px_rgba(0,0,0,0.25)]"
      >
        <div className="flex h-12 shrink-0 items-center gap-2 border-0 border-b border-solid border-border-light pl-[18px] pr-2">
          <span className="flex-1 text-sm font-semibold text-typography-900">{p.label}</span>
          <HubUpdatesBell place="panel" onNavigate={onClose} />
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
        {tools.length > 0 && (
          <nav
            aria-label={t.tools}
            data-testid="hub-drawer-tools"
            className="shrink-0 border-0 border-t border-solid border-border-light px-[18px] pb-3 pt-2.5"
          >
            <p className="m-0 text-xs font-semibold text-typography-700">{t.tools}</p>
            <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 p-0">
              {tools.map(link =>
                withToolGate(
                  link,
                  <li key={link.key}>
                    <Link
                      to={link.to}
                      onClick={onClose}
                      className="inline-flex min-h-9 items-center text-sm text-typography-900 no-underline hover:underline"
                    >
                      {link.label}
                      {link.leaves && (
                        <span aria-hidden className="ml-1 text-typography-700">
                          ↗
                        </span>
                      )}
                    </Link>
                  </li>,
                ),
              )}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
};

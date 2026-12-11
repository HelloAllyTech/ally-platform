import React, { Suspense, lazy, useEffect, useRef } from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";

import { BugsList } from "./bugs/BugsList";
import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy, shellCopy } from "./copy";
import { useMissedUpdates } from "./home/SinceAway";
import { hubIcon } from "./hubIcons";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { hubToolLinks } from "./HubTools";
import { HubUpdatesBell } from "./HubUpdatesBell";
import { InterviewsList, useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { NeedsQueue } from "./needs-you/NeedsQueue";
import { RoadmapList } from "./roadmap/RoadmapList";
import { useHubStrategy } from "./strategy/access";
import { StrategyPane } from "./strategy/StrategyPane";
import { UpdatesList } from "./updates/UpdatesList";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

const p = hubCopy.panel;

// The Manual's tree (chunk 10j) brings the old Manual's components: loaded only on Manual pages.
const ManualPane = lazy(() =>
  import("./manual/ManualPane").then(module => ({ default: module.ManualPane })),
);

/**
 * The Hub's left panel, the same on every Hub page (boards HubOppInList, HubListAll; 300px). Two
 * buttons at the top (New idea, Needs you with its count), the current one lit; then "Roadmap",
 * its view-and-search field and the one list of ideas and Opportunities (the Needs you queue on
 * Needs you). Settings is pinned at the bottom. On a phone the same panel opens as a drawer from the header's menu button.
 *
 * Board E (10 Dec): on desktop the panel collapses to the rail with `onCollapse`'s ‹, top-right
 * beside the grid (board K: the panel has no "Product Hub" line of its own; it is open until the
 * person collapses it, `shellPrefs.ts`). `roadmapFocus` (the rail's Roadmap icon) shows the
 * Roadmap list whatever page is open. Board F: the updates bell sits on the Updates row (or the
 * top row, for people without Product updates). Board H (11 Dec): the nav is a 3 × 2 grid, and on
 * desktop the panel's width is the person's to set by dragging its right edge (`HubPanelEdge`).
 */
export const HubPanel: React.FC<{
  needsYouCount: number;
  onNavigate?: () => void;
  onCollapse?: () => void;
  roadmapFocus?: boolean;
  className?: string;
}> = ({ needsYouCount, onNavigate, onCollapse, roadmapFocus = false, className = "" }) => {
  const { pathname } = useLocation();
  const tab = hubTabFor(pathname);
  // "New idea" is lit on the capture box only; an open idea lights nothing (canvas: Interview).
  const lit: HubTab | null = tab === "home" && pathname !== hubPath.home() ? null : tab;

  // Board H §1: a cell of the 3 × 2 nav grid. Lit: grey fill, medium weight; hover: a light fill
  // and an edge. A long label truncates, its full name in `title`.
  // 6px between icon, label and count (the board's 8px cut "Needs you" by 2px at 300px).
  const cellLook = (key: HubTab) =>
    lit === key
      ? "bg-gray-100 font-medium"
      : "font-normal hover:bg-background-secondary hover:outline hover:outline-1 hover:outline-gray-300";
  const nav = (
    key: HubTab,
    label: string,
    to: string,
    extra?: React.ReactNode,
    look: string = cellLook(key),
  ) => (
    <Link
      key={key}
      to={to}
      // "New idea" always opens a clean Home, not the last conversation (owner, 12-10).
      state={key === "home" ? { freshHome: Date.now() } : undefined}
      onClick={onNavigate}
      title={label}
      aria-current={lit === key ? "page" : undefined}
      data-testid={`hub-nav-${key}`}
      className={`relative flex h-9 min-w-0 items-center gap-1.5 px-2.5 text-base text-typography-900 no-underline ${look}`}
    >
      <span className="flex shrink-0">
        {hubIcon[key === "home" ? "newIdea" : (key as Exclude<HubTab, "home">)]}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {extra}
    </Link>
  );

  const interviews = useCanSeeInterviews();
  // The Product Manual (chunk 10j): the old route's toggle and permission here, its Roadmap role in
  // WithRoadmapRole below.
  const manual = useManualAccess().see;
  // Product updates (chunk 10k): the old page's gates, EDIT_BLOG and the product_updates toggle.
  const updates = useCanSeeUpdates().allowed;
  // Bugs (chunk 10l), for whoever could open the old Roadmap's Bugs tab. The count is the bugs
  // waiting on a decision, so only people who may decide (BUG_HUNTER_V2_VERDICTS) are counted for.
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const missedUpdates = useMissedUpdates().missed.length;
  // Strategy (11 Dec): the old Strategy page's gates, including a Roadmap role.
  const strategy = useHubStrategy().see;

  // Needs you keeps its queue of cards, Interviews its notes, Manual its contents, Updates its list;
  // everywhere else, the one Roadmap list. The rail's Roadmap icon opens straight to the list
  // whatever page is open (board E, state 3).
  const middleFor: HubTab = roadmapFocus ? "roadmap" : tab;
  let middle = <RoadmapList onNavigate={onNavigate} />;
  if (middleFor === "needsYou") middle = <NeedsQueue onNavigate={onNavigate} />;
  else if (middleFor === "interviews" && interviews)
    middle = <InterviewsList onNavigate={onNavigate} />;
  else if (middleFor === "manual" && manual) {
    middle = (
      <Suspense
        fallback={
          <div className="flex-1 px-[18px] py-3">
            <InlineLoading />
          </div>
        }
      >
        <ManualPane onNavigate={onNavigate} />
      </Suspense>
    );
  } else if (middleFor === "updates" && updates) middle = <UpdatesList onNavigate={onNavigate} />;
  else if (middleFor === "bugs" && bugs) middle = <BugsList onNavigate={onNavigate} />;
  else if (middleFor === "strategy" && strategy) middle = <StrategyPane onNavigate={onNavigate} />;

  // Board H §1: the nav as a 3 × 2 grid, filled down the left column, then the right, so Tab
  // follows the columns: New idea, Needs you, Interviews | Bugs, Updates, Manual. Someone who
  // can't see an item has no gap: the cells close up and the grid keeps half as many rows.
  const cells: React.ReactNode[] = [
    nav("home", p.newIdea, hubPath.home()),
    nav(
      "needsYou",
      p.needsYou,
      hubPath.needsYou(),
      needsYouCount > 0 ? (
        <span
          aria-label={hubCopy.header.needsYouCount(needsYouCount)}
          className="shrink-0 rounded-[10px] bg-destructive-500 px-[7px] py-px text-xs font-semibold text-white"
        >
          {needsYouCount}
        </span>
      ) : undefined,
    ),
  ];
  // User interviews (chunk 10e), for whoever could open them in the old Roadmap.
  if (interviews) cells.push(nav("interviews", p.interviews, hubPath.interviews()));
  if (bugs)
    cells.push(
      nav(
        "bugs",
        p.bugs,
        hubPath.bugs(),
        bugsWaiting > 0 ? (
          <span
            aria-label={p.bugsWaiting(bugsWaiting)}
            data-testid="hub-bugs-waiting"
            className="shrink-0 rounded-[10px] bg-background-tertiary px-[7px] py-px text-xs font-semibold text-typography-900"
          >
            {bugsWaiting}
          </span>
        ) : undefined,
      ),
    );
  // Product updates (chunk 10k). What you missed shows as a count bubble next to the label.
  if (updates)
    cells.push(
      nav(
        "updates",
        p.updates,
        hubPath.updates(),
        missedUpdates > 0 ? (
          <span
            aria-label={shellCopy.bell.label(missedUpdates)}
            data-testid="hub-updates-count"
            className="shrink-0 rounded-[10px] bg-primary-500 px-[7px] py-px text-xs font-semibold text-white"
          >
            {missedUpdates}
          </span>
        ) : undefined,
      ),
    );
  // Strategy comes last, after Manual (owner, 11 Dec): Needs you keeps its place.
  const strategyCell = strategy ? [nav("strategy", p.strategy, hubPath.strategy())] : [];
  const grid = (items: React.ReactNode[]) => (
    <nav
      aria-label={p.label}
      data-testid="hub-nav-grid"
      style={{ gridTemplateRows: `repeat(${Math.ceil(items.length / 2)}, 36px)` }}
      className={`relative grid shrink-0 grid-flow-col grid-cols-2 gap-x-1 pb-1.5 ${
        onCollapse ? "pl-2 pr-0 pt-1" : "px-2 pt-2.5"
      }`}
    >
      {items}
    </nav>
  );

  return (
    <aside
      data-testid="hub-panel"
      aria-label={p.label}
      className={`flex h-full min-h-0 w-full flex-col border-0 border-r border-solid border-border-light bg-white ${className}`}
    >
      {/* Board K: no "Product Hub" line (the page top names it); the panel starts with the grid,
          and ‹ keeps its place at the panel's top-right. */}
      <div className="flex shrink-0 items-start">
        <div className="min-w-0 flex-1">
          {manual ? (
            // The Manual also needs a Roadmap role (the old route's RoadmapGate); without one the
            // grid closes up as if it weren't there.
            <WithRoadmapRole fallback={grid([...cells, ...strategyCell])}>
              {grid([...cells, nav("manual", p.manual, hubPath.manual()), ...strategyCell])}
            </WithRoadmapRole>
          ) : (
            grid([...cells, ...strategyCell])
          )}
        </div>
        {onCollapse && (
          <span className="flex shrink-0 items-center pr-1 pt-1">
            {!updates && <HubUpdatesBell place="panel" onNavigate={onNavigate} />}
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
      {middle}
      <Link
        to={hubPath.settings()}
        onClick={onNavigate}
        aria-current={lit === "settings" ? "page" : undefined}
        className={`flex h-11 shrink-0 items-center gap-2.5 border-0 border-t border-solid border-border-light px-[18px] text-sm text-typography-900 no-underline hover:bg-gray-100 ${
          lit === "settings" ? "bg-gray-100 font-medium" : "font-normal"
        }`}
      >
        {hubIcon.settings}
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
  // Board F §2: without Product updates there is no Updates row, so the bell sits up here.
  const updates = useCanSeeUpdates().allowed;
  const { permissions, features } = useRoadmapAccess();
  const tools = hubToolLinks(permissions, features);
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
          {!updates && <HubUpdatesBell place="panel" onNavigate={onClose} />}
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
            <p className="m-0 mt-0.5 text-xs text-typography-700">{t.toolsLeave}</p>
            <ul className="m-0 mt-1 flex list-none flex-wrap gap-x-4 p-0">
              {tools.map(link => (
                <li key={link.key}>
                  <Link
                    to={link.to}
                    onClick={onClose}
                    className="inline-flex min-h-9 items-center text-sm text-typography-900 no-underline hover:underline"
                  >
                    {link.label}
                    <span aria-hidden className="ml-1 text-typography-700">
                      ↗
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </div>
  );
};

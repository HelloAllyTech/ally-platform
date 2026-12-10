import React, { Suspense, lazy, useEffect, useRef } from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";

import { BugsList } from "./bugs/BugsList";
import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy, shellCopy } from "./copy";
import { hubIcon } from "./hubIcons";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { HubUpdatesBell } from "./HubUpdatesBell";
import { InterviewsList, useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { NeedsQueue } from "./needs-you/NeedsQueue";
import { OldRoadmapTools } from "./OldRoadmapTools";
import { RoadmapList } from "./roadmap/RoadmapList";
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
 * Board E (10 Dec): on desktop the panel is open only when the person opens it from the rail's ☰;
 * `onCollapse` draws its "Product Hub ‹" row. `roadmapFocus` (the rail's Roadmap icon) shows the
 * Roadmap list whatever page is open. Board F: the updates bell sits on the Updates row (or the
 * top row, for people without Product updates), and the old Roadmap's tools above Settings.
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

  const nav = (key: HubTab, label: string, to: string, extra?: React.ReactNode) => (
    <Link
      to={to}
      // "New idea" always opens a clean Home, not the last conversation (owner, 12-10).
      state={key === "home" ? { freshHome: Date.now() } : undefined}
      onClick={onNavigate}
      aria-current={lit === key ? "page" : undefined}
      className={`flex h-9 items-center gap-2.5 px-2.5 text-[14px] text-typography-900 no-underline hover:bg-[#e8e8e8] ${
        lit === key ? "bg-[#e8e8e8] font-medium" : "font-normal"
      }`}
    >
      {hubIcon[key === "home" ? "newIdea" : (key as Exclude<HubTab, "home">)]}
      <span className="flex-1">{label}</span>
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

  return (
    <aside
      data-testid="hub-panel"
      aria-label={p.label}
      className={`flex h-full min-h-0 w-full flex-col border-0 border-r border-solid border-border-light bg-white ${className}`}
    >
      {onCollapse && (
        <div className="flex shrink-0 items-center justify-between pl-[18px] pr-2 pt-2">
          <span className="text-xs font-semibold text-typography-700">{p.label}</span>
          <span className="flex items-center">
            {!updates && <HubUpdatesBell place="panel" onNavigate={onNavigate} />}
            <button
              type="button"
              aria-label={shellCopy.rail.collapse}
              title={shellCopy.rail.collapse}
              onClick={onCollapse}
              data-testid="hub-panel-collapse"
              className="flex size-8 cursor-pointer items-center justify-center border-0 bg-transparent text-typography-700 hover:bg-[#e8e8e8]"
            >
              {hubIcon.collapse}
            </button>
          </span>
        </div>
      )}
      <nav
        aria-label={p.label}
        className={`flex shrink-0 flex-col px-2 pb-1.5 ${onCollapse ? "pt-1" : "pt-2.5"}`}
      >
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
        {/* User interviews (chunk 10e), for whoever could open them in the old Roadmap. */}
        {interviews && nav("interviews", p.interviews, hubPath.interviews())}
        {bugs &&
          nav(
            "bugs",
            p.bugs,
            hubPath.bugs(),
            bugsWaiting > 0 ? (
              <span
                aria-label={p.bugsWaiting(bugsWaiting)}
                data-testid="hub-bugs-waiting"
                className="rounded-[10px] bg-[#e0e0e0] px-[7px] py-px text-xs font-semibold text-typography-900"
              >
                {bugsWaiting}
              </span>
            ) : undefined,
          )}
        {/* Product updates (chunk 10k): after Bugs and before Manual. */}
        {updates && (
          <div className="relative flex items-center">
            <div className="min-w-0 flex-1">{nav("updates", p.updates, hubPath.updates())}</div>
            {/* Board F §2: the bell sits on the Updates row, beside its label. */}
            <HubUpdatesBell place="panel" onNavigate={onNavigate} />
          </div>
        )}
        {/* The Product Manual (chunk 10j), last: New idea, Needs you, Interviews, Bugs, Updates,
            Manual. Same gates as `/roadmap/manual`. */}
        {manual && <WithRoadmapRole>{nav("manual", p.manual, hubPath.manual())}</WithRoadmapRole>}
      </nav>
      {middle}
      <OldRoadmapTools onNavigate={onNavigate} />
      <Link
        to={hubPath.settings()}
        onClick={onNavigate}
        aria-current={lit === "settings" ? "page" : undefined}
        className={`flex h-11 shrink-0 items-center gap-2.5 border-0 border-t border-solid border-border-light px-[18px] text-sm text-typography-900 no-underline hover:bg-[#e8e8e8] ${
          lit === "settings" ? "bg-[#e8e8e8] font-medium" : "font-normal"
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
 * "Product Hub ×" row. A tap outside, Escape or following a link closes it.
 */
export const HubDrawer: React.FC<{ needsYouCount: number; onClose: () => void }> = ({
  needsYouCount,
  onClose,
}) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  // Board F §2: without Product updates there is no Updates row, so the bell sits up here.
  const updates = useCanSeeUpdates().allowed;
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
      </div>
    </div>
  );
};

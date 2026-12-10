import React, { Suspense, lazy, useEffect, useRef } from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";

import { BugsList } from "./bugs/BugsList";
import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy } from "./copy";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { InterviewsList, useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { NeedsQueue } from "./needs-you/NeedsQueue";
import { RoadmapList } from "./roadmap/RoadmapList";
import { UpdatesList } from "./updates/UpdatesList";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

const p = hubCopy.panel;

// The Manual's tree (chunk 10j) brings the old Manual's components: loaded only on Manual pages.
const ManualPane = lazy(() =>
  import("./manual/ManualPane").then(module => ({ default: module.ManualPane })),
);

type IconKey = "newIdea" | "needsYou" | "interviews" | "bugs" | "updates" | "manual" | "settings";

const icon: Record<IconKey, React.ReactNode> = {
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
  // A person with lines of notes beside them (board HubInterviewNote).
  interviews: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.8-3 3-4.6 5.5-4.6s4.7 1.6 5.5 4.6M15.5 6.5h5M15.5 10h5M17.5 13.5h3" />
    </svg>
  ),
  // A bug, drawn in the panel's stroke style (board HubBugs).
  bugs: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <rect x="7" y="7" width="10" height="13" rx="5" />
      <path d="M9 7.5a3 3 0 0 1 6 0M12 11v9M3 13h4M17 13h4M4 7l3 2M20 7l-3 2M4 20l3-2.5M20 20l-3-2.5" />
    </svg>
  ),
  // A page with a spark at its corner: what shipped (board HubUpdates).
  updates: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M5 4h9l5 5v11H5z" />
      <path d="M8.5 12.5h7M8.5 16h5M18.5 2.5v3M17 4h3" />
    </svg>
  ),
  // An open book (board HubManual).
  manual: (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13" />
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
 * The Hub's left panel, the same on every Hub page (boards HubOppInList, HubListAll; 300px). Two
 * buttons at the top (New idea, Needs you with its count), the current one lit; then "Roadmap",
 * its view-and-search field and the one list of ideas and Opportunities (the Needs you queue on
 * Needs you). Settings is pinned at the bottom. On a phone the same panel opens as a drawer from the header's menu button.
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
      // "New idea" always opens a clean Home, not the last conversation (owner, 12-10).
      state={key === "home" ? { freshHome: Date.now() } : undefined}
      onClick={onNavigate}
      aria-current={lit === key ? "page" : undefined}
      className={`flex h-9 items-center gap-2.5 px-2.5 text-[14px] text-typography-900 no-underline hover:bg-[#e8e8e8] ${
        lit === key ? "bg-[#e8e8e8] font-medium" : "font-normal"
      }`}
    >
      {icon[key === "home" ? "newIdea" : (key as IconKey)]}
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
  // everywhere else, the one Roadmap list.
  let middle = <RoadmapList onNavigate={onNavigate} />;
  if (tab === "needsYou") middle = <NeedsQueue onNavigate={onNavigate} />;
  else if (tab === "interviews" && interviews) middle = <InterviewsList onNavigate={onNavigate} />;
  else if (tab === "manual" && manual) {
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
  } else if (tab === "updates" && updates) middle = <UpdatesList onNavigate={onNavigate} />;
  else if (tab === "bugs" && bugs) middle = <BugsList onNavigate={onNavigate} />;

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
        {updates && nav("updates", p.updates, hubPath.updates())}
        {/* The Product Manual (chunk 10j), last: New idea, Needs you, Interviews, Bugs, Updates,
            Manual. Same gates as `/roadmap/manual`. */}
        {manual && <WithRoadmapRole>{nav("manual", p.manual, hubPath.manual())}</WithRoadmapRole>}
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

import React from "react";

import { Link, useLocation } from "react-router-dom";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy, shellCopy } from "./copy";
import { type HubIconKey, hubIcon } from "./hubIcons";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { HubUpdatesBell } from "./HubUpdatesBell";
import { useCanSeeInterviews } from "./interviews/InterviewsList";
import { WithRoadmapRole, useManualAccess } from "./manual/access";
import { useCanSeeUpdates } from "./updates/useHubUpdates";

const p = hubCopy.panel;
const r = shellCopy.rail;

const cell =
  "relative flex size-11 shrink-0 cursor-pointer items-center justify-center border-0 text-typography-900 no-underline hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500";

/** Its name on hover and keyboard focus, drawn as the boards draw it; the label is for readers. */
const Tip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span
    aria-hidden
    className="pointer-events-none absolute left-[50px] top-2 z-30 hidden whitespace-nowrap bg-gray-700 px-2 py-1 text-xs font-normal text-white group-focus-within:block group-hover:block"
  >
    {children}
  </span>
);

/** A count on an icon's corner: Needs you's red, Bugs' grey. */
const Count: React.FC<{ n: number; red?: boolean }> = ({ n, red }) => (
  <span
    aria-hidden
    className={`absolute right-0.5 top-0.5 rounded-[9px] px-[5px] text-xs font-semibold leading-4 ${
      red ? "bg-destructive-500 text-white" : "bg-background-tertiary text-typography-900"
    }`}
  >
    {n}
  </span>
);

/**
 * The left panel collapsed (board E, 10 Dec): a 56px rail of icons, the default on desktop. ☰
 * opens the full panel; the Roadmap icon opens it straight to the Roadmap list; the other icons go
 * to their pages. Each icon has its name as its label and on hover [FP-1738: navigation stays in
 * the same top-left place]. The old Roadmap's tools are not here: they are rare and leave the Hub.
 */
export const HubRail: React.FC<{
  needsYouCount: number;
  onOpen: () => void;
  onRoadmap: () => void;
}> = ({ needsYouCount, onOpen, onRoadmap }) => {
  const { pathname } = useLocation();
  const tab = hubTabFor(pathname);
  // As in the open panel: "New idea" is lit on Home's capture box only.
  const lit: HubTab | null = tab === "home" && pathname !== hubPath.home() ? null : tab;
  const interviews = useCanSeeInterviews();
  const manual = useManualAccess().see;
  const updates = useCanSeeUpdates().allowed;
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();

  const item = (
    key: HubTab,
    icon: HubIconKey,
    label: string,
    to: string,
    opts: { aria?: string; extra?: React.ReactNode } = {},
  ) => (
    <div className="group relative">
      <Link
        to={to}
        // "New idea" always opens a clean Home, not the last conversation (owner, 12-10).
        state={key === "home" ? { freshHome: Date.now() } : undefined}
        aria-label={opts.aria ?? label}
        aria-current={lit === key ? "page" : undefined}
        data-testid={`hub-rail-${key}`}
        className={`${cell} ${lit === key ? "bg-gray-100" : "bg-transparent"}`}
      >
        {hubIcon[icon]}
        {opts.extra}
      </Link>
      <Tip>{label}</Tip>
    </div>
  );

  return (
    <nav
      aria-label={p.label}
      data-testid="hub-rail"
      className="flex h-full w-14 shrink-0 flex-col items-center gap-0.5 border-0 border-r border-solid border-border-light bg-white py-1.5"
    >
      <div className="group relative">
        <button
          type="button"
          aria-label={r.openMenu}
          aria-expanded={false}
          onClick={onOpen}
          data-testid="hub-rail-open"
          className={`${cell} bg-transparent`}
        >
          {hubIcon.menu}
        </button>
        <Tip>{r.openMenu}</Tip>
      </div>
      <div aria-hidden className="mb-1.5 mt-0.5 h-px w-10 shrink-0 bg-background-tertiary" />
      {item("home", "newIdea", p.newIdea, hubPath.home())}
      {item("needsYou", "needsYou", p.needsYou, hubPath.needsYou(), {
        aria:
          needsYouCount > 0
            ? `${p.needsYou}, ${hubCopy.header.needsYouCount(needsYouCount)}`
            : p.needsYou,
        extra: needsYouCount > 0 ? <Count n={needsYouCount} red /> : undefined,
      })}
      {interviews && item("interviews", "interviews", p.interviews, hubPath.interviews())}
      {bugs &&
        item("bugs", "bugs", p.bugs, hubPath.bugs(), {
          aria: bugsWaiting > 0 ? `${p.bugs}, ${p.bugsWaiting(bugsWaiting)}` : p.bugs,
          extra: bugsWaiting > 0 ? <Count n={bugsWaiting} /> : undefined,
        })}
      {updates && item("updates", "updates", p.updates, hubPath.updates())}
      {manual && (
        <WithRoadmapRole>{item("manual", "manual", p.manual, hubPath.manual())}</WithRoadmapRole>
      )}
      <div aria-hidden className="mx-2 my-1.5 h-px w-10 shrink-0 bg-background-tertiary" />
      <div className="group relative">
        <button
          type="button"
          aria-label={r.roadmap}
          onClick={onRoadmap}
          data-testid="hub-rail-roadmap"
          className={`${cell} ${tab === "roadmap" ? "bg-gray-100" : "bg-transparent"}`}
        >
          {hubIcon.roadmap}
        </button>
        <Tip>{r.roadmapTip}</Tip>
      </div>
      <div className="mt-auto" />
      <HubUpdatesBell place="rail" />
      {item("settings", "settings", p.settings, hubPath.settings())}
    </nav>
  );
};

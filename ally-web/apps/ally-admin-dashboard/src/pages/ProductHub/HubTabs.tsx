import React from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import type { HubNeedsYouCount } from "@api/productHubNeedsYou";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy } from "./copy";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import { HubUpdatesBell } from "./HubUpdatesBell";
import {
  isNeedsShow,
  NEEDS_SHOW_PARAM,
  NEEDS_SHOWS,
  type NeedsShow,
  needsShowHref,
} from "./needs-you/NeedsWork";
import { useLitTabInView } from "./useLitTabInView";

const p = hubCopy.panel;

/** The tools that are Settings tabs (12-15): their pages light Settings. */
const SETTINGS_TOOLS: HubTab[] = ["interviews", "manual", "updates", "strategy"];

/** A count beside a tab: red for what waits on you, grey for bugs; nothing when none wait. */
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
      className={`ml-1.5 shrink-0 rounded-[10px] px-[7px] py-px text-xs font-semibold ${
        red ? "bg-destructive-500 text-white" : "bg-background-tertiary text-typography-900"
      }`}
    >
      {n}
    </span>
  ) : null;

const tabCls = (on: boolean) =>
  `inline-flex h-11 shrink-0 items-center whitespace-nowrap border-0 border-b-2 border-solid px-4 text-sm no-underline ${
    on
      ? "border-primary-500 font-semibold text-typography-900"
      : "border-transparent font-normal text-typography-700 hover:bg-gray-100 hover:text-typography-900"
  }`;

/**
 * The Hub's sections as a tab bar under the page title (12-15, owner: canvas "Layout ideas",
 * like the admin's Ally Learning tabs): Home · Roadmap · Needs you · Bugs, and Settings at the
 * right end with the missed-updates bell. It replaces the left panel, so the page gets the width.
 * On a phone the tabs scroll sideways. On Needs you, its lists (Questions, Edits to review…) are
 * a second row, each only where this ally-be counts it.
 */
export const HubTabs: React.FC<{
  needsYouCount: number;
  /** Revamp R7: the count split by list; older ally-be sends the total only. */
  needs?: HubNeedsYouCount;
}> = ({ needsYouCount, needs }) => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const tab = hubTabFor(pathname);
  // Home is lit on Home itself, and on an idea's chat (Home is where chats start). 12-15: the
  // tools are Settings tabs, so Settings is lit on their pages too.
  const lit: HubTab = SETTINGS_TOOLS.includes(tab) ? "settings" : tab;
  // Bugs (chunk 10l), for whoever could open the old Roadmap's Bugs tab.
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const show = new URLSearchParams(search).get(NEEDS_SHOW_PARAM);
  const shown: NeedsShow | null = isNeedsShow(show) ? show : null;
  const split = needs?.edits !== undefined;

  const row = React.useRef<HTMLElement>(null);
  useLitTabInView(row, lit);

  const tabLink = (key: HubTab, label: string, to: string, extra?: React.ReactNode) => (
    <Link
      key={key}
      to={to}
      onClick={e => {
        // Home always opens a clean Home, not the last conversation (owner, 12-10).
        if (key === "home" && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
          e.preventDefault();
          navigate(to, { state: { freshHome: Date.now() } });
        }
      }}
      aria-current={lit === key ? "page" : undefined}
      data-testid={`hub-nav-${key}`}
      className={tabCls(lit === key)}
    >
      {label}
      {extra}
    </Link>
  );

  const sub = (key: NeedsShow | null, label: string, to: string, n: number) => {
    const on = shown === key;
    return (
      <Link
        key={key ?? "questions"}
        to={to}
        aria-current={on ? "page" : undefined}
        data-testid={`hub-nav-${key ?? "questions"}`}
        className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap px-3 text-sm no-underline ${
          on
            ? "bg-primary-50 font-medium text-primary-600"
            : "text-typography-700 hover:bg-gray-100 hover:text-typography-900"
        }`}
      >
        {label}
        <Count n={n} red={key === null} label={`${label}: ${n}`} />
      </Link>
    );
  };

  return (
    <div data-testid="hub-tabs" className="shrink-0 bg-white">
      <nav
        ref={row}
        aria-label={p.label}
        className="flex items-center overflow-x-auto border-0 border-b border-solid border-border-light px-2 lg:px-4"
      >
        {tabLink("home", p.home, hubPath.home())}
        {tabLink("roadmap", p.roadmap, hubPath.roadmap())}
        {tabLink(
          "needsYou",
          p.needsYou,
          hubPath.needsYou(),
          <Count
            n={needsYouCount}
            red
            label={hubCopy.header.needsYouCount(needsYouCount)}
            testId="hub-needs-count"
          />,
        )}
        {bugs &&
          tabLink(
            "bugs",
            p.bugs,
            hubPath.bugs(),
            <Count n={bugsWaiting} label={p.bugsWaiting(bugsWaiting)} testId="hub-bugs-waiting" />,
          )}
        <span className="min-w-4 flex-1" />
        <span className="flex shrink-0 items-center">
          <HubUpdatesBell place="panel" />
        </span>
        {tabLink("settings", p.settings, hubPath.settings())}
      </nav>
      {/* HP11: Decisions is one list with a kind filter; the sub-row stays only on a list it opened. */}
      {lit === "needsYou" && shown && (
        <nav
          aria-label={p.needsYou}
          data-testid="hub-needs-tabs"
          className="flex items-center gap-1 overflow-x-auto border-0 border-b border-solid border-border-light px-3 py-1.5 lg:px-5"
        >
          {sub(
            null,
            p.questions,
            hubPath.needsYou(),
            split ? (needs?.questions ?? 0) : needsYouCount,
          )}
          {NEEDS_SHOWS.map(key => {
            const n = needs?.[key];
            return n === undefined ? null : sub(key, p[key], needsShowHref(key), n);
          })}
        </nav>
      )}
    </div>
  );
};

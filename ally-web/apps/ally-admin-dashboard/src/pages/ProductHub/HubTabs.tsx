import React from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import { Tag, TabNav, type TabNavItem } from "@ally-ui-mono/design-system";
import type { HubNeedsYouCount } from "@api/productHubNeedsYou";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy, shellCopy } from "./copy";
import { useMissedUpdates } from "./home/SinceAway";
import { type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import {
  isNeedsShow,
  NEEDS_SHOW_PARAM,
  NEEDS_SHOWS,
  type NeedsShow,
  needsShowHref,
} from "./needs-you/NeedsWork";
import { useLitTabInView } from "./useLitTabInView";
import { usePhone } from "./usePhone";

const p = hubCopy.panel;

/** The tools that are Settings tabs (12-15): their pages light Settings. */
const SETTINGS_TOOLS: HubTab[] = ["interviews", "manual", "updates", "strategy", "pmAgent"];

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
 * like the admin's Ally Learning tabs): Home · Notes (12-22) · Roadmap · Needs you · Bugs, and Settings at the
 * right end. It replaces the left panel, so the page gets the width.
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
  // 12-22: the updates bell moved into Settings › Notifications; a count on Settings says so.
  const updatesMissed = useMissedUpdates().missed.length;
  const show = new URLSearchParams(search).get(NEEDS_SHOW_PARAM);
  const shown: NeedsShow | null = isNeedsShow(show) ? show : null;
  const split = needs?.edits !== undefined;

  const row = React.useRef<HTMLElement>(null);
  useLitTabInView(row, lit);
  const phone = usePhone();
  const v2 = useDesignSystemV2();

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

  // 12-18: on a phone the sections are in the Menu drawer (`HubSections`), and Decisions' lists
  // are one select, so nothing here scrolls sideways.
  if (phone) {
    if (lit !== "needsYou" || !shown) return null;
    const options: { key: NeedsShow | null; label: string; n: number }[] = [
      {
        key: null,
        label: p.questions,
        n: split ? (needs?.questions ?? 0) : needsYouCount,
      },
      ...NEEDS_SHOWS.flatMap(key =>
        needs?.[key] === undefined ? [] : [{ key, label: p[key], n: needs[key] ?? 0 }],
      ),
    ];
    return (
      <div
        data-testid="hub-tabs"
        className="shrink-0 border-0 border-b border-solid border-border-light bg-white px-4 py-2"
      >
        <label className="flex items-center gap-3 text-sm text-typography-700">
          {p.show}
          <select
            value={shown ?? ""}
            onChange={e => {
              const key = e.target.value as NeedsShow | "";
              navigate(key ? needsShowHref(key) : hubPath.needsYou());
            }}
            data-testid="hub-needs-select"
            className="min-w-0 flex-1 border border-solid border-border-medium bg-white px-3 text-typography-900"
          >
            {options.map(o => (
              <option key={o.key ?? "questions"} value={o.key ?? ""}>
                {o.n > 0 ? `${o.label} (${o.n})` : o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    );
  }

  // The new design system's tab bar (toggle `design_system_v2`): the same sections and
  // counts as the old row below, drawn by the library. The Decisions sub-row is unchanged for now.
  const v2Item = (key: HubTab, label: string, to: string, badge?: React.ReactNode): TabNavItem => ({
    id: key,
    label,
    href: to,
    badge,
  });
  const v2Count = (n: number, tone: "danger" | "neutral", label: string, testId: string) =>
    n > 0 ? (
      <span aria-label={label} data-testid={testId}>
        <Tag tone={tone}>{n}</Tag>
      </span>
    ) : undefined;
  const v2Row = (
    <TabNav
      label={p.label}
      activeId={lit}
      onNavigate={(item, e) => {
        // Home always opens a clean Home, not the last conversation (owner, 12-10).
        navigate(item.href, item.id === "home" ? { state: { freshHome: Date.now() } } : undefined);
        e.currentTarget.blur();
      }}
      items={[
        v2Item("home", p.home, hubPath.home()),
        v2Item(
          "needsYou",
          p.needsYou,
          hubPath.needsYou(),
          v2Count(
            needsYouCount,
            "danger",
            hubCopy.header.needsYouCount(needsYouCount),
            "hub-needs-count",
          ),
        ),
        v2Item("roadmap", p.roadmap, hubPath.roadmap()),
        ...(bugs
          ? [
              v2Item(
                "bugs",
                p.bugs,
                hubPath.bugs(),
                v2Count(bugsWaiting, "neutral", p.bugsWaiting(bugsWaiting), "hub-bugs-waiting"),
              ),
            ]
          : []),
      ]}
      endItems={[
        v2Item(
          "settings",
          p.settings,
          hubPath.settings(),
          v2Count(
            updatesMissed,
            "neutral",
            shellCopy.bell.label(updatesMissed),
            "hub-settings-updates",
          ),
        ),
      ]}
    />
  );

  return (
    <div data-testid="hub-tabs" className={`shrink-0 ${v2 ? "bg-ds-paper" : "bg-white"}`}>
      {v2 && v2Row}
      {!v2 && (
        <nav
          ref={row}
          aria-label={p.label}
          className="flex items-center overflow-x-auto border-0 border-b border-solid border-border-light px-2 lg:px-4"
        >
          {tabLink("home", p.home, hubPath.home())}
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
          {tabLink("roadmap", p.roadmap, hubPath.roadmap())}
          {bugs &&
            tabLink(
              "bugs",
              p.bugs,
              hubPath.bugs(),
              <Count
                n={bugsWaiting}
                label={p.bugsWaiting(bugsWaiting)}
                testId="hub-bugs-waiting"
              />,
            )}
          <span className="min-w-4 flex-1" />
          {tabLink(
            "settings",
            p.settings,
            hubPath.settings(),
            <Count
              n={updatesMissed}
              label={shellCopy.bell.label(updatesMissed)}
              testId="hub-settings-updates"
            />,
          )}
        </nav>
      )}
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

/**
 * The Hub's sections as a list, for the phone's Menu drawer (12-18): the tab row's sections, one
 * per thumb-sized row with its count, the page you're on marked. Following one closes the drawer.
 */
export const HubSections: React.FC<{ needsYouCount: number; onNavigate?: () => void }> = ({
  needsYouCount,
  onNavigate,
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = hubTabFor(pathname);
  const lit: HubTab = SETTINGS_TOOLS.includes(tab) ? "settings" : tab;
  const bugs = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  const rows: { key: HubTab; label: string; to: string; n?: number; red?: boolean }[] = [
    { key: "home", label: p.home, to: hubPath.home() },
    { key: "needsYou", label: p.needsYou, to: hubPath.needsYou(), n: needsYouCount, red: true },
    { key: "roadmap", label: p.roadmap, to: hubPath.roadmap() },
    ...(bugs ? [{ key: "bugs" as HubTab, label: p.bugs, to: hubPath.bugs(), n: bugsWaiting }] : []),
    { key: "settings", label: p.settings, to: hubPath.settings() },
  ];
  return (
    <nav aria-label={p.sections} data-testid="hub-sections">
      <ul className="m-0 list-none border-0 border-b border-solid border-border-light p-0 py-1">
        {rows.map(row => (
          <li key={row.key}>
            <Link
              to={row.to}
              aria-current={lit === row.key ? "page" : undefined}
              data-testid={`hub-section-${row.key}`}
              onClick={e => {
                onNavigate?.();
                if (row.key === "home" && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
                  e.preventDefault();
                  navigate(row.to, { state: { freshHome: Date.now() } });
                }
              }}
              className={`flex min-h-12 items-center gap-3 border-0 border-l-4 border-solid px-4 text-base no-underline ${
                lit === row.key
                  ? "border-primary-500 bg-primary-50 font-semibold text-typography-900"
                  : "border-transparent text-typography-900 hover:bg-gray-100"
              }`}
            >
              <span className="flex-1">{row.label}</span>
              <Count n={row.n ?? 0} red={row.red} label={`${row.label}: ${row.n ?? 0}`} />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
};

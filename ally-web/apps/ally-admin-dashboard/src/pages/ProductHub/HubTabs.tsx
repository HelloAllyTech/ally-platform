import React from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";

import { Select, TabNav, Tag, type TabNavItem } from "@ally-ui-mono/design-system";
import type { HubNeedsYouCount } from "@api/productHubNeedsYou";

import { useBugsWaitingCount, useHubBugs } from "./bugs/useHubBugs";
import { hubCopy } from "./copy";
import { decisionFeedFor, type HubTab, hubPath, hubTabFor } from "./hubRoutes";
import {
  isNeedsShow,
  NEEDS_SHOW_PARAM,
  type NeedsShow,
  needsShowHref,
} from "./needs-you/NeedsWork";
import { usePrdWaitingCount } from "./needs-you/useDecisionsTotal";
import { useSeesSettings } from "./settings/access";
import { useLitTabInView } from "./useLitTabInView";
import { usePhone } from "./usePhone";

const p = hubCopy.panel;

/** Decisions' two places in the phone's picker, beside the lists `NeedsShow` names. */
const PRDS = "__prds";
const QUESTIONS = "__questions";

/** Where Decisions opens: PRDs, unless only questions wait on me. */
const decisionsHome = (prds: number, questions: number) =>
  prds > 0 || questions === 0 ? hubPath.prds() : hubPath.needsYou();

/** The tools that are Settings tabs (12-15): their pages light Settings. */
const SETTINGS_TOOLS: HubTab[] = ["bugs", "interviews", "manual", "updates", "strategy", "pmAgent"];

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
      className={`ml-1.5 shrink-0 rounded-ds-full px-ds-2 py-px text-xs font-semibold ${
        red ? "bg-destructive-500 text-white" : "bg-background-tertiary text-typography-900"
      }`}
    >
      {n}
    </span>
  ) : null;

/**
 * The Hub's sections as a tab bar under the page title (12-15, owner: canvas "Layout ideas",
 * like the admin's Ally Learning tabs): Ideas · Decisions · Roadmap, and Settings at the right end
 * (12-30, owner). It replaces the left panel, so the page gets the width.
 * Under Decisions a second row has its two places, PRDs and Questions; a list opened from elsewhere
 * (Edits to review…) joins them while it is open.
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
  // Bugs are a Settings tool (12-30), so what waits there is counted on Settings.
  const bugsAllowed = useHubBugs().allowed;
  const bugsCount = useBugsWaitingCount();
  const bugsWaiting = bugsAllowed ? bugsCount : 0;
  const prds = usePrdWaitingCount();
  const questions = Math.max(0, needsYouCount - prds);
  const feed = decisionFeedFor(pathname);
  const seesSettings = useSeesSettings();
  const show = new URLSearchParams(search).get(NEEDS_SHOW_PARAM);
  const shown: NeedsShow | null = isNeedsShow(show) ? show : null;

  const row = React.useRef<HTMLElement>(null);
  useLitTabInView(row, lit);
  const phone = usePhone();

  const sub = (key: NeedsShow | typeof feed, label: string, to: string, n: number) => {
    const on = key === (shown ?? feed);
    return (
      <Link
        key={key}
        to={to}
        aria-current={on ? "page" : undefined}
        data-testid={`hub-nav-${key}`}
        className={`inline-flex h-8 shrink-0 items-center whitespace-nowrap px-3 text-sm no-underline ${
          on
            ? "bg-primary-50 font-medium text-primary-600"
            : "text-typography-700 hover:bg-gray-100 hover:text-typography-900"
        }`}
      >
        {label}
        <Count n={n} red={key === "prds" || key === "questions"} label={`${label}: ${n}`} />
      </Link>
    );
  };

  // 12-18: on a phone the sections are in the Menu drawer (`HubSections`), and Decisions' places
  // are one select, so nothing here scrolls sideways.
  if (phone) {
    if (lit !== "needsYou") return null;
    const options = [
      { key: PRDS, label: p.prds, n: prds, to: hubPath.prds() },
      { key: QUESTIONS, label: p.questions, n: questions, to: hubPath.needsYou() },
      ...(shown
        ? [
            {
              key: shown as string,
              label: p[shown],
              n: needs?.[shown] ?? 0,
              to: needsShowHref(shown),
            },
          ]
        : []),
    ];
    return (
      <div
        data-testid="hub-tabs"
        className="shrink-0 border-0 border-b border-solid border-border-light bg-white px-4 py-2"
      >
        <label className="flex items-center gap-3 text-sm text-typography-700">
          {p.show}
          <span className="min-w-0 flex-1" data-testid="hub-needs-select">
            <Select
              aria-label={p.show}
              value={shown ?? (feed === "prds" ? PRDS : QUESTIONS)}
              onValueChange={v => {
                const to = options.find(o => o.key === v)?.to;
                if (to) navigate(to);
              }}
              options={options.map(o => ({
                value: o.key,
                label: o.n > 0 ? `${o.label} (${o.n})` : o.label,
              }))}
            />
          </span>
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
          decisionsHome(prds, questions),
          v2Count(
            needsYouCount,
            "danger",
            hubCopy.header.needsYouCount(needsYouCount),
            "hub-needs-count",
          ),
        ),
        v2Item("roadmap", p.roadmap, hubPath.roadmap()),
      ]}
      endItems={
        seesSettings
          ? [
              v2Item(
                "settings",
                p.settings,
                hubPath.settings(),
                v2Count(bugsWaiting, "neutral", p.bugsWaiting(bugsWaiting), "hub-bugs-waiting"),
              ),
            ]
          : []
      }
    />
  );

  return (
    <div data-testid="hub-tabs" className="shrink-0 bg-ds-paper">
      {v2Row}
      {lit === "needsYou" && (
        <nav
          aria-label={p.needsYou}
          data-testid="hub-needs-tabs"
          className="flex items-center gap-1 overflow-x-auto border-0 border-b border-solid border-border-light px-3 py-1.5 lg:px-5"
        >
          {sub("prds", p.prds, hubPath.prds(), prds)}
          {sub("questions", p.questions, hubPath.needsYou(), questions)}
          {shown && sub(shown, p[shown], needsShowHref(shown), needs?.[shown] ?? 0)}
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
  const bugsAllowed = useHubBugs().allowed;
  const bugsCount = useBugsWaitingCount();
  const prds = usePrdWaitingCount();
  const seesSettings = useSeesSettings();
  const rows: { key: HubTab; label: string; to: string; n?: number; red?: boolean }[] = [
    { key: "home", label: p.home, to: hubPath.home() },
    {
      key: "needsYou",
      label: p.needsYou,
      to: decisionsHome(prds, needsYouCount - prds),
      n: needsYouCount,
      red: true,
    },
    { key: "roadmap", label: p.roadmap, to: hubPath.roadmap() },
    // 12-25: not for someone who looks after no tab and can open no tool.
    ...(seesSettings
      ? [
          {
            key: "settings" as HubTab,
            label: p.settings,
            to: hubPath.settings(),
            n: bugsAllowed ? bugsCount : 0,
          },
        ]
      : []),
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

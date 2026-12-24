import React from "react";

import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";

import { Select } from "@ally-ui-mono/design-system";
import { useGetRoadmapMeRoleQuery } from "@api";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath, HUB_SEGMENTS } from "../hubRoutes";
import { type HubToolLink, useToolLinks, withToolGate } from "../HubTools";
import { HUB_SETTINGS_SECTIONS } from "./sections";
import { useManualAccess } from "../manual/access";
import { useLitTabInView } from "../useLitTabInView";
import { usePhone } from "../usePhone";

/** Radix Select cannot hold an empty value: the "Settings" title row is this stand-in. */
const NONE = "__none";

const s = hubCopy.settings;

/** Settings › one of the Hub's own sections, or one of the tools (12-15). */
type TabKey = string;

/** Which Settings tab a Hub address is on: a section's key, or a tool's. */
export const settingsTabFor = (pathname: string): TabKey | null => {
  const rest = pathname.replace(/^.*?\/product-hub\/?/, "");
  const [first, second] = rest.split("/");
  if (first === HUB_SEGMENTS.settings) return second || null;
  if (
    first === HUB_SEGMENTS.manual ||
    first === HUB_SEGMENTS.strategy ||
    first === HUB_SEGMENTS.pmAgent ||
    first === HUB_SEGMENTS.interviews ||
    first === HUB_SEGMENTS.updates
  ) {
    return first;
  }
  return null;
};

const tabCls = (on: boolean) =>
  `relative shrink-0 p-3 text-base no-underline ${
    on
      ? "border-0 border-b-2 border-solid border-ds-accent font-medium text-typography-900"
      : "border-0 border-b-2 border-solid border-transparent text-typography-700 hover:text-typography-900"
  }`;

const pairCls = (on: boolean) =>
  `inline-flex h-7 items-center px-3 text-sm no-underline ${
    on ? "bg-gray-900 text-white" : "bg-white text-typography-900 hover:bg-gray-100"
  }`;

/**
 * Settings' tabs (12-15, owner: canvas "Product Hub · design", Settings & tools). The Hub's own
 * sections first, then each tool the person can open: Manual and Strategy, and under More the PM
 * Agent, Interviews, Updates and the Old Roadmap import. The separate Tools menu is gone; each tool keeps the gate it had there, and
 * keeps its own address, so old links still open it. The Manual's settings are a switch away at the
 * right end of its tab. The old Roadmap itself is linked from its import's page, as before.
 */
export const SettingsTabs: React.FC = () => {
  const { pathname } = useLocation();
  const row = React.useRef<HTMLSpanElement>(null);
  useLitTabInView(row, pathname);
  const on = settingsTabFor(pathname);
  const tools = useToolLinks();
  const { manage: manualSettings } = useManualAccess();
  const tool = (key: string) => tools.find(t => t.key === key);
  const manualTool = tool("manual");

  const tab = (key: TabKey, label: string, to: string, lit = on === key) => (
    <Link
      key={key}
      to={to}
      aria-current={lit ? "page" : undefined}
      data-testid={`hub-settings-tab-${key}`}
      className={tabCls(lit)}
    >
      {label}
    </Link>
  );
  const toolTab = (link: HubToolLink | undefined, lit = on === link?.key) =>
    link ? withToolGate(link, tab(link.key, link.label, link.to, lit)) : null;

  // The Manual and its settings are one tab; the settings alone if the Manual can't be opened.
  const manualOn = on === "manual";
  const manual = manualTool
    ? toolTab(manualTool, manualOn)
    : manualSettings
      ? tab("manual", s.sections.manual, hubPath.settings("manual"))
      : null;

  let pair: React.ReactNode = null;
  if (manualOn && manualTool && manualSettings) {
    const inSettings = pathname.startsWith(hubPath.settings("manual"));
    pair = (
      <span
        role="group"
        aria-label={s.manualPair}
        data-testid="hub-settings-switch"
        className="flex border border-solid border-border-medium"
      >
        <Link
          to={hubPath.manual()}
          aria-current={!inSettings ? "page" : undefined}
          className={pairCls(!inSettings)}
        >
          {hubCopy.tools.manual}
        </Link>
        <Link
          to={hubPath.settings("manual")}
          aria-current={inSettings ? "page" : undefined}
          className={pairCls(inSettings)}
        >
          {s.title}
        </Link>
      </span>
    );
  }

  // The Agent tab only for people who edit Settings.
  const canEdit = !!useGetHubSettingsQuery().data?.canEdit;
  const own = HUB_SETTINGS_SECTIONS.filter(
    x => x.key !== "old-roadmap" && (x.key !== "agent" || canEdit),
  );
  const phone = usePhone();
  if (phone) return <PhoneSettingsPicker own={own} tools={tools} on={on} />;
  // 12-24: what is opened now and then sits under More.
  const more = [tool("pm-agent"), tool("interviews"), tool("updates")].filter(
    (t): t is HubToolLink => !!t,
  );
  return (
    <nav
      aria-label={s.nav}
      data-testid="hub-settings-tabs"
      className="flex shrink-0 items-center whitespace-nowrap border-0 border-b border-solid border-border-light bg-white px-3"
    >
      <span ref={row} className="flex min-w-0 items-center overflow-x-auto">
        {own.map(x => tab(x.key, x.label, hubPath.settings(x.key)))}
        {manual}
        {toolTab(tool("strategy"))}
      </span>
      {/* Outside the scrolling part, so its menu isn't cut off. */}
      <MoreTabs
        tools={more}
        on={on}
        oldRoadmap={{ label: s.sections.oldRoadmap, to: hubPath.settings("old-roadmap") }}
      />
      <span className="min-w-4 flex-1" />
      {pair && <span className="flex shrink-0 items-center py-1.5">{pair}</span>}
    </nav>
  );
};

/**
 * "More ▾" (12-24, drawing 4): the tools opened now and then and the Old Roadmap import. With one of
 * them open, the tab carries its name and is lit, so the row still says where you are.
 */
const MoreTabs: React.FC<{
  tools: HubToolLink[];
  on: TabKey | null;
  oldRoadmap: { label: string; to: string };
}> = ({ tools, on, oldRoadmap }) => {
  const ref = React.useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return undefined;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      ref.current?.querySelector("summary")?.focus();
    };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const item = (key: string, label: string, to: string) => (
    <Link
      key={key}
      to={to}
      aria-current={on === key ? "page" : undefined}
      data-testid={`hub-settings-tab-${key}`}
      onClick={() => setOpen(false)}
      className={`block px-4 py-3 text-base text-typography-900 no-underline hover:bg-background-secondary ${
        on === key ? "bg-primary-50 font-medium" : ""
      }`}
    >
      {label}
    </Link>
  );
  const lit = [...tools, { key: "old-roadmap", ...oldRoadmap }].find(t => t.key === on);
  return (
    <details ref={ref} open={open} className="relative shrink-0" data-testid="hub-settings-more">
      <summary
        onClick={e => {
          e.preventDefault();
          setOpen(!open);
        }}
        className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${tabCls(!!lit)}`}
      >
        {lit?.label ?? s.more} <span aria-hidden>▾</span>
      </summary>
      <div className="absolute right-0 top-full z-30 min-w-[220px] border border-solid border-border-medium bg-white shadow-lg md:left-0 md:right-auto">
        {tools.map(t => withToolGate(t, item(t.key, t.label, t.to)))}
        {item("old-roadmap", oldRoadmap.label, oldRoadmap.to)}
      </div>
    </details>
  );
};

/**
 * Settings' tabs on a phone (12-18, owner: "some options and tabs are not visible, they need
 * horizontal scrolling"): one full-width select with every tab in the same order and the same
 * gates, the Manual's settings as their own entry. Picking one opens it.
 */
const PhoneSettingsPicker: React.FC<{
  own: readonly { key: string; label: string }[];
  tools: HubToolLink[];
  on: TabKey | null;
}> = ({ own, tools, on }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { manage: manualSettings } = useManualAccess();
  const { data: role } = useGetRoadmapMeRoleQuery();
  const hasRole = !!role && role.role !== "none";
  const tool = (key: string) => {
    const link = tools.find(t => t.key === key);
    return link && (!link.needsRole || hasRole)
      ? [{ key: link.key, label: link.label, to: link.to }]
      : [];
  };
  const manualTool = tool("manual");
  const manualSettingsPath = hubPath.settings("manual");
  const items = [
    ...own.map(x => ({ key: x.key, label: x.label, to: hubPath.settings(x.key) })),
    ...manualTool,
    ...(manualSettings
      ? [
          {
            key: "manual-settings",
            label: manualTool.length ? s.manualSettings : s.sections.manual,
            to: manualSettingsPath,
          },
        ]
      : []),
    ...tool("strategy"),
    ...tool("pm-agent"),
    ...tool("interviews"),
    ...tool("updates"),
    { key: "old-roadmap", label: s.sections.oldRoadmap, to: hubPath.settings("old-roadmap") },
  ];
  const current = pathname.startsWith(manualSettingsPath) ? "manual-settings" : (on ?? "");
  return (
    <div
      data-testid="hub-settings-tabs"
      className="shrink-0 border-0 border-b border-solid border-border-light bg-white px-4 py-2"
    >
      <label className="sr-only" htmlFor="hub-settings-picker">
        {s.nav}
      </label>
      <span data-testid="hub-settings-picker">
        <Select
          id="hub-settings-picker"
          aria-label={s.nav}
          value={items.some(i => i.key === current) ? current : NONE}
          onValueChange={v => {
            const item = items.find(i => i.key === v);
            if (item) navigate(item.to);
          }}
          options={[
            ...(items.some(i => i.key === current) ? [] : [{ value: NONE, label: s.title }]),
            ...items.map(i => ({ value: i.key, label: i.label })),
          ]}
        />
      </span>
    </div>
  );
};

/** A tool's pages under Settings' tabs (12-15): the tabs, then the tool as it was. */
export const SettingsFrame: React.FC = () => (
  <div className="flex h-full min-h-0 flex-col">
    <SettingsTabs />
    <div className="min-h-0 flex-1">
      <Outlet />
    </div>
  </div>
);

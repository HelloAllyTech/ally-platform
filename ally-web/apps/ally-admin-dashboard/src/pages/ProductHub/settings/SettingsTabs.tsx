import React from "react";

import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";

import { useGetRoadmapMeRoleQuery } from "@api";
import { useGetHubSettingsQuery } from "@api/productHub";

import { hubCopy } from "../copy";
import { hubPath, HUB_SEGMENTS } from "../hubRoutes";
import { type HubToolLink, useToolLinks, withToolGate } from "../HubTools";
import { HUB_SETTINGS_SECTIONS } from "./sections";
import { useManualAccess } from "../manual/access";
import { useLitTabInView } from "../useLitTabInView";
import { usePhone } from "../usePhone";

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
      ? "font-medium text-typography-900 shadow-[inset_0_-2px_0_theme(colors.primary.500)]"
      : "text-typography-700 hover:text-typography-900"
  }`;

const pairCls = (on: boolean) =>
  `inline-flex h-7 items-center px-3 text-sm no-underline ${
    on ? "bg-gray-900 text-white" : "bg-white text-typography-900 hover:bg-gray-100"
  }`;

/**
 * Settings' tabs (12-15, owner: canvas "Product Hub · design", Settings & tools). The Hub's own
 * sections first, then each tool the person can open: Manual, Strategy, Interviews, Updates, and the
 * Old Roadmap import. The separate Tools menu is gone; each tool keeps the gate it had there, and
 * keeps its own address, so old links still open it. The Manual's settings are a switch away at the
 * right end of its tab. The old Roadmap itself is linked from its import's page, as before.
 */
export const SettingsTabs: React.FC = () => {
  const { pathname } = useLocation();
  const row = React.useRef<HTMLElement>(null);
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

  // Chunk 13g: the Hub agent's tab only for people who edit Settings.
  const canEdit = !!useGetHubSettingsQuery().data?.canEdit;
  const own = HUB_SETTINGS_SECTIONS.filter(
    x => x.key !== "old-roadmap" && ((x.key !== "hub-agent" && x.key !== "models") || canEdit),
  );
  const phone = usePhone();
  if (phone) return <PhoneSettingsPicker own={own} tools={tools} on={on} />;
  const toolTabs = [
    manual,
    toolTab(tool("strategy")),
    toolTab(tool("pm-agent")),
    toolTab(tool("interviews")),
    toolTab(tool("updates")),
  ];
  return (
    <nav
      ref={row}
      aria-label={s.nav}
      data-testid="hub-settings-tabs"
      className="flex shrink-0 items-center overflow-x-auto whitespace-nowrap border-0 border-b border-solid border-border-light bg-white px-3"
    >
      {own.map(x => tab(x.key, x.label, hubPath.settings(x.key)))}
      {toolTabs.some(Boolean) && (
        <span aria-hidden className="mx-2 h-5 w-px shrink-0 bg-border-light" />
      )}
      {toolTabs}
      {tab("old-roadmap", s.sections.oldRoadmap, hubPath.settings("old-roadmap"))}
      <span className="min-w-4 flex-1" />
      {pair && <span className="flex shrink-0 items-center py-1.5">{pair}</span>}
    </nav>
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
      <select
        id="hub-settings-picker"
        data-testid="hub-settings-picker"
        value={items.some(i => i.key === current) ? current : ""}
        onChange={e => {
          const item = items.find(i => i.key === e.target.value);
          if (item) navigate(item.to);
        }}
        className="w-full border border-solid border-border-medium bg-white px-3 font-semibold text-typography-900"
      >
        {!items.some(i => i.key === current) && <option value="">{s.title}</option>}
        {items.map(i => (
          <option key={i.key} value={i.key}>
            {i.label}
          </option>
        ))}
      </select>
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

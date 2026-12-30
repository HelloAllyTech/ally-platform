import React from "react";

import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";

import { Select, Tag } from "@ally-ui-mono/design-system";

import { hubCopy } from "../copy";
import { hubPath, HUB_SEGMENTS } from "../hubRoutes";
import { useLooksAfterSettings, useSettingsTools } from "./access";
import { HUB_SETTINGS_SECTIONS, METRICS_SECTION, WATCH_SECTION } from "./sections";
import { useManualAccess } from "../manual/access";
import { useShelf } from "../shelf/useShelf";
import { usePhone } from "../usePhone";

import type { HubToolLink } from "../HubTools";

/** Radix Select cannot hold an empty value: the "Settings" title row is this stand-in. */
const NONE = "__none";

const s = hubCopy.settings;

/** One of Settings' own tabs, or one of the tools. */
type TabKey = string;

/** Which Settings tab a Hub address is on: a section's key, or a tool's. */
export const settingsTabFor = (pathname: string): TabKey | null => {
  const rest = pathname.replace(/^.*?\/product-hub\/?/, "");
  const [first, second] = rest.split("/");
  if (first === HUB_SEGMENTS.settings) return second || null;
  if (
    first === HUB_SEGMENTS.bugs ||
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
 * Settings' tabs (12-25, canvas "Product Hub · design"): its own three for whoever looks after Settings, then one
 * Tools menu with every tool they can open and the Old Roadmap import under a line. Each tool keeps
 * its own gate and address, so old links still open it. The Manual's settings are a switch away at
 * the right end of its row.
 */
export const SettingsTabs: React.FC = () => {
  const { pathname } = useLocation();
  const on = settingsTabFor(pathname);
  const { mine } = useLooksAfterSettings();
  const { shelf } = useShelf();
  const own = mine ? HUB_SETTINGS_SECTIONS : shelf ? [METRICS_SECTION, WATCH_SECTION] : [];
  const opened = useSettingsTools();
  const { manage: manualSettings } = useManualAccess();
  const phone = usePhone();
  const canOpenManual = opened.some(t => t.key === "manual");
  // The Manual's settings alone, for someone who can't open the Manual itself.
  const tools: MenuTool[] =
    manualSettings && !canOpenManual
      ? [
          ...opened,
          {
            key: "manual",
            label: s.sections.manual,
            about: hubCopy.tools.about.manual,
            to: hubPath.settings("manual"),
          },
        ]
      : opened;
  if (phone)
    return (
      <PhoneSettingsPicker
        own={own}
        tools={tools}
        on={on}
        manualPair={manualSettings && canOpenManual}
      />
    );

  const inSettings = pathname.startsWith(hubPath.settings("manual"));
  return (
    <nav
      aria-label={s.nav}
      data-testid="hub-settings-tabs"
      className="flex shrink-0 items-center whitespace-nowrap border-0 border-b border-solid border-border-light bg-white px-3"
    >
      {own.map(x => (
        <Link
          key={x.key}
          to={hubPath.settings(x.key)}
          aria-current={on === x.key ? "page" : undefined}
          data-testid={`hub-settings-tab-${x.key}`}
          className={tabCls(on === x.key)}
        >
          {x.label}
        </Link>
      ))}
      <ToolsMenu tools={tools} on={on} />
      <span className="min-w-4 flex-1" />
      {on === "manual" && canOpenManual && manualSettings && (
        <span
          role="group"
          aria-label={s.manualPair}
          data-testid="hub-settings-switch"
          className="my-1.5 flex shrink-0 border border-solid border-border-medium"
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
      )}
    </nav>
  );
};

type MenuTool = Pick<HubToolLink, "key" | "label" | "about" | "to" | "waiting">;

/**
 * "Tools ▾": what each tool is, in a line. Inside one, the tab carries its name and is lit, so the
 * row still says where you are.
 */
const ToolsMenu: React.FC<{ tools: MenuTool[]; on: TabKey | null }> = ({ tools, on }) => {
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
  const item = (key: string, label: string, to: string, about?: string, waiting = 0) => (
    <Link
      key={key}
      to={to}
      aria-current={on === key ? "page" : undefined}
      aria-label={[label, waiting > 0 ? hubCopy.panel.bugsWaiting(waiting) : "", about ?? ""]
        .filter(Boolean)
        .join(". ")}
      data-testid={`hub-settings-tab-${key}`}
      onClick={() => setOpen(false)}
      className={`flex flex-col px-4 py-2.5 text-base text-typography-900 no-underline hover:bg-background-secondary ${
        on === key ? "bg-primary-50" : ""
      }`}
    >
      <span className="flex items-center gap-2">
        {label}
        {waiting > 0 && (
          <span aria-label={hubCopy.panel.bugsWaiting(waiting)}>
            <Tag tone="neutral">{waiting}</Tag>
          </span>
        )}
      </span>
      {about && <span className="text-sm text-typography-700">{about}</span>}
    </Link>
  );
  const oldRoadmap = { key: "old-roadmap", label: s.sections.oldRoadmap };
  const lit = [...tools, oldRoadmap].find(t => t.key === on);
  return (
    <details ref={ref} open={open} className="relative shrink-0" data-testid="hub-settings-tools">
      <summary
        onClick={e => {
          e.preventDefault();
          setOpen(!open);
        }}
        className={`cursor-pointer list-none [&::-webkit-details-marker]:hidden ${tabCls(!!lit)}`}
      >
        {lit?.label ?? s.tools} <span aria-hidden>▾</span>
      </summary>
      <div className="absolute left-0 top-full z-30 min-w-[280px] border border-solid border-border-medium bg-white py-1.5 shadow-lg">
        {tools.map(t => item(t.key, t.label, t.to, t.about, t.waiting))}
        <div
          className={
            tools.length ? "mt-1.5 border-0 border-t border-solid border-border-light pt-1.5" : ""
          }
        >
          {item(oldRoadmap.key, oldRoadmap.label, hubPath.settings(oldRoadmap.key))}
        </div>
      </div>
    </details>
  );
};

/**
 * Settings on a phone: one full-width select with the same tabs and tools in the same order, the
 * Manual's settings as their own entry. Picking one opens it.
 */
const PhoneSettingsPicker: React.FC<{
  own: readonly { key: string; label: string }[];
  tools: MenuTool[];
  on: TabKey | null;
  /** The Manual and its settings are both open to them. */
  manualPair: boolean;
}> = ({ own, tools, on, manualPair }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const manualSettingsPath = hubPath.settings("manual");
  const items = [
    ...own.map(x => ({ key: x.key, label: x.label, to: hubPath.settings(x.key) })),
    ...tools.flatMap(t => [
      { key: t.key, label: t.label, to: t.to },
      ...(t.key === "manual" && manualPair
        ? [{ key: "manual-settings", label: s.manualSettings, to: manualSettingsPath }]
        : []),
    ]),
    { key: "old-roadmap", label: s.sections.oldRoadmap, to: hubPath.settings("old-roadmap") },
  ];
  const current =
    manualPair && pathname.startsWith(manualSettingsPath) ? "manual-settings" : (on ?? "");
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

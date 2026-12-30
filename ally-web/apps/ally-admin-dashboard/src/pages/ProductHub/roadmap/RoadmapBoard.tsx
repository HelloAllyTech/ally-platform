import React, { useMemo, useState } from "react";

import { Link, Navigate, useSearchParams } from "react-router-dom";

import { Button as DsButton, Checkbox, Select } from "@ally-ui-mono/design-system";
import {
  type HubBetVerdict,
  type HubOpportunityRow,
  type HubRoadmap,
  type HubStage,
  useGetHubGoalsQuery,
  useGetHubRoadmapQuery,
} from "@api/productHubRoadmap";

import { boardCopy as c, parityCopy, roadmapCopy, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { HubSearch } from "../HubSearch";
import { initialsOf, useHubSignedIn } from "../useHubSignedIn";
import { usePhone } from "../usePhone";
import { VerdictTag } from "./OpportunityOutcome";

/** An Opportunity's stage; an older ally-be sends none (read as Opportunity). */
export const stageOf = (o: Pick<HubOpportunityRow, "stage">): HubStage => o.stage ?? "to_build";

/**
 * The Roadmap (revamp R4a/R4b, canvas "Roadmap", "Roadmap · list", "Roadmap · card"): every
 * Opportunity as a board, a column per stage, or as a list. A card or row opens its
 * Opportunity's page (12-24; the side panel is gone, and its old `?open=OPP-…` links go there).
 *
 * 12-22: ideas are not on the Roadmap, whether not started or in interview; they are in Recent
 * chats and the search. A card is amber after 7 days in its column.
 * Released holds every release, newest release first, three shown and "+ N more" for the rest
 * (12-15: the 482 old-Roadmap releases were hidden under Closed by a 30-day window). Closed holds
 * only Not pursuing and Archived, behind "Show closed".
 */
export type Column = "to_build" | "accepted" | "building" | "released" | "closed";
const OPEN_COLUMNS: Column[] = ["to_build", "accepted", "building", "released"];
const CLOSED: HubStage[] = ["not_pursuing", "archived"];
const SHOWN = 3;
const DAY = 86_400_000;
const STALE_DAYS = 7;

/** One card or row: an Opportunity. */
export interface BoardItem {
  key: string;
  code: string;
  title: string;
  col: Column;
  person: { userId: number; name: string | null } | null;
  since: string | null;
  goalId: string | null;
  /** 12-15: "In Builder · 2 PRs" once it was sent to Builder. */
  build?: string | null;
  /** 12-23: its place among every open Opportunity (1 is next); null once released or closed. */
  order?: number | null;
  reason?: string | null;
  /** 12-30: whether a release paid off, once that is known. */
  verdict?: HubBetVerdict | null;
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) || 0 : 0);

/** Whole days in its column, or null when ally-be doesn't say since when. */
export const daysIn = (since: string | null, now = Date.now()) =>
  since ? Math.max(0, Math.floor((now - ms(since)) / DAY)) : null;

const columnOf = (o: HubOpportunityRow): Column => {
  const s = stageOf(o);
  return CLOSED.includes(s) ? "closed" : (s as Column);
};

/** A released item is dated by its release (an imported one has no stage history of its own). */
const sinceOf = (o: HubOpportunityRow) =>
  (stageOf(o) === "released" ? (o.releasedAt ?? o.stageSince) : o.stageSince) ?? null;

/** Released and Closed are where items end up: they never go amber and show a date, not days. */
const settled = (col: Column) => col === "released" || col === "closed";

/** "13 Dec", or "15 Dec 2024" when it is not this year: old-Roadmap releases go back years. */
export const settledDate = (iso: string | null, now = new Date()): string => {
  const day = shortDate(iso);
  if (!day || !iso) return "";
  const year = new Date(iso).getFullYear();
  return year === now.getFullYear() ? day : `${day} ${year}`;
};

/** The board's cards, from the Roadmap feed. */
export const boardItems = (data: HubRoadmap | undefined): BoardItem[] => [
  ...(data?.items ?? []).map(o => ({
    key: o.code,
    code: o.code,
    title: o.title,
    col: columnOf(o),
    person: o.leader,
    since: sinceOf(o),
    goalId: o.goalId ?? null,
    order: o.order?.position ?? null,
    reason: o.order?.reason ?? null,
    verdict: o.result?.verdict ?? null,
    build: o.build ? parityCopy.buildCard.chip(o.build.prs.length, o.build.releaseReady) : null,
  })),
];

export const VIEW_PARAM = "view";
export const OPEN_PARAM = "open";
export const LEADER_PARAM = "leader";
export const GOAL_PARAM = "goal";
export const CLOSED_PARAM = "closed";

export const RoadmapBoard: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const { data: goals } = useGetHubGoalsQuery();
  const [params, setParams] = useSearchParams();
  const { userId: me } = useHubSignedIn();
  const view = params.get(VIEW_PARAM) === "list" ? "list" : "board";
  const leader = params.get(LEADER_PARAM) ?? "anyone";
  const goal = params.get(GOAL_PARAM) ?? "all";
  const showClosed = params.get(CLOSED_PARAM) === "1";
  const open = params.get(OPEN_PARAM);
  const phone = usePhone();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const set = (key: string, value: string | null) =>
    setParams(
      p => {
        const next = new URLSearchParams(p);
        if (value === null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  // What comes first at the top (12-23). Released, Closed and an older ally-be's items have no
  // place: newest in its column first; with no date either, the feed's order.
  const all = useMemo(
    () =>
      boardItems(data)
        .map((item, i) => ({ item, i }))
        .sort((a, b) => byOrder(a.item, b.item) || ms(b.item.since) - ms(a.item.since) || a.i - b.i)
        .map(x => x.item),
    [data],
  );
  const people = useMemo(() => {
    const seen = new Map<number, string>();
    for (const i of all)
      if (i.person && i.person.userId !== me) seen.set(i.person.userId, i.person.name ?? c.someone);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all, me]);

  const rows = all.filter(i => {
    if (!showClosed && i.col === "closed") return false;
    if (goal !== "all" && i.goalId !== goal) return false;
    if (leader === "anyone") return true;
    if (leader === "none") return !i.person;
    if (leader === "me") return i.person?.userId === me;
    return i.person?.userId === Number(leader);
  });

  // A leader's own list counts from 1; otherwise a card shows its place among everything open.
  const own = leader === "anyone" ? null : rows.filter(i => i.order);
  const placeOf = (i: BoardItem) => (own && i.order ? own.indexOf(i) + 1 : (i.order ?? null));

  const personName = (i: BoardItem) =>
    !i.person ? null : i.person.userId === me ? c.you : (i.person.name ?? c.someone);

  if (open) return <Navigate to={hubPath.opportunity(open)} replace />;
  if (isLoading)
    return <p className="m-0 p-6 text-sm text-typography-700">{roadmapCopy.loading}</p>;
  if (isError)
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{roadmapCopy.failed}</span>
        <DsButton variant="ghost" size="sm" onClick={() => refetch()}>
          {roadmapCopy.retry}
        </DsButton>
      </div>
    );

  // 12-25: accepting in Decisions goes straight to To Build, so the first column only
  // holds what someone moved back by hand. With nothing in it, filters aside, it isn't drawn.
  const movedBack = all.some(i => i.col === "to_build");
  const columns: Column[] = [
    ...OPEN_COLUMNS.filter(col => col !== "to_build" || movedBack),
    ...(showClosed ? (["closed"] as const) : []),
  ];
  const listed = view === "list" ? rows : [];
  // 12-18 (owner: "options need horizontal scrolling"): on a phone the filters fold under one
  // Filters button and open as a stacked panel; from md they sit on the row as before.
  const filterCount = Number(leader !== "anyone") + Number(goal !== "all") + Number(showClosed);
  const filters = (
    <>
      <label className="flex items-center gap-1.5 text-typography-700 max-md:justify-between max-md:gap-3">
        {c.leader}
        <span className="w-44 min-w-0 max-md:w-auto max-md:flex-1">
          <Select
            aria-label={c.leader}
            value={leader}
            onValueChange={v => set(LEADER_PARAM, v === "anyone" ? null : v)}
            options={[
              { value: "anyone", label: c.anyone },
              ...(me !== null ? [{ value: "me", label: c.you }] : []),
              { value: "none", label: c.noLeader },
              ...people.map(([id, name]) => ({ value: String(id), label: name })),
            ]}
          />
        </span>
      </label>
      {!!goals?.goals.length && (
        <label className="flex items-center gap-1.5 text-typography-700 max-md:justify-between max-md:gap-3">
          {c.goal}
          <span className="w-44 min-w-0 max-md:w-auto max-md:flex-1">
            <Select
              aria-label={c.goal}
              value={goal}
              onValueChange={v => set(GOAL_PARAM, v === "all" ? null : v)}
              options={[
                { value: "all", label: c.allGoals },
                ...goals.goals.map(g => ({ value: g.id, label: g.name })),
              ]}
            />
          </span>
        </label>
      )}
      <div className="flex items-center gap-1.5 text-typography-700 max-md:min-h-11 max-md:gap-3">
        <Checkbox
          label={c.showClosed}
          checked={showClosed}
          onCheckedChange={checked => set(CLOSED_PARAM, checked ? "1" : null)}
        />
      </div>
    </>
  );
  return (
    <div data-testid="hub-roadmap-board" className="relative flex min-h-full flex-col bg-gray-200">
      <div className="flex items-center gap-3 whitespace-nowrap px-4 py-2.5 text-sm md:flex-wrap md:px-6">
        <div
          role="group"
          aria-label={c.viewLabel}
          className="flex border border-solid border-border-medium"
        >
          {(["board", "list"] as const).map(v => (
            <DsButton
              key={v}
              variant={view === v ? "primary" : "ghost"}
              size="sm"
              aria-pressed={view === v}
              onClick={() => set(VIEW_PARAM, v === "list" ? "list" : null)}
            >
              {c.view[v]}
            </DsButton>
          ))}
        </div>
        {phone ? (
          <DsButton
            variant="secondary"
            size="sm"
            aria-expanded={filtersOpen}
            aria-controls="hub-roadmap-filters"
            data-testid="hub-roadmap-filters-button"
            onClick={() => setFiltersOpen(v => !v)}
          >
            {c.filters}
            {filterCount > 0 && (
              <span className="rounded-ds-full bg-gray-900 px-ds-2 text-xs font-semibold text-white">
                {filterCount}
              </span>
            )}
          </DsButton>
        ) : (
          filters
        )}
        <span className="flex-1" />
        <span className="hidden text-xs text-typography-700 2xl:inline">{c.amber}</span>
        {/* 12-15: the Hub's search lives here, and only here; narrow enough to stay on the row. */}
        <HubSearch className="relative hidden w-[240px] shrink-0 md:block xl:w-[280px]" />
        {/* HP11 (12-15): no "New Opportunity" here; every Opportunity starts as an idea. */}
      </div>

      {phone && filtersOpen && (
        <div
          id="hub-roadmap-filters"
          data-testid="hub-roadmap-filters"
          className="mx-4 mb-2.5 flex flex-col gap-3 border border-solid border-border-light bg-white p-4 text-sm [&_select]:min-w-0 [&_select]:max-w-[60%] [&_select]:flex-1"
        >
          {filters}
        </div>
      )}

      <div className="px-4 pb-2.5 md:hidden">
        <HubSearch phone focus={false} />
      </div>

      {all.length === 0 ? (
        <p
          data-testid="hub-roadmap-empty"
          className="m-0 px-4 py-6 text-sm text-typography-700 md:px-6"
        >
          {c.empty}
        </p>
      ) : view === "board" ? (
        <PhoneColumns
          columns={columns}
          counts={Object.fromEntries(
            columns.map(col => [col, rows.filter(i => i.col === col).length]),
          )}
          phone={phone}
        >
          {columns.map(col => (
            <BoardColumn
              key={col}
              col={col}
              items={rows.filter(i => i.col === col)}
              personName={personName}
              placeOf={placeOf}
            />
          ))}
        </PhoneColumns>
      ) : (
        <div className="relative px-4 pb-6 md:overflow-x-auto md:px-6">
          <table
            data-testid="hub-roadmap-list"
            className="w-full border-collapse border border-solid border-border-light bg-white text-sm md:min-w-[560px] max-md:block"
          >
            {/* A phone shows each row as a card (12-18): the title, then its code and stage; the
                days and the leader are on the card it opens. Nothing scrolls sideways. */}
            <thead className="max-md:hidden">
              <tr className="text-left text-xs text-typography-700">
                {[
                  c.cols.order,
                  c.cols.title,
                  c.cols.code,
                  c.cols.stage,
                  c.cols.days,
                  c.cols.leader,
                ].map((h, n) => (
                  <th
                    key={h}
                    className={`border-0 border-b border-solid border-border-light px-3 py-2 font-semibold ${
                      n > 3 ? "max-md:hidden" : ""
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="max-md:block">
              {[...listed]
                // Work still moving first, in the Roadmap's order (an older ally-be sends none:
                // longest in its stage first); then Released and Closed,
                // newest first, so hundreds of old releases never bury what is in flight.
                .sort(
                  (a, b) =>
                    Number(settled(a.col)) - Number(settled(b.col)) ||
                    byOrder(a, b) ||
                    (settled(a.col)
                      ? ms(b.since) - ms(a.since)
                      : (daysIn(b.since) ?? -1) - (daysIn(a.since) ?? -1)),
                )
                .map(i => {
                  const days = daysIn(i.since);
                  return (
                    <tr
                      key={i.key}
                      data-testid="hub-roadmap-row"
                      className={`border-0 border-b border-solid border-border-light last:border-b-0 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3`}
                    >
                      <td className="w-14 px-3 py-2 font-semibold text-typography-900 max-md:w-auto max-md:p-0">
                        {placeOf(i) ?? ""}
                      </td>
                      <td className="max-w-[420px] px-3 py-2 max-md:order-first max-md:min-w-0 max-md:max-w-full max-md:basis-full max-md:p-0 max-md:font-medium">
                        <ItemLink item={i}>{i.title}</ItemLink>
                        {i.reason && (
                          <span
                            title={i.reason}
                            className="block truncate text-xs font-normal text-typography-700"
                          >
                            {i.reason}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-typography-700 max-md:p-0">
                        {i.code}
                      </td>
                      <td className="px-3 py-2 max-md:p-0">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <StageTag col={i.col} />
                          {i.verdict && <VerdictTag verdict={i.verdict} />}
                        </span>
                      </td>
                      <td
                        className={`px-3 py-2 max-md:hidden ${
                          stale(i, days) ? "font-semibold text-warning-600" : "text-typography-900"
                        }`}
                      >
                        {settled(i.col) ? settledDate(i.since) : (days ?? "")}
                      </td>
                      <td className="px-3 py-2 text-typography-900 max-md:hidden">
                        {personName(i) ?? c.noLeader}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
          <p className="m-0 mt-2 text-xs text-typography-700">
            {c.listCount(rows.length, all.length, showClosed)}
          </p>
        </div>
      )}
    </div>
  );
};

/**
 * 12-15 (owner): the board on a phone, as Jira, Trello and Basecamp's card table do it: one column
 * at a time, full width, swiped sideways (it snaps to each column), with the columns as tabs above
 * it, each with its count; tapping one scrolls to it and the one in view is lit. Cards are tapped, never dragged. From
 * `md` up it is the desktop board: every column side by side, no tabs.
 *
 * 12-18 (owner: "tabs are not visible, they need horizontal scrolling"): on a phone the columns
 * are one select, with each column's count, and only the column picked shows, full width. Nothing
 * scrolls sideways.
 */
const PhoneColumns: React.FC<{
  columns: Column[];
  counts: Record<string, number>;
  phone?: boolean;
  children: React.ReactNode;
}> = ({ columns, counts, phone = false, children }) => {
  const scroller = React.useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState<Column>(columns[0]);
  const columnEl = (col: Column) =>
    scroller.current?.querySelector<HTMLElement>(`[data-board-col="${col}"]`) ?? null;
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft + el.clientWidth / 3;
    let lit = columns[0];
    for (const col of columns) {
      const c0 = columnEl(col);
      if (c0 && c0.offsetLeft - el.offsetLeft <= left) lit = col;
    }
    if (lit !== inView) setInView(lit);
  };
  const go = (col: Column) => {
    const el = scroller.current;
    const target = columnEl(col);
    if (!el || !target) return;
    el.scrollTo({ left: target.offsetLeft - el.offsetLeft - 16, behavior: "smooth" });
    setInView(col);
  };
  if (phone) {
    const picked = columns.includes(inView) ? inView : columns[0];
    return (
      <>
        <div className="px-4 pb-2" data-testid="hub-board-phone-tabs">
          <label className="flex items-center gap-3 text-sm text-typography-700">
            {c.columnLabel}
            <span className="min-w-0 flex-1" data-testid="hub-board-column-select">
              <Select
                aria-label={c.columnLabel}
                value={picked}
                onValueChange={v => setInView(v as Column)}
                options={columns.map(col => ({
                  value: col,
                  label: `${c.column[col].name} (${counts[col] ?? 0})`,
                }))}
              />
            </span>
          </label>
        </div>
        <div data-testid="hub-board-columns" className="flex flex-col px-4 pb-6">
          {React.Children.toArray(children).filter(
            child => React.isValidElement<{ col?: Column }>(child) && child.props.col === picked,
          )}
        </div>
      </>
    );
  }
  return (
    <>
      <div className="md:hidden" data-testid="hub-board-phone-tabs">
        <div
          role="tablist"
          aria-label={c.columnsLabel}
          className="flex gap-1.5 overflow-x-auto whitespace-nowrap px-4 pb-2"
        >
          {columns.map(col => (
            <DsButton
              key={col}
              variant={inView === col ? "primary" : "secondary"}
              size="sm"
              role="tab"
              aria-selected={inView === col}
              onClick={() => go(col)}
            >
              {c.column[col].name}
              <span className="text-xs opacity-80">{counts[col] ?? 0}</span>
            </DsButton>
          ))}
        </div>
      </div>
      <div
        ref={scroller}
        onScroll={onScroll}
        data-testid="hub-board-columns"
        className="flex min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-6 md:snap-none md:px-6"
      >
        {children}
      </div>
    </>
  );
};

/** Placed ones by their place; 0 when neither has one. */
const byOrder = (a: BoardItem, b: BoardItem) =>
  a.order || b.order
    ? (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER)
    : 0;

/** Amber after 7 days in a column that should move on (not Released or Closed). */
const stale = (i: BoardItem, days: number | null) =>
  days !== null && days > STALE_DAYS && !settled(i.col);

/** A card or a row opens its Opportunity's page. */
const ItemLink: React.FC<{
  item: BoardItem;
  className?: string;
  children: React.ReactNode;
}> = ({ item, className, children }) => (
  <Link
    to={hubPath.opportunity(item.code)}
    className={className ?? "text-left text-sm text-typography-900 no-underline hover:underline"}
  >
    {children}
  </Link>
);

const tagTone: Record<Column, string> = {
  to_build: "bg-primary-50 text-primary-600",
  accepted: "bg-purple-50 text-purple-700",
  building: "bg-purple-50 text-purple-700",
  released: "bg-success-50 text-success-700",
  closed: "bg-gray-100 text-typography-700",
};

const StageTag: React.FC<{ col: Column }> = ({ col }) => (
  <span className={`whitespace-nowrap px-1.5 py-0.5 text-xs ${tagTone[col]}`}>
    {c.column[col].name}
  </span>
);

const Avatar: React.FC<{ name: string }> = ({ name }) => (
  <span
    aria-hidden
    className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary-50 text-xs font-semibold text-primary-600"
  >
    {initialsOf(name)}
  </span>
);

const BoardColumn: React.FC<{
  col: Column;
  items: BoardItem[];
  personName: (i: BoardItem) => string | null;
  placeOf: (i: BoardItem) => number | null;
}> = ({ col, items, personName, placeOf }) => {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, SHOWN);
  return (
    <section
      aria-label={c.column[col].name}
      data-testid={`hub-board-${col}`}
      data-board-col={col}
      className="flex w-[calc(100vw-2rem)] shrink-0 snap-start flex-col gap-2 bg-gray-100 p-2 md:w-[220px] md:grow max-md:w-full max-md:gap-3 max-md:p-3"
    >
      <header className="px-1">
        <div className="flex items-baseline gap-2">
          <h2 className="m-0 flex-1 text-sm font-semibold text-typography-900">
            {c.column[col].name}
          </h2>
          <span className="text-xs text-typography-700">{items.length}</span>
        </div>
        <p className="m-0 text-xs text-typography-700">{c.column[col].about}</p>
      </header>
      {shown.map(i => {
        const who = personName(i);
        const place = placeOf(i);
        const days = daysIn(i.since);
        const amber = stale(i, days);
        return (
          <ItemLink
            key={i.key}
            item={i}
            className={`flex flex-col gap-1 border border-solid p-2.5 text-left no-underline ${
              amber
                ? "border-warning-300 bg-warning-50"
                : "border-border-light bg-white hover:border-border-medium"
            }`}
          >
            <span data-testid="hub-board-card" className="contents">
              <span className="text-sm font-medium text-typography-900">{i.title}</span>
              <span className="text-xs text-typography-700">
                {place && (
                  <span
                    data-testid="hub-board-place"
                    title={i.reason ?? undefined}
                    aria-label={c.order.place(place)}
                    className="mr-1.5 inline-block min-w-5 bg-gray-900 px-1.5 py-0.5 text-center font-semibold text-white"
                  >
                    {place}
                  </span>
                )}
                {i.code}
                {i.build && (
                  <span data-testid="hub-board-build" className="text-primary-600">
                    {" · "}
                    {i.build}
                  </span>
                )}
              </span>
              {i.verdict && (
                <span className="flex">
                  <VerdictTag verdict={i.verdict} />
                </span>
              )}
              <span className="mt-1 flex items-center gap-1.5 text-xs">
                {who ? (
                  <>
                    <Avatar name={i.person?.name ?? who} />
                    <span className="min-w-0 flex-1 truncate text-typography-900">{who}</span>
                  </>
                ) : (
                  // A released or closed item needs no leader any more: grey, not red.
                  <span
                    className={`flex-1 ${settled(col) ? "text-typography-700" : "text-destructive-600"}`}
                  >
                    {c.noLeader}
                  </span>
                )}
                {days !== null && (
                  <span
                    data-testid="hub-board-days"
                    className={`shrink-0 px-1.5 py-0.5 ${
                      amber
                        ? "bg-warning-100 font-semibold text-warning-700"
                        : "bg-gray-100 text-typography-700"
                    }`}
                  >
                    {settled(col) ? settledDate(i.since) : c.days(days)}
                  </span>
                )}
              </span>
            </span>
          </ItemLink>
        );
      })}
      {items.length > SHOWN && (
        <div className="self-start">
          <DsButton variant="ghost" size="sm" onClick={() => setAll(v => !v)}>
            {all ? c.fewer : c.more(items.length - SHOWN)}
          </DsButton>
        </div>
      )}
    </section>
  );
};

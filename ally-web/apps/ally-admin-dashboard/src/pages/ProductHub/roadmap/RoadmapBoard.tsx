import React, { useMemo, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubOpportunityRow,
  type HubRoadmap,
  type HubStage,
  useGetHubGoalsQuery,
  useGetHubOpportunityQuery,
  useGetHubRoadmapQuery,
  useHubOpportunityActionMutation,
  useOrderHubOpportunityMutation,
} from "@api/productHubRoadmap";

import { boardCopy as c, parityCopy, roadmapCopy, shortDate } from "../copy";
import { Button } from "../HubButton";
import { hubPath } from "../hubRoutes";
import { HubSearch } from "../HubSearch";
import { initialsOf, useHubSignedIn } from "../useHubSignedIn";
import { usePhone } from "../usePhone";
import { useSendToBuilder } from "./SendToBuilder";

/** An Opportunity's stage; an older ally-be sends none (read as To build). */
export const stageOf = (o: Pick<HubOpportunityRow, "stage">): HubStage => o.stage ?? "to_build";

/**
 * The Roadmap (revamp R4a/R4b, canvas "Roadmap", "Roadmap · list", "Roadmap · card"): every
 * Opportunity as a board, a column per stage, or as a list. A card opens a panel on the right (`?open=OPP-…`) with its leader, the case and who
 * shaped it, the way to its PRD and chat, and "Accept for building" for whoever may move it on.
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
      { replace: key !== OPEN_PARAM },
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

  if (isLoading)
    return <p className="m-0 p-6 text-sm text-typography-700">{roadmapCopy.loading}</p>;
  if (isError)
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{roadmapCopy.failed}</span>
        <Button kind="ghost" size="sm" onClick={() => refetch()}>
          {roadmapCopy.retry}
        </Button>
      </div>
    );

  const columns: Column[] = [...OPEN_COLUMNS, ...(showClosed ? (["closed"] as const) : [])];
  const listed = view === "list" ? rows : [];
  // 12-18 (owner: "options need horizontal scrolling"): on a phone the filters fold under one
  // Filters button and open as a stacked panel; from md they sit on the row as before.
  const filterCount = Number(leader !== "anyone") + Number(goal !== "all") + Number(showClosed);
  const filters = (
    <>
      <label className="flex items-center gap-1.5 text-typography-700 max-md:justify-between max-md:gap-3">
        {c.leader}
        <select
          value={leader}
          onChange={e => set(LEADER_PARAM, e.target.value === "anyone" ? null : e.target.value)}
          className="border border-solid border-border-medium bg-white px-1.5 py-1 text-sm text-typography-900"
        >
          <option value="anyone">{c.anyone}</option>
          {me !== null && <option value="me">{c.you}</option>}
          <option value="none">{c.noLeader}</option>
          {people.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {!!goals?.goals.length && (
        <label className="flex items-center gap-1.5 text-typography-700 max-md:justify-between max-md:gap-3">
          {c.goal}
          <select
            value={goal}
            onChange={e => set(GOAL_PARAM, e.target.value === "all" ? null : e.target.value)}
            className="max-w-[180px] border border-solid border-border-medium bg-white px-1.5 py-1 text-sm text-typography-900"
          >
            <option value="all">{c.allGoals}</option>
            {goals.goals.map(g => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex items-center gap-1.5 text-typography-700 max-md:min-h-11 max-md:gap-3">
        <input
          className="max-md:size-5"
          type="checkbox"
          checked={showClosed}
          onChange={e => set(CLOSED_PARAM, e.target.checked ? "1" : null)}
        />
        {c.showClosed}
      </label>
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
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => set(VIEW_PARAM, v === "list" ? "list" : null)}
              className={`cursor-pointer border-0 px-3.5 py-1.5 text-sm ${
                view === v ? "bg-gray-900 text-white" : "bg-white text-typography-900"
              }`}
            >
              {c.view[v]}
            </button>
          ))}
        </div>
        {phone ? (
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="hub-roadmap-filters"
            data-testid="hub-roadmap-filters-button"
            onClick={() => setFiltersOpen(v => !v)}
            className="flex cursor-pointer items-center gap-2 border border-solid border-border-medium bg-white px-3 text-sm text-typography-900"
          >
            {c.filters}
            {filterCount > 0 && (
              <span className="rounded-[10px] bg-gray-900 px-[7px] text-xs font-semibold text-white">
                {filterCount}
              </span>
            )}
          </button>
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
              open={open}
              personName={personName}
              placeOf={placeOf}
              onOpen={code => set(OPEN_PARAM, code)}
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
                      className={`border-0 border-b border-solid border-border-light last:border-b-0 max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-3 max-md:gap-y-1 max-md:px-4 max-md:py-3 ${
                        open === i.code ? "bg-primary-50" : ""
                      }`}
                    >
                      <td className="w-14 px-3 py-2 font-semibold text-typography-900 max-md:w-auto max-md:p-0">
                        {placeOf(i) ?? ""}
                      </td>
                      <td className="max-w-[420px] px-3 py-2 max-md:order-first max-md:min-w-0 max-md:max-w-full max-md:basis-full max-md:p-0 max-md:font-medium">
                        <ItemLink item={i} onOpen={code => set(OPEN_PARAM, code)}>
                          {i.title}
                        </ItemLink>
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
                        <StageTag col={i.col} />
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

      {open && (
        <CardPanel
          code={open}
          row={data?.items.find(o => o.code === open) ?? null}
          me={me}
          openCount={all.filter(i => i.order).length}
          canOrder={!!data?.canOrder}
          onClose={() => set(OPEN_PARAM, null)}
        />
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
            <select
              value={picked}
              onChange={e => setInView(e.target.value as Column)}
              data-testid="hub-board-column-select"
              className="min-w-0 flex-1 border border-solid border-border-medium bg-white px-3 font-semibold text-typography-900"
            >
              {columns.map(col => (
                <option key={col} value={col}>
                  {`${c.column[col].name} (${counts[col] ?? 0})`}
                </option>
              ))}
            </select>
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
            <button
              key={col}
              type="button"
              role="tab"
              aria-selected={inView === col}
              onClick={() => go(col)}
              className={`shrink-0 cursor-pointer border border-solid px-3 py-1.5 text-sm ${
                inView === col
                  ? "border-gray-900 bg-gray-900 text-white"
                  : "border-border-medium bg-white text-typography-900"
              }`}
            >
              {c.column[col].name}
              <span className="ml-1.5 text-xs opacity-80">{counts[col] ?? 0}</span>
            </button>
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

/** Opens the Opportunity in the panel. */
const ItemLink: React.FC<{
  item: BoardItem;
  onOpen: (code: string) => void;
  className?: string;
  children: React.ReactNode;
}> = ({ item, onOpen, className, children }) => (
  <button
    type="button"
    onClick={() => onOpen(item.code)}
    className={
      className ??
      "cursor-pointer border-0 bg-transparent p-0 text-left text-sm text-typography-900 hover:underline"
    }
  >
    {children}
  </button>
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
  open: string | null;
  personName: (i: BoardItem) => string | null;
  placeOf: (i: BoardItem) => number | null;
  onOpen: (code: string) => void;
}> = ({ col, items, open, personName, placeOf, onOpen }) => {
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
        const lit = open === i.code;
        const amber = stale(i, days);
        return (
          <ItemLink
            key={i.key}
            item={i}
            onOpen={onOpen}
            className={`flex cursor-pointer flex-col gap-1 border border-solid p-2.5 text-left no-underline ${
              lit
                ? "border-primary-500 bg-white"
                : amber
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
        <Button kind="ghost" size="sm" onClick={() => setAll(v => !v)} className="self-start">
          {all ? c.fewer : c.more(items.length - SHOWN)}
        </Button>
      )}
    </section>
  );
};

const STEPS: HubStage[] = ["to_build", "accepted", "building", "released"];

/** One Opportunity in the panel on the right (canvas "Roadmap · card"). */
const CardPanel: React.FC<{
  code: string;
  row: HubOpportunityRow | null;
  me: number | null;
  /** How many open Opportunities have a place, and whether I may change this one's. */
  openCount: number;
  canOrder: boolean;
  onClose: () => void;
}> = ({ code, row, me, openCount, canOrder, onClose }) => {
  const { data: o, isLoading, isError } = useGetHubOpportunityQuery(code);
  const [act, acting] = useHubOpportunityActionMutation();
  const stage: HubStage = o ? stageOf(o) : "to_build";
  const at = STEPS.indexOf(stage);
  const person = (p: { userId: number | null; name: string | null } | null | undefined) =>
    !p ? null : p.userId === me ? c.you : (p.name ?? c.someone);
  const raisedBy = o?.shapedBy.people.find(p => p.raisedIt) ?? row?.owner ?? null;
  const leader = o?.leader.current ?? null;
  // Accept for building: the leader (or whoever may move it on) once it has one; imported ones
  // move on the old Roadmap.
  const canAccept = !!o && stage === "to_build" && !!leader && !!o.can?.edit && !o.old;
  // 12-15: accepted and not in Builder yet: the panel's last button sends it.
  const canSend =
    !!o && (stage === "accepted" || stage === "building") && !o.build && !!o.can?.edit && !o.old;
  const toBuilder = useSendToBuilder(o, canSend);
  const shaped = o
    ? [
        o.shapedBy.people
          .map(p => person(p))
          .filter(Boolean)
          .join(", "),
        o.shapedBy.answers ? c.answers(o.shapedBy.answers) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const days = daysIn(row?.stageSince ?? null);
  let next: string | null = null;
  if (o && !leader && o.leader.decider.name)
    next = c.panel.choosesLeader(person(o.leader.decider) ?? o.leader.decider.name);
  else if (o && stage === "to_build" && leader) next = c.panel.accepts(person(leader) as string);

  const accept = () =>
    act({ code, action: "stage", body: { stage: "accepted" } })
      .unwrap()
      .then(() => toast.success(c.panel.accepted))
      .catch(e => toast.error(hubErrorMessage(e, c.panel.acceptFailed)));

  return (
    <>
      <button
        type="button"
        aria-label={c.close}
        onClick={onClose}
        className="fixed inset-0 z-20 cursor-default border-0 bg-gray-900/20 p-0"
      />
      <aside
        role="dialog"
        aria-label={row?.title ?? code}
        data-testid="hub-roadmap-panel"
        className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[460px] flex-col border-0 border-l border-solid border-border-light bg-white shadow-lg"
        onKeyDown={e => e.key === "Escape" && onClose()}
      >
        <div className="flex items-start gap-3 px-5 pt-5">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-xs text-typography-700">
              {[code, o?.type ?? row?.type].filter(Boolean).join(" · ")}
            </p>
            <h2 className="m-0 mt-1 font-serif text-xl font-normal text-typography-900">
              {o?.title ?? row?.title ?? code}
            </h2>
          </div>
          <button
            type="button"
            aria-label={c.close}
            onClick={onClose}
            autoFocus
            className="cursor-pointer border-0 bg-transparent p-1 text-lg leading-none text-typography-900"
          >
            ×
          </button>
        </div>
        {at >= 0 ? (
          <ol aria-label={c.stageLabel} className="m-0 mt-3 flex list-none gap-1 p-0 px-5">
            <li className="flex-1 border-0 border-t-[3px] border-solid border-primary-300 pt-1 text-xs text-typography-700">
              {c.interview}
            </li>
            {STEPS.map((s, i) => (
              <li
                key={s}
                aria-current={i === at ? "step" : undefined}
                className={`flex-1 border-0 border-t-[3px] border-solid pt-1 text-xs ${
                  i < at
                    ? "border-primary-300 text-typography-700"
                    : i === at
                      ? "border-primary-500 font-semibold text-primary-600"
                      : "border-gray-200 text-typography-700"
                }`}
              >
                {c.step[s as keyof typeof c.step]}
                {i === at && days !== null && (
                  <span className="block font-normal">{c.days(days)}</span>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <p className="m-0 mt-3 px-5 text-xs text-typography-700">
            <StageTag col="closed" />
          </p>
        )}
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto border-0 border-t border-solid border-border-light px-5 py-4 text-sm">
          {isLoading && <p className="m-0 text-typography-700">{roadmapCopy.loading}</p>}
          {isError && (
            <p className="m-0 text-typography-700" role="alert">
              {roadmapCopy.failed}
            </p>
          )}
          {o && (
            <>
              <dl className="m-0 grid grid-cols-[110px_1fr] gap-x-3 gap-y-2">
                <dt className="text-typography-700">{c.panel.leader}</dt>
                <dd className="m-0 text-typography-900">
                  {person(leader) ?? <span className="text-destructive-600">{c.noLeader}</span>}
                </dd>
                {raisedBy && (
                  <>
                    <dt className="text-typography-700">{c.panel.raisedBy}</dt>
                    <dd className="m-0 text-typography-900">{person(raisedBy)}</dd>
                  </>
                )}
                {o.details?.goal && (
                  <>
                    <dt className="text-typography-700">{c.panel.goal}</dt>
                    <dd className="m-0 text-typography-900">{o.details.goal.name}</dd>
                  </>
                )}
                {o?.build && (
                  <>
                    <dt className="text-typography-700">{parityCopy.buildCard.title}</dt>
                    <dd className="m-0 text-typography-900" data-testid="panel-build">
                      {parityCopy.buildCard.status(o.build.status, o.build.prs.length)}
                    </dd>
                  </>
                )}
                {next && (
                  <>
                    <dt className="text-typography-700">{c.panel.next}</dt>
                    <dd className="m-0 text-typography-900">{next}</dd>
                  </>
                )}
              </dl>
              {row?.order && (
                <OrderSection
                  code={code}
                  order={row.order}
                  openCount={openCount}
                  canOrder={canOrder}
                  who={person(row.order.setBy)}
                />
              )}
              {o.case && (
                <section className="mt-4">
                  <h3 className="m-0 mb-1 text-xs font-semibold text-typography-900">
                    {c.panel.case}
                  </h3>
                  <p className="m-0 whitespace-pre-line font-serif text-base text-typography-900">
                    {o.case}
                  </p>
                </section>
              )}
              {shaped && (
                <section className="mt-4">
                  <h3 className="m-0 mb-1 text-xs font-semibold text-typography-900">
                    {c.panel.shapedBy}
                  </h3>
                  <p className="m-0 text-typography-900">{shaped}</p>
                </section>
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-2 border-0 border-t border-solid border-border-light px-5 py-4">
          {/* 12-24: the PRD is read on the Opportunity's own page, with its
              chat beside it: no second way to the chat. */}
          {(canAccept || canSend) && (
            <Link
              to={hubPath.opportunityPrd(code)}
              className="flex flex-1 items-center justify-center border border-solid border-primary-500 px-3 py-2 text-sm text-primary-500 no-underline hover:bg-primary-50"
            >
              {c.panel.readPrd}
            </Link>
          )}
          {canAccept ? (
            <Button
              kind="primary"
              size="sm"
              disabled={acting.isLoading}
              onClick={accept}
              className="flex-1"
            >
              {c.panel.accept}
            </Button>
          ) : canSend ? (
            <Button
              kind="primary"
              size="sm"
              onClick={() => void toBuilder.send()}
              disabled={toBuilder.busy}
              data-testid="panel-send-to-builder"
              className="flex-1"
            >
              {parityCopy.toBuilder.send}
            </Button>
          ) : (
            <Link
              to={hubPath.opportunityPrd(code)}
              className="flex flex-1 items-center justify-center bg-primary-500 px-3 py-2 text-sm text-white no-underline hover:bg-primary-600"
            >
              {c.panel.readPrd}
            </Link>
          )}
        </div>
      </aside>
    </>
  );
};

/** 12-23: where it comes in the Roadmap's order, why, and a product owner's way to move it. */
const OrderSection: React.FC<{
  code: string;
  order: NonNullable<HubOpportunityRow["order"]>;
  openCount: number;
  canOrder: boolean;
  who: string | null;
}> = ({ code, order, openCount, canOrder, who }) => {
  const [move, moving] = useOrderHubOpportunityMutation();
  const o = c.order;
  const go = (position: number | null) =>
    move({ code, position })
      .unwrap()
      .then(() => toast.success(position === null ? o.released : o.moved))
      .catch(e => toast.error(hubErrorMessage(e, o.failed)));
  const button = (
    label: string,
    position: number | null,
    disabled = false,
    kind: "tertiary" | "ghost" = "tertiary",
  ) => (
    <Button
      kind={kind}
      size="sm"
      disabled={disabled || moving.isLoading}
      onClick={() => void go(position)}
    >
      {label}
    </Button>
  );
  return (
    <section className="mt-4" data-testid="hub-panel-order">
      <h3 className="m-0 mb-1 text-xs font-semibold text-typography-900">{o.label}</h3>
      <p className="m-0 text-typography-900">
        <strong>{o.of(order.position, openCount)}</strong>
        {order.reason ? ` · ${order.reason}` : ""}
      </p>
      <p className="m-0 text-xs text-typography-700">
        {who ? o.byPerson(who) : order.reason ? o.byAgent : o.notYet}
      </p>
      {canOrder && (
        <>
          <div className="mt-2 flex gap-2">
            {button(o.up, order.position - 1, order.position <= 1)}
            {button(o.down, order.position + 1, order.position >= openCount)}
          </div>
          {/* On its own line: three buttons don't fit the panel, least of all on a phone. */}
          <div className="mt-1">
            {who
              ? button(o.release, null, false, "ghost")
              : button(o.first, 1, order.position <= 1, "ghost")}
          </div>
        </>
      )}
    </section>
  );
};

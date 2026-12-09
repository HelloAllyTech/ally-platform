import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubIdeasQuery } from "@api/productHubIdeas";
import { useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";
import { useGetHubPieceSummariesQuery } from "@api/productHubPieces";
import { useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { listCopy as c } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import {
  LIST_GROUPS,
  LIST_VIEWS,
  type ListRow,
  type ListView,
  type StageTone,
  buildViews,
  readListView,
  saveListView,
  searchRows,
} from "./listModel";

const tone: Record<StageTone, string> = {
  grey: "bg-[#e0e0e0] text-[#393939]",
  blue: "bg-[#d0e2ff] text-[#0043ce]",
  red: "bg-[#fff1f1] text-[#a2191f]",
  green: "bg-[#defbe6] text-[#0e6027]",
  teal: "bg-[#d9fbfb] text-[#005d5d]",
  yellow: "bg-[#fcf4d6] text-[#684e00]",
};

// The chosen view, shared by every copy of the panel (desktop and the phone drawer) and by the old
// Roadmap address, which switches it to All Opportunities.
const listeners = new Set<() => void>();
export const setListView = (me: number | null, v: ListView) => {
  saveListView(me, v);
  listeners.forEach(l => l());
};
const useListView = (me: number | null): [ListView, (v: ListView) => void] => {
  const view = useSyncExternalStore(
    cb => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => readListView(me),
  );
  return [view, useCallback((v: ListView) => setListView(me, v), [me])];
};

/** One row (boards HubOppInList, HubListAll): title and a red dot, then its stage tag and meta. */
const Row: React.FC<{
  row: ListRow;
  open: boolean;
  flash: boolean;
  onNavigate?: () => void;
}> = ({ row, open, flash, onNavigate }) => {
  let bg = "border-transparent bg-white hover:bg-[#f4f4f4]";
  if (open) bg = "border-primary-500 bg-[#edf5ff]";
  else if (flash) bg = "border-transparent bg-[#defbe6]";
  return (
    <li>
      <Link
        to={row.href}
        onClick={onNavigate}
        aria-current={open ? "page" : undefined}
        data-testid="hub-list-row"
        data-flash={flash || undefined}
        className={`block border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-3.5 text-typography-900 no-underline transition-colors duration-700 ${bg}`}
      >
        {/* Chunk 10d: the title wraps to three lines and only then ends in "…"; full on hover. */}
        <span className="flex items-start gap-2">
          <span
            className="line-clamp-3 min-w-0 flex-1 break-words text-sm font-medium"
            title={row.title}
            data-testid="hub-list-title"
          >
            {row.title}
          </span>
          {row.waiting && (
            <span
              role="img"
              aria-label={c.waitingDot}
              className="mt-1.5 size-2 shrink-0 rounded-full bg-[#da1e28]"
            />
          )}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
          <span
            data-testid="hub-list-stage"
            className={`whitespace-nowrap px-1.5 py-px text-xs ${tone[row.stage.tone]}`}
          >
            {row.stage.label}
          </span>
          {row.meta && <span className="text-xs text-typography-700">{row.meta}</span>}
        </span>
      </Link>
    </li>
  );
};

const chevron = (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="shrink-0">
    <path d="M2 4l4 4 4-4" fill="#525252" />
  </svg>
);

/**
 * The left panel's "Roadmap": one full-width field and the list under it. Closed, the field says
 * the view and how many ("Mine 85 ▾"). Focused, it opens a menu of views in two groups (Yours,
 * Everyone) with the cursor in the field: typing narrows the menu and searches titles in the view;
 * Escape or picking a view closes it. Clearing the text shows the view's name again. The last view
 * is kept per person; Mine until they choose.
 */
export const RoadmapList: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { userId: me } = useHubSignedIn();
  const [view, setView] = useListView(me);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const { pathname } = useLocation();

  const ideas = useGetHubIdeasQuery(null);
  const roadmap = useGetHubRoadmapQuery();
  const pieces = useGetHubPieceSummariesQuery();
  const needs = useGetHubNeedsYouQuery();

  const views = useMemo(
    () =>
      buildViews({
        ideas: ideas.data ?? [],
        feed: roadmap.data?.items ?? [],
        pieces: pieces.data ?? [],
        needsYou: needs.data?.items ?? [],
        betDecisions: needs.data?.betDecisions ?? [],
        me,
      }),
    [ideas.data, roadmap.data, pieces.data, needs.data, me],
  );
  const loaded = !!ideas.data && !!roadmap.data;
  const rows = searchRows(views[view], query);

  // A row whose stage changes while the list is on screen (an idea becoming an Opportunity) is
  // lit for a moment where it is.
  const stages = useRef<Map<string, string> | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const flashTimer = useRef<number>();
  useEffect(() => {
    if (!loaded) return;
    const now = new Map(LIST_VIEWS.flatMap(v => views[v]).map(r => [r.key, r.stage.label]));
    const before = stages.current;
    stages.current = now;
    if (!before) return;
    const changed = [...now].filter(([k, s]) => before.has(k) && before.get(k) !== s);
    if (!changed.length) return;
    setFlash(new Set(changed.map(([k]) => k)));
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(new Set()), 2500);
  }, [views, loaded]);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  // The menu: views whose name matches the text; all of them when none does (the text is a search).
  const q = query.trim().toLowerCase();
  const named = LIST_VIEWS.filter(v => c.views[v].toLowerCase().includes(q));
  const menuViews = q && named.length ? named : LIST_VIEWS;
  const close = useCallback(() => {
    setOpen(false);
    setActive(0);
  }, []);
  const pick = (v: ListView) => {
    setView(v);
    // Typing a view's name was finding the view, not searching for it.
    if (q && named.includes(v)) setQuery("");
    close();
    inputRef.current?.blur();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, close]);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      inputRef.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, menuViews.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (q && !named.length) close();
      else pick(menuViews[active] ?? view);
    }
  };

  let body: React.ReactNode;
  if (rows.length) {
    body = (
      <ul className="m-0 list-none p-0 py-1">
        {rows.map(r => (
          <Row
            key={r.key}
            row={r}
            open={r.opens.some(o => pathname === o || pathname.startsWith(`${o}/`))}
            flash={flash.has(r.key)}
            onNavigate={onNavigate}
          />
        ))}
      </ul>
    );
  } else if (!loaded && (ideas.isError || roadmap.isError)) {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.failed}{" "}
        <button
          type="button"
          onClick={() => {
            void ideas.refetch();
            void roadmap.refetch();
          }}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  } else if (!loaded) {
    body = (
      <div className="px-4 py-3">
        <InlineLoading />
      </div>
    );
  } else {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {q ? c.noMatch(query.trim()) : c.empty[view]}
      </p>
    );
  }

  const count = (v: ListView) => (loaded ? views[v].length : null);
  const shownCount = loaded ? rows.length : null;

  return (
    <section
      data-testid="hub-list"
      aria-label={c.heading}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      <h2 className="m-0 shrink-0 px-[18px] pb-2 pt-3.5 text-xs font-semibold text-typography-700">
        {c.heading}
      </h2>
      <div
        ref={wrapRef}
        className="relative shrink-0 border-0 border-b border-solid border-border-light px-4 pb-2.5"
      >
        <div
          className={`flex h-9 cursor-text items-center border border-solid px-2.5 ${
            open
              ? "border-primary-500 bg-white shadow-[inset_0_0_0_1px_#0f62fe]"
              : "border-[#c6c6c6] bg-[#f4f4f4]"
          }`}
          onMouseDown={e => {
            if (e.target !== inputRef.current) {
              e.preventDefault();
              inputRef.current?.focus();
            }
          }}
        >
          <input
            ref={inputRef}
            role="combobox"
            aria-label={c.field}
            aria-expanded={open}
            aria-controls={open ? listboxId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={open ? `${listboxId}-${menuViews[active]}` : undefined}
            data-testid="hub-list-field"
            value={open || query ? query : ""}
            placeholder={open ? c.placeholder : c.views[view]}
            onFocus={() => {
              setOpen(true);
              setActive(q ? 0 : Math.max(0, LIST_VIEWS.indexOf(view)));
            }}
            onChange={e => {
              setQuery(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={onKey}
            className={`h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-typography-900 outline-none ${
              open ? "placeholder:text-[#8d8d8d]" : "font-medium placeholder:text-typography-900"
            }`}
          />
          {!open && query && (
            <span className="mr-2 shrink-0 text-xs text-[#6f6f6f]">in {c.views[view]}</span>
          )}
          {!open && shownCount !== null && (
            <span className="mr-2 text-xs text-[#6f6f6f]" data-testid="hub-list-count">
              {shownCount}
            </span>
          )}
          {chevron}
        </div>
        {open && (
          <div
            id={listboxId}
            role="listbox"
            aria-label={c.field}
            className="absolute inset-x-4 top-9 z-10 border border-t-0 border-solid border-primary-500 bg-white pb-1.5 pt-0.5 shadow-[0_6px_14px_rgba(0,0,0,0.15)]"
          >
            {LIST_GROUPS.map(g => {
              const vs = g.views.filter(v => menuViews.includes(v));
              if (!vs.length) return null;
              return (
                <div key={g.key} role="group" aria-label={c.groups[g.key]}>
                  <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[.3px] text-[#6f6f6f]">
                    {c.groups[g.key]}
                  </div>
                  {vs.map(v => (
                    <div
                      key={v}
                      id={`${listboxId}-${v}`}
                      role="option"
                      aria-selected={v === view}
                      tabIndex={-1}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => pick(v)}
                      onMouseEnter={() => setActive(menuViews.indexOf(v))}
                      className={`flex cursor-pointer px-3 py-[9px] text-sm ${
                        menuViews[active] === v ? "bg-[#e8e8e8]" : ""
                      } ${v === view ? "font-medium" : ""}`}
                    >
                      <span className="flex-1">{c.views[v]}</span>
                      <span className="text-xs text-[#6f6f6f]">{count(v) ?? ""}</span>
                    </div>
                  ))}
                </div>
              );
            })}
            <div className="mt-1 border-0 border-t border-solid border-border-light px-3 pb-0.5 pt-2 text-xs text-typography-700">
              {q && !named.length ? c.noViewMatch : c.hint}
            </div>
          </div>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>
    </section>
  );
};

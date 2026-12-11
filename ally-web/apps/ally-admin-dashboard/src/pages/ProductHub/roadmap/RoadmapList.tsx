import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Filter } from "@carbon/icons-react";
import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubIdeasQuery } from "@api/productHubIdeas";
import { useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";
import { useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { listCopy as c, stageLabel } from "../copy";
import { hubWatch } from "../hubLive";
import { useHubSignedIn } from "../useHubSignedIn";
import {
  LIST_KINDS,
  NO_FILTERS,
  type ListChoice,
  type ListFilters,
  type ListKind,
  type ListRow,
  type StageTone,
  buildLists,
  filterCount,
  filterOptions,
  filterRows,
  readListChoice,
  saveListChoice,
  searchRows,
} from "./listModel";
import { monthLabel } from "./OpportunityStage";

const tone: Record<StageTone, string> = {
  grey: "bg-background-tertiary text-gray-700",
  blue: "bg-primary-100 text-primary-600",
  red: "bg-destructive-50 text-destructive-600",
  green: "bg-success-50 text-success-600",
  teal: "bg-teal-50 text-teal-700",
  yellow: "bg-warning-50 text-warning-600",
};

// The chosen kind and filters, shared by every copy of the panel (desktop and the phone drawer).
// An old Roadmap address shows Opportunities for now without touching what the person chose.
const listeners = new Set<() => void>();
let shownKind: ListKind | null = null;
const notify = () => listeners.forEach(l => l());
export const setListChoice = (me: number | null, v: ListChoice) => {
  shownKind = null;
  saveListChoice(me, v);
  notify();
};
/** Shows Opportunities until the person picks a list; their saved choice stays as it was. */
export const showOpportunities = () => {
  shownKind = "opps";
  notify();
};
const useListChoice = (me: number | null): [ListChoice, ListKind, (v: ListChoice) => void] => {
  const subscribe = useCallback((cb: () => void) => {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, []);
  const choice = useSyncExternalStore(subscribe, () => readListChoice(me));
  const kind = useSyncExternalStore(subscribe, () => shownKind) ?? choice.kind;
  return [choice, kind, useCallback((v: ListChoice) => setListChoice(me, v), [me])];
};

/** One row (boards HubOppInList, HubListAll): title and a red dot, then its stage tag and meta. */
const Row: React.FC<{
  row: ListRow;
  open: boolean;
  flash: boolean;
  onNavigate?: () => void;
}> = ({ row, open, flash, onNavigate }) => {
  let bg = "border-transparent bg-white hover:bg-background-secondary";
  if (open) bg = "border-primary-500 bg-primary-50";
  else if (flash) bg = "border-transparent bg-success-50";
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
              className="mt-1.5 size-2 shrink-0 rounded-full bg-destructive-500"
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
    <path d="M2 4l4 4 4-4" fill="currentColor" className="text-typography-700" />
  </svg>
);

/** One checkbox in the filter panel. */
const Check: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm hover:bg-background-secondary">
    <input
      type="checkbox"
      checked={checked}
      onChange={e => onChange(e.target.checked)}
      className="mt-0.5 size-4 shrink-0 accent-primary-500"
    />
    <span className="min-w-0 break-words">
      {label}
      {hint && <span className="block text-xs text-typography-700">{hint}</span>}
    </span>
  </label>
);

const Group: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <fieldset className="m-0 border-0 border-t border-solid border-border-light p-0 py-1.5">
    <legend className="float-left w-full px-3 pb-1 pt-1 text-xs font-semibold uppercase tracking-[.3px] text-typography-500">
      {title}
    </legend>
    <div className="clear-both">{children}</div>
  </fieldset>
);

/** A long list of values (Type, Area, Planned month, Size), folded until opened. */
const Fold: React.FC<{ title: string; on: number; children: React.ReactNode }> = ({
  title,
  on,
  children,
}) => (
  <details className="group border-0 border-t border-solid border-border-light" open={on > 0}>
    <summary className="flex cursor-pointer list-none items-center gap-1.5 px-3 py-2 text-sm text-typography-900 [&::-webkit-details-marker]:hidden">
      <span className="flex-1">
        {title}
        {on > 0 && <span className="ml-1.5 text-xs text-primary-500">{on}</span>}
      </span>
      <span aria-hidden className="text-xs text-typography-700 group-open:rotate-180">
        ▾
      </span>
    </summary>
    <div role="group" aria-label={title} className="pb-1.5">
      {children}
    </div>
  </details>
);

const toggle = <T,>(list: T[], value: T, on: boolean) =>
  on ? [...list.filter(v => v !== value), value] : list.filter(v => v !== value);

const OPP_STAGES = [
  "to_build",
  "accepted",
  "building",
  "released",
  "not_pursuing",
  "archived",
] as const;

/**
 * The filters that fit the kind picked. For both: Mine, Waiting on me, Type and Area; notes add
 * their status; Opportunities add Stage, Leader, Planned month and Size. A choice whose values the
 * rows don't have (no area set anywhere) isn't offered.
 */
const FilterPanel: React.FC<{
  kind: ListKind;
  rows: ListRow[];
  filters: ListFilters;
  onChange: (f: ListFilters) => void;
}> = ({ kind, rows, filters: f, onChange }) => {
  const o = filterOptions(rows, f);
  const many = (
    key: "types" | "areas" | "months" | "sizes" | "leaders",
    title: string,
    options: { value: string; label: string }[],
  ) => {
    if (!options.length) return null;
    const boxes = options.map(x => (
      <Check
        key={x.value}
        label={x.label}
        checked={f[key].includes(x.value)}
        onChange={on => onChange({ ...f, [key]: toggle(f[key], x.value, on) })}
      />
    ));
    return key === "leaders" ? (
      <Group title={title}>{boxes}</Group>
    ) : (
      <Fold title={title} on={f[key].length}>
        {boxes}
      </Fold>
    );
  };
  const plain = (values: string[]) => values.map(v => ({ value: v, label: v }));
  const also = (
    <>
      <Check
        label={c.filters.mine}
        hint={c.filters.mineHint}
        checked={f.mine}
        onChange={on => onChange({ ...f, mine: on })}
      />
      <Check
        label={c.filters.waiting}
        checked={f.waiting}
        onChange={on => onChange({ ...f, waiting: on })}
      />
    </>
  );
  return (
    <>
      {kind === "notes" && (
        <>
          <div className="border-0 border-t border-solid border-border-light py-1.5">{also}</div>
          <Group title={c.filters.status}>
            <Check
              label={c.filters.open}
              checked={f.noteStates.includes("open")}
              onChange={on => onChange({ ...f, noteStates: toggle(f.noteStates, "open", on) })}
            />
            <Check
              label={c.filters.closed}
              checked={f.noteStates.includes("closed")}
              onChange={on => onChange({ ...f, noteStates: toggle(f.noteStates, "closed", on) })}
            />
          </Group>
        </>
      )}
      {kind === "opps" && (
        <>
          <Group title={c.filters.stage}>
            {OPP_STAGES.map(st => (
              <Check
                key={st}
                label={stageLabel[st]}
                checked={f.stages.includes(st)}
                onChange={on => onChange({ ...f, stages: toggle(f.stages, st, on) })}
              />
            ))}
          </Group>
          {many("leaders", c.filters.leader, o.leaders)}
          <Group title={c.filters.also}>{also}</Group>
        </>
      )}
      {many("types", c.filters.type, plain(o.types))}
      {many("areas", c.filters.area, plain(o.areas))}
      {kind === "opps" &&
        many(
          "months",
          c.filters.month,
          o.months.map(m => ({ value: m, label: monthLabel(m) })),
        )}
      {kind === "opps" && many("sizes", c.filters.size, plain(o.sizes))}
    </>
  );
};

/**
 * The left panel's "Roadmap": a picker with two lists, Notes and Opportunities, each with its count,
 * and a small Filters button beside it. Focused, the picker opens its two choices with the cursor in
 * the field: typing narrows them and searches titles in the list. The kind and each kind's filters
 * are kept per person; Notes on Mine until they choose.
 */
export const RoadmapList: React.FC<{ onNavigate?: () => void }> = ({ onNavigate }) => {
  const { userId: me } = useHubSignedIn();
  const [choice, kind, setChoice] = useListChoice(me);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const filtersId = useId();
  const { pathname } = useLocation();

  // Others move ideas and Opportunities on (and imports land) while the list is on screen: read it
  // again on focus and every so often (audit 12-10 #5). Its own changes refresh it at once.
  const ideas = useGetHubIdeasQuery(null, hubWatch(true));
  const roadmap = useGetHubRoadmapQuery(undefined, hubWatch(true));
  const needs = useGetHubNeedsYouQuery(undefined, hubWatch(false));

  const lists = useMemo(
    () =>
      buildLists({
        ideas: ideas.data ?? [],
        feed: roadmap.data?.items ?? [],
        needsYou: needs.data?.items ?? [],
        betDecisions: needs.data?.betDecisions ?? [],
        me,
      }),
    [ideas.data, roadmap.data, needs.data, me],
  );
  const loaded = !!ideas.data && !!roadmap.data;
  const filters = choice.filters[kind];
  const filtered = (k: ListKind) => filterRows(lists[k], choice.filters[k]);
  const rows = searchRows(filtered(kind), query);
  const on = filterCount(filters, kind);

  const pickKind = (k: ListKind) => setChoice({ ...choice, kind: k });
  const setFilters = (f: ListFilters) =>
    setChoice({ kind, filters: { ...choice.filters, [kind]: f } });

  // A row whose tag changes while the list is on screen (an idea becoming an Opportunity) is lit
  // for a moment where it is.
  const stages = useRef<Map<string, string> | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const flashTimer = useRef<number>();
  useEffect(() => {
    if (!loaded) return;
    const now = new Map([...lists.notes, ...lists.opps].map(r => [r.key, r.stage.label]));
    const before = stages.current;
    stages.current = now;
    if (!before) return;
    const changed = [...now].filter(([k, s]) => before.has(k) && before.get(k) !== s);
    if (!changed.length) return;
    setFlash(new Set(changed.map(([k]) => k)));
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(new Set()), 2500);
  }, [lists, loaded]);
  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  // The menu: the kinds whose name matches the text; both when none does (the text is a search).
  const q = query.trim().toLowerCase();
  const named = LIST_KINDS.filter(k => c.kinds[k].toLowerCase().includes(q));
  const menuKinds = q && named.length ? named : LIST_KINDS;
  const close = useCallback(() => {
    setOpen(false);
    setActive(0);
  }, []);
  const pick = (k: ListKind) => {
    pickKind(k);
    // Typing a list's name was finding the list, not searching for it.
    if (q && named.includes(k)) setQuery("");
    close();
    inputRef.current?.blur();
  };

  useEffect(() => {
    if (!open && !filtersOpen) return undefined;
    const onDown = (e: MouseEvent) => {
      if (open && !wrapRef.current?.contains(e.target as Node)) close();
      if (filtersOpen && !filtersRef.current?.contains(e.target as Node)) setFiltersOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, filtersOpen, close]);

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      inputRef.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive(a => Math.min(a + 1, menuKinds.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(a => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (q && !named.length) close();
      else pick(menuKinds[active] ?? kind);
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
  } else if (q) {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.noMatch(query.trim())}</p>;
  } else if (lists[kind].length) {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.emptyFiltered}{" "}
        <button
          type="button"
          onClick={() => setFilters(NO_FILTERS)}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.clearFilters}
        </button>
      </p>
    );
  } else {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.empty[kind]}</p>;
  }

  const count = (k: ListKind) => (loaded ? filtered(k).length : null);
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
      <div className="relative flex shrink-0 gap-1.5 border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <div ref={wrapRef} className="min-w-0 flex-1">
          <div
            className={`flex h-9 cursor-text items-center border border-solid px-2.5 ${
              open
                ? "border-primary-500 bg-white ring-1 ring-inset ring-primary-500"
                : "border-border-medium bg-background-secondary"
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
              aria-activedescendant={open ? `${listboxId}-${menuKinds[active]}` : undefined}
              data-testid="hub-list-field"
              value={open || query ? query : ""}
              placeholder={open ? c.placeholder : c.kinds[kind]}
              onFocus={() => {
                setOpen(true);
                setFiltersOpen(false);
                setActive(q ? 0 : Math.max(0, LIST_KINDS.indexOf(kind)));
              }}
              onChange={e => {
                setQuery(e.target.value);
                setActive(0);
                setOpen(true);
              }}
              onKeyDown={onKey}
              className={`h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-typography-900 outline-none ${
                open
                  ? "placeholder:text-neutral-400"
                  : "font-medium placeholder:text-typography-900"
              }`}
            />
            {!open && query && (
              <span className="mr-2 shrink-0 text-xs text-typography-500">in {c.kinds[kind]}</span>
            )}
            {!open && shownCount !== null && (
              <span className="mr-2 text-xs text-typography-500" data-testid="hub-list-count">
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
              className="absolute left-4 right-[58px] top-9 z-10 border border-t-0 border-solid border-primary-500 bg-white pb-1.5 pt-0.5 shadow-[0_6px_14px_rgba(0,0,0,0.15)]"
            >
              {menuKinds.map(k => (
                <div
                  key={k}
                  id={`${listboxId}-${k}`}
                  role="option"
                  aria-selected={k === kind}
                  tabIndex={-1}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => pick(k)}
                  onMouseEnter={() => setActive(menuKinds.indexOf(k))}
                  className={`flex cursor-pointer px-3 py-[9px] text-sm ${
                    menuKinds[active] === k ? "bg-gray-100" : ""
                  } ${k === kind ? "font-medium" : ""}`}
                >
                  <span className="flex-1">{c.kinds[k]}</span>
                  <span className="text-xs text-typography-500">{count(k) ?? ""}</span>
                </div>
              ))}
              <div className="mt-1 border-0 border-t border-solid border-border-light px-3 pb-0.5 pt-2 text-xs text-typography-700">
                {q && !named.length ? c.noKindMatch : c.hint}
              </div>
            </div>
          )}
        </div>
        {/* Escape closes the filters (from the button or inside them), not the phone drawer. */}
        <div
          ref={filtersRef}
          className="shrink-0"
          onKeyDown={e => {
            if (e.key === "Escape" && filtersOpen) {
              e.stopPropagation();
              setFiltersOpen(false);
            }
          }}
        >
          <button
            type="button"
            aria-label={on ? c.filters.on(on) : c.filters.button}
            title={c.filters.button}
            aria-expanded={filtersOpen}
            aria-controls={filtersOpen ? filtersId : undefined}
            data-testid="hub-list-filters"
            onClick={() => {
              close();
              setFiltersOpen(v => !v);
            }}
            className={`relative flex size-9 cursor-pointer items-center justify-center border border-solid ${
              filtersOpen ? "bg-gray-100" : "bg-background-secondary hover:bg-gray-100"
            } border-border-medium text-typography-900`}
          >
            <Filter size={16} aria-hidden />
            {on > 0 && (
              <span
                data-testid="hub-list-filter-count"
                className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary-500 px-1 text-xs font-semibold leading-none text-white"
              >
                {on}
              </span>
            )}
          </button>
          {filtersOpen && (
            <div
              id={filtersId}
              role="dialog"
              aria-label={c.filters.button}
              data-testid="hub-list-filter-panel"
              className="absolute inset-x-4 top-[38px] z-10 max-h-[70vh] overflow-y-auto border border-solid border-border-light bg-white shadow-[0_6px_14px_rgba(0,0,0,0.15)]"
            >
              <div className="flex items-center px-3 pb-1 pt-2.5">
                <span className="flex-1 text-sm font-semibold text-typography-900">
                  {c.filters.title[kind]}
                </span>
                <button
                  type="button"
                  disabled={!on}
                  onClick={() => setFilters(NO_FILTERS)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 disabled:cursor-default disabled:text-gray-300"
                >
                  {c.filters.clear}
                </button>
              </div>
              <FilterPanel kind={kind} rows={lists[kind]} filters={filters} onChange={setFilters} />
            </div>
          )}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{body}</div>
    </section>
  );
};

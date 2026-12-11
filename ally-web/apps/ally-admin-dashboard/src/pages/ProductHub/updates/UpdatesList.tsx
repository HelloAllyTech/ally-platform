import React, { useCallback, useEffect, useId, useRef, useState } from "react";

import { Filter } from "@carbon/icons-react";
import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import type { ProductUpdate, ProductUpdateKind } from "@api";
import { en } from "@constants";
import {
  getAudienceOptions,
  getKindOptions,
  getSurfaceOptions,
} from "@pages/ProductUpdates/options";

import { shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { updatesCopy as c } from "./copy";
import {
  NO_UPDATE_FILTERS,
  UPDATES_VIEWS,
  type UpdatesFilters,
  type UpdatesView,
  updateFilterCount,
  useHubUpdatesList,
} from "./useHubUpdates";

const chip = "whitespace-nowrap px-1.5 py-px text-xs";
const KIND_TONE: Record<ProductUpdateKind, string> = {
  new: "bg-primary-100 text-primary-600",
  improved: "bg-teal-50 text-teal-700",
  fixed: "bg-success-50 text-success-600",
};
const GREEN = "bg-success-50 text-success-600";
const GREY = "bg-background-tertiary text-gray-700";

/** "Public · Web app, Mobile app · 8 Dec": audience, surfaces and the day it went live. */
const metaLine = (u: ProductUpdate): string => {
  const t = en.productUpdates;
  return [
    t.audienceTag[u.audience],
    u.surfaces.map(s => t.surfaceLabels[s] ?? s).join(", "),
    shortDate(u.liveAt),
  ]
    .filter(Boolean)
    .join(" · ");
};

/**
 * One update (board HubUpdates): the title, wrapping in full (titles are at most 90 characters,
 * so never cut off), then Kind, Live or Waiting, Edited and Hidden, and the meta line.
 */
const Row: React.FC<{ update: ProductUpdate; open: boolean; onNavigate?: () => void }> = ({
  update: u,
  open,
  onNavigate,
}) => (
  <li>
    <Link
      to={hubPath.update(u.id)}
      onClick={onNavigate}
      aria-current={open ? "page" : undefined}
      data-testid="hub-update-row"
      className={`block border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-3.5 text-typography-900 no-underline ${
        open
          ? "border-primary-500 bg-primary-50"
          : "border-transparent hover:bg-background-secondary"
      }`}
    >
      <span
        className="block break-words text-sm font-medium leading-[1.35]"
        data-testid="hub-update-title"
      >
        {u.title}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className={`${chip} ${KIND_TONE[u.kind]}`}>
          {en.productUpdates.kindLabels[u.kind]}
        </span>
        <span className={`${chip} ${u.liveAt ? GREEN : GREY}`}>
          {u.liveAt ? c.chips.live : c.chips.waiting}
        </span>
        {u.editedFields.length > 0 && (
          <span className={`${chip} ${GREY}`} title={c.editedTitle}>
            {c.chips.edited}
          </span>
        )}
        {u.hidden && <span className={`${chip} ${GREY}`}>{c.chips.hidden}</span>}
        <span className="text-xs text-typography-700">{metaLine(u)}</span>
      </span>
    </Link>
  </li>
);

const chevron = (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="shrink-0">
    <path d="M2 4l4 4 4-4" fill="currentColor" className="text-typography-700" />
  </svg>
);

const Option: React.FC<{
  type: "checkbox" | "radio";
  name?: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}> = ({ type, name, label, hint, checked, onChange }) => (
  <label className="flex cursor-pointer items-start gap-2 px-3 py-1.5 text-sm hover:bg-background-secondary">
    <input
      type={type}
      name={name}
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

/** Audience and Surface are one value each (the API takes one); Kind any number; Show hidden. */
const FilterPanel: React.FC<{ filters: UpdatesFilters; onChange: (f: UpdatesFilters) => void }> = ({
  filters: f,
  onChange,
}) => {
  const audienceName = useId();
  const surfaceName = useId();
  return (
    <>
      <Group title={c.filters.audience}>
        <Option
          type="radio"
          name={audienceName}
          label={c.filters.any}
          checked={!f.audience}
          onChange={() => onChange({ ...f, audience: "" })}
        />
        {getAudienceOptions().map(o => (
          <Option
            key={o.value}
            type="radio"
            name={audienceName}
            label={o.label}
            checked={f.audience === o.value}
            onChange={() => onChange({ ...f, audience: o.value })}
          />
        ))}
      </Group>
      <Group title={c.filters.surface}>
        <Option
          type="radio"
          name={surfaceName}
          label={c.filters.any}
          checked={!f.surface}
          onChange={() => onChange({ ...f, surface: "" })}
        />
        {getSurfaceOptions().map(o => (
          <Option
            key={o.value}
            type="radio"
            name={surfaceName}
            label={o.label}
            checked={f.surface === o.value}
            onChange={() => onChange({ ...f, surface: o.value })}
          />
        ))}
      </Group>
      <Group title={c.filters.kind}>
        {getKindOptions().map(o => (
          <Option
            key={o.value}
            type="checkbox"
            label={o.label}
            checked={f.kinds.includes(o.value)}
            onChange={on =>
              onChange({
                ...f,
                kinds: on
                  ? [...f.kinds.filter(k => k !== o.value), o.value]
                  : f.kinds.filter(k => k !== o.value),
              })
            }
          />
        ))}
      </Group>
      <div className="border-0 border-t border-solid border-border-light py-1.5">
        <Option
          type="checkbox"
          label={c.filters.showHidden}
          hint={c.filters.showHiddenHint}
          checked={f.showHidden}
          onChange={on => onChange({ ...f, showHidden: on })}
        />
      </div>
    </>
  );
};

/**
 * The left panel's middle on Updates (board HubUpdates): "Product updates", a picker with All
 * updates, Live and Waiting on release and their counts, and a Filters button beside it. Focused,
 * the picker opens its three lists with the cursor in the field: typing narrows them, and text that
 * names no list searches titles, summaries and team notes (the old page's search). On a phone the
 * same list is the page itself.
 */
export const UpdatesList: React.FC<{ onNavigate?: () => void; phone?: boolean }> = ({
  onNavigate,
  phone = false,
}) => {
  const list = useHubUpdatesList();
  const { view, filters, query, setView, setFilters, setQuery } = list;
  const [open, setOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const filtersId = useId();
  const { pathname } = useLocation();
  const on = updateFilterCount(filters);

  const q = query.trim().toLowerCase();
  const named = UPDATES_VIEWS.filter(v => c.views[v].toLowerCase().includes(q));
  const menuViews = q && named.length ? named : UPDATES_VIEWS;
  const close = useCallback(() => {
    setOpen(false);
    setActive(0);
  }, []);
  const pick = (v: UpdatesView) => {
    setView(v);
    // Typing a list's name was finding the list, not searching for it.
    if (q && named.includes(v)) setQuery("");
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
  if (list.rows.length) {
    body = (
      <>
        <ul className="m-0 list-none p-0 py-1">
          {list.rows.map(u => {
            const to = hubPath.update(u.id);
            return (
              <Row
                key={u.id}
                update={u}
                open={pathname === to || pathname.startsWith(`${to}/`)}
                onNavigate={onNavigate}
              />
            );
          })}
        </ul>
        {list.canLoadMore && (
          <div className="px-4 pb-3">
            {list.isFetchingMore ? (
              <InlineLoading />
            ) : (
              <button
                type="button"
                onClick={list.loadMore}
                className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 underline"
              >
                {c.loadMore}
              </button>
            )}
          </div>
        )}
      </>
    );
  } else if (list.isError && !list.loaded) {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.failed}{" "}
        <button
          type="button"
          onClick={() => void list.refetch()}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  } else if (!list.loaded) {
    body = (
      <div className="px-4 py-3">
        <InlineLoading />
      </div>
    );
  } else if (q) {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.noMatch(query.trim())}</p>;
  } else if (on || view !== "all") {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.emptyFiltered}{" "}
        {on > 0 && (
          <button
            type="button"
            onClick={() => setFilters(NO_UPDATE_FILTERS)}
            className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
          >
            {c.clearFilters}
          </button>
        )}
      </p>
    );
  } else {
    body = <p className="m-0 px-4 py-3 text-sm text-typography-700">{c.empty}</p>;
  }

  const shownCount =
    list.count === undefined ? null : `${list.count}${list.countIsPartial ? "+" : ""}`;

  return (
    <section
      data-testid="hub-updates-list"
      aria-label={c.heading}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      {!phone && (
        <h2 className="m-0 shrink-0 px-[18px] pb-2 pt-3.5 text-xs font-semibold text-typography-700">
          {c.heading}
        </h2>
      )}
      <div
        className={`relative flex shrink-0 gap-1.5 border-0 border-b border-solid border-border-light px-4 ${
          phone ? "py-2.5" : "pb-2.5"
        }`}
      >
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
              aria-activedescendant={open ? `${listboxId}-${menuViews[active]}` : undefined}
              data-testid="hub-updates-field"
              value={open || query ? query : ""}
              placeholder={open ? c.placeholder : c.views[view]}
              onFocus={() => {
                setOpen(true);
                setFiltersOpen(false);
                setActive(q ? 0 : Math.max(0, UPDATES_VIEWS.indexOf(view)));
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
              <span className="mr-2 shrink-0 text-xs text-typography-500">
                {c.searchingIn(c.views[view])}
              </span>
            )}
            {!open && shownCount !== null && (
              <span className="mr-2 text-xs text-typography-500" data-testid="hub-updates-count">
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
              {menuViews.map(v => (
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
                    menuViews[active] === v ? "bg-gray-100" : ""
                  } ${v === view ? "font-medium" : ""}`}
                >
                  <span className="flex-1">{c.views[v]}</span>
                  <span className="text-xs text-typography-500">{list.counts[v] ?? ""}</span>
                </div>
              ))}
              <div className="mt-1 border-0 border-t border-solid border-border-light px-3 pb-0.5 pt-2 text-xs text-typography-700">
                {q && !named.length ? c.noViewMatch : c.hint}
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
            data-testid="hub-updates-filters"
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
                data-testid="hub-updates-filter-count"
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
              data-testid="hub-updates-filter-panel"
              className="absolute inset-x-4 top-[38px] z-10 max-h-[70vh] overflow-y-auto border border-solid border-border-light bg-white shadow-[0_6px_14px_rgba(0,0,0,0.15)]"
            >
              <div className="flex items-center px-3 pb-1 pt-2.5">
                <span className="flex-1 text-sm font-semibold text-typography-900">
                  {c.filters.title}
                </span>
                <button
                  type="button"
                  disabled={!on}
                  onClick={() => setFilters(NO_UPDATE_FILTERS)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 disabled:cursor-default disabled:text-gray-300"
                >
                  {c.filters.clear}
                </button>
              </div>
              <FilterPanel filters={filters} onChange={setFilters} />
            </div>
          )}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{body}</div>
    </section>
  );
};

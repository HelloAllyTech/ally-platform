import React, { useEffect, useId, useMemo, useRef, useState } from "react";

import { useSearchParams } from "react-router-dom";

import { useGetHubRoadmapQuery } from "@api/productHubRoadmap";

import { roadmapCopy as c } from "../copy";
import { HubRoadmapPage } from "../HubPages";
import { useHubSignedIn } from "../useHubSignedIn";
import { OpportunityView } from "./OpportunityPage";
import { linkButton } from "./OpportunityParts";
import {
  RM,
  activeFilterCount,
  filterRoadmap,
  readRoadmapFilters,
  roadmapViewCounts,
} from "./viewModel";

const select =
  "h-8 w-full cursor-pointer border border-solid border-[#c6c6c6] bg-white px-2.5 text-[13px] text-typography-900";
const field = "flex flex-col gap-1";
const fieldLabel = "text-xs text-typography-700";
const viewButton = "h-[30px] cursor-pointer border-0 px-3 text-[13px]";
const divider = "border-0 border-l border-solid border-[#c6c6c6]";

/**
 * The Roadmap's Filters button: a small panel under it with the four filters and Clear. Escape and a
 * click outside close it, and Escape puts focus back on the button. The button says how many are set.
 */
const FiltersMenu: React.FC<{
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}> = ({ count, onClear, children }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const t = c.toolbar;

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={count ? t.filtersSet(count) : t.filters}
        onClick={() => setOpen(v => !v)}
        className={`flex h-8 cursor-pointer items-center gap-1.5 border border-solid px-3 text-[13px] ${
          count
            ? "border-typography-900 bg-white text-typography-900"
            : "border-[#c6c6c6] bg-white text-typography-900"
        }`}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden
        >
          <path d="M3 5h18l-7 8v6l-4 2v-8z" />
        </svg>
        {t.filters}
        {count > 0 && (
          <span className="flex size-5 items-center justify-center rounded-full bg-typography-900 text-[11px] text-white">
            {count}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label={t.filters}
          className="absolute left-0 z-20 mt-1 flex w-[260px] flex-col gap-3 whitespace-normal border border-solid border-border-light bg-white p-4 shadow-lg"
        >
          {children}
          {count > 0 && (
            <button type="button" className={`${linkButton} self-start`} onClick={onClear}>
              {t.clear}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * The Hub's Roadmap (chunk 08, canvas "Roadmap · Opportunity preview"): the Opportunities list is
 * the left panel; here, a toolbar that filters it (the status, then Mine, Area, Type and Leader
 * behind one Filters button) and the open Opportunity in full, the first in the list until you pick one [FP-3498: it reads
 * like the case for it]. With none yet, the empty page that was here before, unchanged.
 */
export const RoadmapPage: React.FC = () => {
  const { data, isLoading, isError, refetch } = useGetHubRoadmapQuery();
  const [params, setParams] = useSearchParams();
  const { userId } = useHubSignedIn();
  const f = readRoadmapFilters(params);
  const items = useMemo(() => data?.items ?? [], [data]);

  const options = useMemo(() => {
    const uniq = (xs: (string | null)[]) =>
      [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b));
    return {
      types: uniq(items.map(i => i.type)),
      areas: uniq(items.map(i => i.area)),
      leaders: [
        ...new Map(items.filter(i => i.leader).map(i => [i.leader!.userId, i.leader!])).values(),
      ].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    };
  }, [items]);

  if (isLoading) return <p className="m-0 p-6 text-sm text-typography-700">{c.loading}</p>;
  if (isError) {
    return (
      <div className="flex items-center gap-3 p-6 text-sm" role="alert">
        <span>{c.failed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {c.retry}
        </button>
      </div>
    );
  }
  if (!data || items.length === 0) return <HubRoadmapPage />;

  const shown = filterRoadmap(items, f, userId);
  const open = params.get(RM.open) ?? shown[0]?.code ?? null;
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // A new filter shows the first Opportunity it keeps.
    if (key !== RM.open) next.delete(RM.open);
    setParams(next, { replace: true });
  };
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of [RM.mine, RM.area, RM.type, RM.leader, RM.open]) next.delete(key);
    setParams(next, { replace: true });
  };
  const t = c.toolbar;

  return (
    <div className="flex min-h-full flex-col" data-testid="product-hub-roadmap-feed">
      {/* One row that never wraps: the status as a segmented control, then every other filter
          behind one Filters button. */}
      <div
        role="toolbar"
        aria-label={t.filters}
        className="flex shrink-0 items-center gap-3 whitespace-nowrap border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:px-6"
      >
        <div
          role="group"
          aria-label={t.show}
          className="flex min-w-0 overflow-x-auto border border-solid border-[#c6c6c6]"
        >
          {roadmapViewCounts(items, f, userId).map((v, i) => (
            <button
              key={v.view}
              type="button"
              aria-pressed={f.view === v.view}
              onClick={() => set(RM.view, v.view === "active" ? "" : v.view)}
              className={`${viewButton} shrink-0 ${i > 0 ? divider : ""} ${
                f.view === v.view ? "bg-typography-900 text-white" : "bg-white text-typography-900"
              }`}
            >
              {v.label}
              {v.n !== null && (
                <>
                  {" "}
                  <span
                    className={
                      v.urgent && v.n > 0 && f.view !== v.view ? "text-[#da1e28]" : undefined
                    }
                  >
                    {v.n}
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
        <FiltersMenu onClear={clearFilters} count={activeFilterCount(f)}>
          <label className={field}>
            <span className={fieldLabel}>{t.mine}</span>
            <select
              aria-label={t.mine}
              className={select}
              value={f.mine ? "1" : ""}
              onChange={e => set(RM.mine, e.target.value)}
            >
              <option value="">{t.anyone}</option>
              <option value="1">{t.ledByMe}</option>
            </select>
          </label>
          <label className={field}>
            <span className={fieldLabel}>{t.area}</span>
            <select
              aria-label={t.area}
              className={select}
              value={f.area}
              onChange={e => set(RM.area, e.target.value)}
            >
              <option value="">{t.anyArea}</option>
              {options.areas.map(a => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            <span className={fieldLabel}>{c.columns.type}</span>
            <select
              aria-label={c.columns.type}
              className={select}
              value={f.type}
              onChange={e => set(RM.type, e.target.value)}
            >
              <option value="">{c.filters.anyType}</option>
              {options.types.map(ty => (
                <option key={ty} value={ty}>
                  {ty}
                </option>
              ))}
            </select>
          </label>
          <label className={field}>
            <span className={fieldLabel}>{c.columns.leader}</span>
            <select
              aria-label={c.columns.leader}
              className={select}
              value={f.leader}
              onChange={e => set(RM.leader, e.target.value)}
            >
              <option value="">{c.filters.anyLeader}</option>
              <option value="none">{c.filters.noLeader}</option>
              {options.leaders.map(l => (
                <option key={l.userId} value={String(l.userId)}>
                  {l.name ?? "Someone"}
                </option>
              ))}
            </select>
          </label>
        </FiltersMenu>
      </div>
      {open ? (
        <OpportunityView key={open} code={open} whyWeBelieve />
      ) : (
        <p className="m-0 px-6 py-5 text-sm text-typography-700">{c.noMatch}</p>
      )}
    </div>
  );
};

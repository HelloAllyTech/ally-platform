import React, { useEffect, useId, useRef, useState } from "react";

import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { ReportBugModal } from "@pages/Roadmap/components/ReportBugModal";
import { type BugFindingSeverity, type BugFindingSource } from "@types";

import {
  BUG_FINDING_SEVERITY_LABELS,
  BUG_FINDING_SOURCE_LABELS,
  BUG_FINDING_STATUS_LABELS,
} from "../../BugHunter/bugFindingLabels";
import { AGE_FILTERS, type AgeFilter, type FindingRow } from "../../BugHunter/findingsView";
import { LIFECYCLE_BUCKETS, bucketOf } from "../../BugHunter/lifecycleBucket";
import { ageInDays, formatAge } from "../../BugHunter/triage";
import { hubPath } from "../hubRoutes";
import { bugsCopy as c } from "./copy";
import { useBugsView } from "./useHubBugs";

/** Severity and status chips, in the board's colours. */
const SEVERITY_CHIP: Record<string, string> = {
  high: "bg-destructive-50 text-destructive-600",
  medium: "bg-teal-50 text-teal-700",
  low: "bg-background-tertiary text-gray-700",
};
const BUCKET_CHIP: Record<string, string> = {
  needs_you: "bg-primary-100 text-primary-600",
  failed: "bg-destructive-50 text-destructive-600",
  in_progress: "bg-primary-100 text-primary-600",
  backlog: "bg-background-tertiary text-gray-700",
  done: "bg-success-50 text-success-600",
};

export const Chip: React.FC<{ className: string; children: React.ReactNode; label?: string }> = ({
  className,
  children,
  label,
}) => (
  <span aria-label={label} className={`whitespace-nowrap px-1.5 py-px text-xs ${className}`}>
    {children}
  </span>
);

export const severityChip = (severity: BugFindingSeverity | null) =>
  severity ? (
    <Chip className={SEVERITY_CHIP[severity] ?? SEVERITY_CHIP.low}>
      {BUG_FINDING_SEVERITY_LABELS[severity]}
    </Chip>
  ) : null;

export const statusChip = (finding: FindingRow["finding"]) => (
  <Chip className={BUCKET_CHIP[bucketOf(finding)]}>
    {BUG_FINDING_STATUS_LABELS[finding.status]}
  </Chip>
);

/** "Reported by team · Ankita · 2h": the source, the reporter when the list knows them, the age. */
const metaLine = (finding: FindingRow["finding"]) => {
  const days = ageInDays(finding);
  return [
    BUG_FINDING_SOURCE_LABELS[finding.source],
    finding.report?.reportedByName ?? null,
    days == null ? null : formatAge(days),
  ]
    .filter(Boolean)
    .join(" · ");
};

const chevron = (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
    <path d="M2 4l4 4 4-4" fill="currentColor" className="text-typography-700" />
  </svg>
);

/** A small popover that closes on Escape and a click outside. */
const usePopover = () => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return { open, setOpen, ref };
};

const toggle = <T,>(list: T[], value: T): T[] =>
  list.includes(value) ? list.filter(v => v !== value) : [...list, value];

/**
 * The left panel's middle on Bugs (board HubBugs): "Bugs" and "Report a bug", the picker (the
 * bucket, with counts; typing in it searches) and the filter button with its count, then the bugs,
 * newest first. On a phone the same list is the page itself.
 */
export const BugsList: React.FC<{ onNavigate?: () => void; phone?: boolean }> = ({
  onNavigate,
  phone = false,
}) => {
  const v = useBugsView();
  const { pane, setPane } = v;
  const { pathname } = useLocation();
  const [reporting, setReporting] = useState(false);
  const picker = usePopover();
  const filter = usePopover();
  const inputId = useId();
  const listId = useId();

  const facetCount =
    pane.filters.repos.length +
    pane.filters.severities.length +
    pane.filters.sources.length +
    (pane.filters.age === "all" ? 0 : 1) +
    (pane.filters.duplicatesOnly ? 1 : 0);
  const filtering = facetCount > 0 || pane.search.trim() !== "";

  const clear = () =>
    setPane({
      search: "",
      filters: { repos: [], severities: [], sources: [], age: "all", duplicatesOnly: false },
    });

  let body: React.ReactNode;
  if (v.rows.length) {
    body = (
      <ul className="m-0 list-none p-0 py-1">
        {v.rows.map(({ finding, duplicateCount }) => {
          const to = hubPath.bug(finding.id);
          const open = pathname === to;
          const waiting = v.canDecide && bucketOf(finding) === "needs_you";
          return (
            <li key={finding.id}>
              <Link
                to={to}
                onClick={onNavigate}
                aria-current={open ? "page" : undefined}
                data-testid="hub-bug-row"
                className={`block border-0 border-l-[3px] border-solid py-2.5 pl-[13px] pr-3.5 text-typography-900 no-underline ${
                  open
                    ? "border-primary-500 bg-primary-50"
                    : "border-transparent hover:bg-background-secondary"
                }`}
              >
                <span className="flex items-start gap-2">
                  <span
                    className="line-clamp-3 min-w-0 flex-1 break-words text-sm font-medium leading-[1.35]"
                    title={finding.title}
                  >
                    {finding.title}
                  </span>
                  {waiting && (
                    <span
                      aria-label={c.waitingOnYou}
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-destructive-500"
                    />
                  )}
                </span>
                <span className="mt-[5px] flex flex-wrap items-center gap-1.5">
                  {severityChip(finding.severity)}
                  {statusChip(finding)}
                  {duplicateCount ? (
                    <Chip
                      className="bg-background-tertiary text-gray-700"
                      label={c.duplicatesLabel(duplicateCount)}
                    >
                      {c.duplicates(duplicateCount)}
                    </Chip>
                  ) : null}
                  <span className="text-xs text-typography-700">{metaLine(finding)}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  } else if (v.isError && !v.loaded) {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {c.failed}{" "}
        <button
          type="button"
          onClick={() => void v.refetch()}
          className="border-0 bg-transparent p-0 text-sm text-primary-500 underline"
        >
          {c.retry}
        </button>
      </p>
    );
  } else if (!v.loaded) {
    body = (
      <div className="px-4 py-3">
        <InlineLoading />
      </div>
    );
  } else {
    body = (
      <p className="m-0 px-4 py-3 text-sm text-typography-700">
        {filtering ? c.emptyFiltered : c.empty}
      </p>
    );
  }

  const facetBox = (
    key: string,
    label: string,
    checked: boolean,
    onChange: () => void,
    count?: number,
  ) => (
    <label key={key} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="flex-1">{label}</span>
      {count !== undefined && <span className="text-xs text-typography-500">{count}</span>}
    </label>
  );

  const repos = Object.keys(v.facets.repos).sort();
  const severities = (["high", "medium", "low"] as BugFindingSeverity[]).filter(
    s => v.facets.severities[s],
  );
  const sources = Object.keys(v.facets.sources) as BugFindingSource[];

  return (
    <section
      data-testid="hub-bugs-list"
      aria-label={c.heading}
      className="flex min-h-0 min-w-0 flex-1 flex-col bg-white"
    >
      <div className="flex shrink-0 items-center gap-2 px-[18px] pb-2 pt-3">
        {!phone && (
          <h2 className="m-0 flex-1 text-xs font-semibold text-typography-700">{c.heading}</h2>
        )}
        <button
          type="button"
          onClick={() => setReporting(true)}
          data-testid="hub-report-bug"
          className={`cursor-pointer border border-solid border-primary-500 bg-white px-2.5 py-1 text-sm text-primary-500 hover:bg-primary-50 ${
            phone ? "flex-1 py-2" : ""
          }`}
        >
          {c.reportBug}
        </button>
      </div>
      <div className="flex shrink-0 gap-1.5 border-0 border-b border-solid border-border-light px-4 pb-2.5">
        <div ref={picker.ref} className="relative min-w-0 flex-1">
          <label htmlFor={inputId} className="sr-only">
            {c.searchLabel}
          </label>
          <input
            id={inputId}
            role="combobox"
            aria-expanded={picker.open}
            aria-controls={listId}
            aria-autocomplete="list"
            data-testid="hub-bugs-picker"
            value={pane.search}
            placeholder={c.buckets[v.bucket]}
            onChange={e => setPane({ search: e.target.value })}
            className={`h-9 w-full border border-solid border-border-medium bg-background-secondary pl-2.5 pr-14 text-sm font-medium text-typography-900 placeholder:text-typography-900 ${
              phone ? "h-10" : ""
            }`}
          />
          <span
            className="pointer-events-none absolute right-8 top-1/2 -translate-y-1/2 text-xs text-typography-500"
            data-testid="hub-bugs-count"
          >
            {v.loaded ? v.counts[v.bucket] : ""}
          </span>
          <button
            type="button"
            aria-label={c.showBuckets}
            aria-haspopup="listbox"
            onClick={() => picker.setOpen(o => !o)}
            className="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center border-0 bg-transparent"
          >
            {chevron}
          </button>
          {picker.open && (
            <ul
              id={listId}
              role="listbox"
              aria-label={c.bucketLabel}
              className="absolute left-0 right-0 z-20 m-0 mt-1 list-none border border-solid border-border-light bg-white p-0 py-1 shadow-lg"
            >
              {LIFECYCLE_BUCKETS.map(b => (
                <li
                  key={b}
                  role="option"
                  aria-selected={b === v.bucket}
                  tabIndex={0}
                  onClick={() => {
                    setPane({ bucket: b });
                    picker.setOpen(false);
                  }}
                  onKeyDown={e => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setPane({ bucket: b });
                      picker.setOpen(false);
                    }
                  }}
                  className={`flex cursor-pointer items-center px-3 py-2 text-sm hover:bg-background-secondary ${
                    b === v.bucket ? "font-semibold" : ""
                  }`}
                >
                  <span className="flex-1">{c.buckets[b]}</span>
                  <span className="text-xs text-typography-500">{v.counts[b]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div ref={filter.ref} className="relative shrink-0">
          <button
            type="button"
            aria-label={facetCount ? `${c.filters}, ${c.filtersCount(facetCount)}` : c.filters}
            aria-expanded={filter.open}
            data-testid="hub-bugs-filter"
            onClick={() => filter.setOpen(o => !o)}
            className={`relative flex size-9 cursor-pointer items-center justify-center border border-solid border-border-medium bg-white ${
              phone ? "size-10" : ""
            }`}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden
            >
              <path d="M3 5h18l-7 8v6l-4-2v-4z" />
            </svg>
            {facetCount > 0 && (
              <span
                data-testid="hub-bugs-filter-count"
                className="absolute -right-1.5 -top-1.5 rounded-[9px] bg-primary-500 px-[5px] text-xs leading-4 text-white"
              >
                {facetCount}
              </span>
            )}
          </button>
          {filter.open && (
            <div
              role="dialog"
              aria-label={c.filters}
              className="absolute right-0 z-20 mt-1 max-h-[70vh] w-[260px] overflow-y-auto border border-solid border-border-light bg-white p-3 shadow-lg"
            >
              <div className="mb-2 flex items-center">
                <span className="flex-1 text-sm font-semibold">{c.filters}</span>
                <button
                  type="button"
                  onClick={clear}
                  disabled={!filtering}
                  className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 disabled:cursor-default disabled:text-neutral-400"
                >
                  {c.clear}
                </button>
              </div>
              {severities.length > 0 && (
                <fieldset className="m-0 mb-2 border-0 p-0">
                  <legend className="mb-1 text-xs font-semibold text-typography-700">
                    {c.facet.severity}
                  </legend>
                  {severities.map(s =>
                    facetBox(
                      s,
                      BUG_FINDING_SEVERITY_LABELS[s],
                      pane.filters.severities.includes(s),
                      () =>
                        setPane({
                          filters: {
                            ...pane.filters,
                            severities: toggle(pane.filters.severities, s),
                          },
                        }),
                      v.facets.severities[s],
                    ),
                  )}
                </fieldset>
              )}
              {repos.length > 0 && (
                <fieldset className="m-0 mb-2 border-0 p-0">
                  <legend className="mb-1 text-xs font-semibold text-typography-700">
                    {c.facet.repo}
                  </legend>
                  {repos.map(r =>
                    facetBox(
                      r,
                      r,
                      pane.filters.repos.includes(r),
                      () =>
                        setPane({
                          filters: { ...pane.filters, repos: toggle(pane.filters.repos, r) },
                        }),
                      v.facets.repos[r],
                    ),
                  )}
                </fieldset>
              )}
              {sources.length > 0 && (
                <fieldset className="m-0 mb-2 border-0 p-0">
                  <legend className="mb-1 text-xs font-semibold text-typography-700">
                    {c.facet.source}
                  </legend>
                  {sources.map(s =>
                    facetBox(
                      s,
                      BUG_FINDING_SOURCE_LABELS[s],
                      pane.filters.sources.includes(s),
                      () =>
                        setPane({
                          filters: { ...pane.filters, sources: toggle(pane.filters.sources, s) },
                        }),
                      v.facets.sources[s],
                    ),
                  )}
                </fieldset>
              )}
              <fieldset className="m-0 mb-2 border-0 p-0">
                <legend className="mb-1 text-xs font-semibold text-typography-700">
                  {c.facet.age}
                </legend>
                {AGE_FILTERS.map((a: AgeFilter) => (
                  <label key={a} className="flex cursor-pointer items-center gap-2 py-1 text-sm">
                    <input
                      type="radio"
                      name={`${inputId}-age`}
                      checked={pane.filters.age === a}
                      onChange={() => setPane({ filters: { ...pane.filters, age: a } })}
                    />
                    <span className="flex-1">{c.ages[a]}</span>
                    <span className="text-xs text-typography-500">{v.facets.ages[a]}</span>
                  </label>
                ))}
              </fieldset>
              {facetBox(
                "duplicates",
                c.facet.duplicates,
                pane.filters.duplicatesOnly,
                () =>
                  setPane({
                    filters: { ...pane.filters, duplicatesOnly: !pane.filters.duplicatesOnly },
                  }),
                v.facets.duplicates,
              )}
            </div>
          )}
        </div>
      </div>
      <div className="relative min-h-0 flex-1 overflow-y-auto">{body}</div>
      {/* Only under a list that has rows: over an empty section it read as "there are bugs you can't
          see". No total: the list's count adds two stores (Bug Hunter v2 and the old findings). */}
      {v.windowed && v.rows.length > 0 && (
        <p className="m-0 shrink-0 px-[18px] pb-1 pt-2 text-xs text-typography-700">
          {c.windowed(v.findings.length)}
        </p>
      )}
      <p className="m-0 shrink-0 border-0 border-t border-solid border-border-light px-[18px] py-3 text-sm text-typography-700">
        {c.footer}
      </p>
      {reporting &&
        createPortal(<ReportBugModal onClose={() => setReporting(false)} />, document.body)}
    </section>
  );
};

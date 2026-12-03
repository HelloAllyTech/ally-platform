import React, { useId, useRef, useState } from "react";

import { Filter, Search } from "@icons";
import { useNavigate } from "react-router-dom";

import { FilterDropdown } from "@components/filters";
import type { FilterSectionConfig } from "@components/types";
import { ROUTES, en } from "@constants";

import { fixedTabRoute } from "./QueueLeadTabs";
import { QuickOpen } from "./QuickOpen";
import { RoadmapDropdown } from "./RoadmapDropdown";
import { SearchButton } from "./ViewBar";
import { useRoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import { DEFAULT_VIEW_IDS } from "../utils/queueState";

/** The look every Filter / Sort / Search control on the row shares, so the row reads the same everywhere. */
export const LIST_BAR_CONTROL =
  "inline-flex min-h-8 items-center gap-1.5 rounded border border-border-light px-3 text-sm";

/**
 * The row under the tabs: Filter, Sort and Search, in that order, on every tab (Drafts, Prioritize
 * and every Queue view). Each tab hands in the three controls that work on its own list; this only
 * lays them out, so the row is the same row wherever you are. The tab row's container supplies the
 * border and padding.
 */
export const RoadmapListBar: React.FC<{
  filter: React.ReactNode;
  sort: React.ReactNode;
  search: React.ReactNode;
}> = ({ filter, sort, search }) => (
  <div
    role="group"
    aria-label={en.roadmapV2.listBarLabel}
    className="flex flex-wrap items-center gap-2"
  >
    {filter}
    {sort}
    {search}
  </div>
);

/** What the filter popover edits: one list of chosen values per section. */
export type ListBarFilterState = Record<string, string[]>;

/** A Filter button and its sectioned popover, for a list that filters in the browser. */
export const ListBarFilter: React.FC<{
  sections: FilterSectionConfig<ListBarFilterState>[];
  value: ListBarFilterState;
  onChange: (value: ListBarFilterState) => void;
  /** A tab with nothing to filter keeps the button, greyed, and says why. */
  disabledHint?: string;
}> = ({ sections, value, onChange, disabledHint }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const f = en.roadmapV2.filter;
  const count = Object.values(value).reduce((sum, list) => sum + list.length, 0);
  const hintId = useId();
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={!!disabledHint}
        title={disabledHint}
        aria-describedby={disabledHint ? hintId : undefined}
        onClick={() => setOpen(o => !o)}
        className={`${LIST_BAR_CONTROL} ${
          disabledHint
            ? "cursor-not-allowed text-typography-secondary opacity-60"
            : "text-typography-primary hover:bg-neutral-50"
        }`}
      >
        <Filter size={16} aria-hidden />
        {count ? f.buttonCount(count) : f.button}
      </button>
      {/* Why it is greyed, for touch and screen readers: a title shows for neither. */}
      {disabledHint && (
        <span id={hintId} className="sr-only">
          {disabledHint}
        </span>
      )}
      {!disabledHint && (
        <FilterDropdown<ListBarFilterState>
          isOpen={open}
          onClose={() => setOpen(false)}
          sections={sections}
          currentFilters={value}
          anchorRect={ref.current?.getBoundingClientRect() ?? null}
          onApplyFilters={result => {
            const next: ListBarFilterState = {};
            sections.forEach(section => {
              const chosen = result[section.id as string];
              if (chosen?.length) next[section.id as string] = chosen;
            });
            onChange(next);
            setOpen(false);
          }}
        />
      )}
    </>
  );
};

/** A Sort dropdown, in the same words as the Queue's ("Sort: Newest"). */
export const ListBarSort: React.FC<{
  id: string;
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  title?: string;
}> = ({ id, label, value, options, onChange, disabled, title }) => (
  <div title={title} className={disabled ? "opacity-60" : undefined}>
    {disabled && title && <span className="sr-only">{title}</span>}
    <RoadmapDropdown
      id={id}
      labelText={label}
      hideLabel
      size="sm"
      value={value}
      options={options}
      onChange={onChange}
      disabled={disabled}
      className="min-w-[12rem]"
    />
  </div>
);

/** Search that narrows the list on the page as you type; it looks like the Queue's Search button. */
export const ListBarSearchField: React.FC<{
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
}> = ({ value, onChange, label, placeholder }) => (
  <label
    className={`${LIST_BAR_CONTROL} text-typography-secondary focus-within:border-primary-500 hover:bg-neutral-50`}
  >
    <Search size={16} aria-hidden />
    <input
      type="search"
      value={value}
      aria-label={label}
      placeholder={placeholder}
      onChange={event => onChange(event.target.value)}
      className="w-40 bg-transparent text-sm text-typography-primary outline-none placeholder:text-typography-secondary"
    />
  </label>
);

/**
 * The Search button for a page that does not carry quick open itself (Prioritize): the same button
 * as the Queue's, opening the same ⌘K box over the page. An idea it picks opens in the Queue.
 */
export const QuickSearchButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const breakpoint = useRoadmapBreakpoint();
  return (
    <>
      <SearchButton onClick={() => setOpen(true)} />
      <QuickOpen
        open={open}
        onClose={() => setOpen(false)}
        onOpenIdea={code => navigate(ROUTES.ROADMAP_IDEA(code))}
        onOpenView={id =>
          navigate(fixedTabRoute(id) ?? `${ROUTES.ROADMAP}?view=${encodeURIComponent(id)}`)
        }
        views={DEFAULT_VIEW_IDS}
        fullScreen={breakpoint === "phone"}
      />
    </>
  );
};

import { useState, type ReactNode } from "react";

import { X } from "lucide-react";

import { Button } from "./Button";
import { Checkbox } from "./Choice";
import { DateField } from "./DateField";
import { Input } from "./Field";
import { cx } from "../lib/cx";

export type DataTableFilterType = "text" | "multiselect" | "singleSelect" | "date" | "number";

export interface DataTableFilterOption {
  label: string;
  value: string;
}

/** What a filter panel needs to know about its column. */
export interface FilterPanelColumn {
  key: string;
  header: string;
  filterType?: DataTableFilterType;
  filterOptions?: DataTableFilterOption[];
}

export interface FilterPanelProps {
  column: FilterPanelColumn;
  /** The filter already applied to this column, so reopening shows what is active. */
  initial?: string | string[];
  /** Commits the filter. An empty value (or an empty list) clears it. */
  onApply: (value: string | string[]) => void;
}

const pad = (n: number) => String(n).padStart(2, "0");
/** A local date as `YYYY-MM-DD`, the form DateField speaks. */
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayStart = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const dayEnd = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, 23, 59, 59, 999);
};
const dayOf = (iso: string | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : toDay(d);
};

const PRESETS: { label: string; range: () => [Date, Date] }[] = [
  {
    label: "Today",
    range: () => {
      const t = new Date();
      return [
        new Date(t.getFullYear(), t.getMonth(), t.getDate()),
        new Date(t.getFullYear(), t.getMonth(), t.getDate(), 23, 59, 59, 999),
      ];
    },
  },
  {
    label: "This week",
    range: () => {
      const t = new Date();
      const start = new Date(t.getFullYear(), t.getMonth(), t.getDate() - t.getDay());
      return [
        start,
        new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999),
      ];
    },
  },
  {
    label: "This month",
    range: () => {
      const t = new Date();
      return [
        new Date(t.getFullYear(), t.getMonth(), 1),
        new Date(t.getFullYear(), t.getMonth() + 1, 0, 23, 59, 59, 999),
      ];
    },
  },
];

function DateRangeFilter({
  initial,
  onApply,
}: {
  initial: string[];
  onApply: (value: string[]) => void;
}) {
  const [from, setFrom] = useState(dayOf(initial[0]));
  const [to, setTo] = useState(dayOf(initial[1]));
  const today = toDay(new Date());
  const canApply = Boolean(from && to && from <= to);
  return (
    <div className="flex flex-col gap-ds-3">
      <div className="flex flex-wrap gap-ds-2" role="group" aria-label="Quick presets">
        {PRESETS.map(p => (
          <Button
            key={p.label}
            size="sm"
            variant="secondary"
            onClick={() => {
              const [start, end] = p.range();
              onApply([start.toISOString(), end.toISOString()]);
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-col gap-ds-2">
        <label className="ds-type-label text-ds-ink">
          From
          <DateField aria-label="From" value={from} onValueChange={setFrom} max={today} />
        </label>
        <label className="ds-type-label text-ds-ink">
          To
          <DateField
            aria-label="To"
            value={to}
            onValueChange={setTo}
            min={from || undefined}
            max={today}
          />
        </label>
      </div>
      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={!canApply}
          onClick={() => onApply([dayStart(from).toISOString(), dayEnd(to).toISOString()])}
        >
          Apply
        </Button>
      </div>
    </div>
  );
}

function NumberRangeFilter({
  initial,
  onApply,
}: {
  initial: string[];
  onApply: (value: string[]) => void;
}) {
  const [min, setMin] = useState(initial[0] ?? "");
  const [max, setMax] = useState(initial[1] ?? "");
  const lo = min.trim();
  const hi = max.trim();
  return (
    <div className="flex flex-col gap-ds-2">
      <div className="flex items-center gap-ds-2">
        <Input
          aria-label="Min"
          type="number"
          placeholder="Min"
          value={min}
          onChange={e => setMin(e.target.value)}
        />
        <span aria-hidden className="text-ds-muted">
          –
        </span>
        <Input
          aria-label="Max"
          type="number"
          placeholder="Max"
          value={max}
          onChange={e => setMax(e.target.value)}
        />
      </div>
      <div className="flex justify-end">
        <Button size="sm" disabled={!lo && !hi} onClick={() => onApply([lo, hi])}>
          Apply
        </Button>
      </div>
    </div>
  );
}

function OptionFilter({
  column,
  initial,
  multiple,
  onApply,
}: {
  column: FilterPanelColumn;
  initial: string[];
  multiple: boolean;
  onApply: (value: string | string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>(initial);
  const q = search.trim().toLowerCase();
  const options = (column.filterOptions ?? []).filter(o => o.label.toLowerCase().includes(q));
  return (
    <div className="flex flex-col gap-ds-2">
      <Input
        aria-label="Search"
        placeholder="Search..."
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <div className="max-h-72 overflow-y-auto">
        {options.length === 0 && (
          <p className="ds-type-body-compact m-0 py-ds-2 text-center text-ds-muted">No options</p>
        )}
        {options.map(o =>
          multiple ? (
            <div key={o.value} className="px-ds-1 py-ds-1">
              <Checkbox
                label={o.label}
                checked={chosen.includes(o.value)}
                onCheckedChange={on =>
                  setChosen(prev =>
                    on
                      ? prev.includes(o.value)
                        ? prev
                        : [...prev, o.value]
                      : prev.filter(v => v !== o.value),
                  )
                }
              />
            </div>
          ) : (
            <Button
              key={o.value}
              variant="ghost"
              size="sm"
              fullWidth
              align="start"
              aria-pressed={initial.includes(o.value)}
              onClick={() => onApply(o.value)}
            >
              {o.label}
            </Button>
          ),
        )}
      </div>
      {multiple && (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => onApply(chosen)}>
            Apply
          </Button>
        </div>
      )}
    </div>
  );
}

function TextFilter({
  column,
  initial,
  onApply,
}: {
  column: FilterPanelColumn;
  initial: string;
  onApply: (value: string) => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <form
      className="flex flex-col gap-ds-2"
      onSubmit={e => {
        e.preventDefault();
        onApply(text);
      }}
    >
      <Input
        aria-label={column.header}
        placeholder="Search..."
        value={text}
        onChange={e => setText(e.target.value)}
      />
      <div className="flex justify-end">
        <Button size="sm" type="submit">
          Apply
        </Button>
      </div>
    </form>
  );
}

/**
 * The content of one column's filter popover: a text box, a searchable option list (one or several),
 * a number range or a date range. It owns its draft, so it is mounted fresh each time it opens and
 * starts from what is already applied.
 */
export function FilterPanel({ column, initial, onApply }: FilterPanelProps) {
  const list = Array.isArray(initial) ? initial : initial ? [initial] : [];
  let body: ReactNode = null;
  switch (column.filterType) {
    case "multiselect":
      body = <OptionFilter column={column} initial={list} multiple onApply={onApply} />;
      break;
    case "singleSelect":
      body = <OptionFilter column={column} initial={list} multiple={false} onApply={onApply} />;
      break;
    case "date":
      body = <DateRangeFilter initial={list} onApply={onApply} />;
      break;
    case "number":
      body = (
        <NumberRangeFilter
          initial={list}
          onApply={([min, max]) => onApply(min || max ? [min, max] : [])}
        />
      );
      break;
    case "text":
      body = (
        <TextFilter
          column={column}
          initial={typeof initial === "string" ? initial : ""}
          onApply={onApply}
        />
      );
      break;
    default:
      body = null;
  }
  return (
    <div className="flex min-w-56 max-w-80 flex-col gap-ds-2" data-testid="data-table-filter-panel">
      <div className="ds-type-label text-ds-muted">{column.header}</div>
      {body}
    </div>
  );
}

/** A filter's value in words, for its chip: dates as `yyyy-MM-dd`, ranges as `min - max`, option labels. */
export function describeFilter(
  column: FilterPanelColumn | undefined,
  value: string | string[],
): string {
  const day = (v: string) => dayOf(v) || v;
  if (column?.filterType === "date") {
    return Array.isArray(value) ? value.map(v => (v ? day(v) : "")).join(" - ") : day(value);
  }
  if (column?.filterType === "number" && Array.isArray(value)) {
    const [min, max] = value;
    return min && max ? `${min} - ${max}` : min ? `≥ ${min}` : max ? `≤ ${max}` : "";
  }
  const label = (v: string) => column?.filterOptions?.find(o => o.value === v)?.label ?? v;
  return Array.isArray(value) ? value.map(label).join(", ") : label(value);
}

export interface SelectedFiltersProps {
  columns: FilterPanelColumn[];
  sort: { key: string; value: "ASC" | "DESC" | null };
  filter: { key: string; value: string | string[] }[];
  /** Opens a column's filter panel (clicking its chip). */
  onEditFilter: (key: string) => void;
  onRemoveSort: () => void;
  onRemoveFilter: (key: string) => void;
  /** The "+ Filter" control, drawn by the table so it can anchor its own popover. */
  addFilter: ReactNode;
}

function Chip({
  label,
  onEdit,
  onRemove,
  removeLabel,
}: {
  label: string;
  onEdit?: () => void;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <span
      className={cx(
        "ds-type-body-compact inline-flex items-center gap-ds-1 rounded-ds-control bg-ds-sunken py-ds-1 pl-ds-2 pr-ds-1 text-ds-ink-2",
      )}
    >
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="rounded-ds-sm text-inherit hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
        >
          {label}
        </button>
      ) : (
        <span>{label}</span>
      )}
      <Button
        variant="ghost"
        size="xs"
        iconOnly
        aria-label={removeLabel}
        onClick={onRemove}
        icon={<X aria-hidden size={14} />}
      />
    </span>
  );
}

/** The sort and filter chips above a table, with the "+ Filter" control. */
export function SelectedFilters({
  columns,
  sort,
  filter,
  onEditFilter,
  onRemoveSort,
  onRemoveFilter,
  addFilter,
}: SelectedFiltersProps) {
  const headerOf = (key: string) => columns.find(c => c.key === key)?.header ?? key;
  return (
    <div
      className="mb-ds-2 flex flex-row flex-wrap items-center gap-ds-2"
      data-testid="data-table-filters"
    >
      {sort.key && sort.value && (
        <Chip
          label={`${headerOf(sort.key)} (${sort.value})`}
          onRemove={onRemoveSort}
          removeLabel="Remove sort"
        />
      )}
      {filter.map(f => {
        const col = columns.find(c => c.key === f.key);
        return (
          <Chip
            key={f.key}
            label={`${headerOf(f.key)}: "${describeFilter(col, f.value)}"`}
            onEdit={() => onEditFilter(f.key)}
            onRemove={() => onRemoveFilter(f.key)}
            removeLabel={`Remove filter ${headerOf(f.key)}`}
          />
        );
      })}
      {addFilter}
    </div>
  );
}

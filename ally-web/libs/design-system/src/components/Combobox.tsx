import { useId, useMemo, useState } from "react";

import { Check, ChevronDown } from "lucide-react";

import { useField } from "./Field";
import { cx } from "../lib/cx";

export interface ComboboxOption {
  value: string;
  label: string;
}
export interface ComboboxProps {
  options: ComboboxOption[];
  value?: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  /** Disables the input and never opens the list. */
  disabled?: boolean;
  /** Defaults to the surrounding Field's id, so its label names the input. */
  id?: string;
  "aria-label"?: string;
  /**
   * For lists too long to load whole: called as the reader types, and the options are shown as
   * given (the server has already narrowed them) instead of being filtered here. Include the
   * chosen option in `options` so its label stays visible after the list narrows.
   */
  onQueryChange?: (query: string) => void;
}

/** Searchable single select, for 8 or more options (WAI-ARIA combobox with a listbox popup). */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder = "Search…",
  disabled = false,
  id: idProp,
  "aria-label": ariaLabel,
  onQueryChange,
}: ComboboxProps) {
  const list = useId();
  const field = useField();
  const id = idProp ?? field?.id;
  const selected = options.find(o => o.value === value);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return q && !onQueryChange
      ? options.filter(o => o.label.toLocaleLowerCase().includes(q))
      : options;
  }, [options, query, onQueryChange]);
  const pick = (o: ComboboxOption) => {
    onValueChange(o.value);
    setQuery("");
    onQueryChange?.("");
    setOpen(false);
  };
  return (
    <div className="relative">
      <input
        id={id}
        role="combobox"
        aria-label={ariaLabel}
        disabled={disabled}
        aria-expanded={open && !disabled}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? `${list}-${shown[active].value}` : undefined}
        value={open ? query : (selected?.label ?? "")}
        placeholder={selected?.label ?? placeholder}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={e => {
          setQuery(e.target.value);
          onQueryChange?.(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive(a => Math.min(a + 1, shown.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive(a => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && open && shown[active]) {
            e.preventDefault();
            pick(shown[active]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className="ds-type-body-compact h-ds-control w-full rounded-ds-control border border-ds-line-strong bg-ds-surface px-ds-3 pr-ds-8 text-ds-ink placeholder:text-ds-muted hover:border-ds-muted disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent"
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute right-ds-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ds-muted"
      />
      {open && !disabled && shown.length === 0 && (
        <div
          role="status"
          className="ds-type-body-compact absolute z-50 mt-1 w-full rounded-ds-control border border-ds-line bg-ds-surface px-ds-3 py-ds-2 text-ds-muted shadow-ds-float"
        >
          No matches
        </div>
      )}
      <ul
        id={list}
        role="listbox"
        hidden={disabled || !open || shown.length === 0}
        className="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-ds-control border border-ds-line bg-ds-surface p-ds-1 shadow-ds-float"
      >
        {shown.map((o, i) => (
          <li
            key={o.value}
            id={`${list}-${o.value}`}
            role="option"
            aria-selected={o.value === value}
            onMouseDown={e => {
              e.preventDefault();
              pick(o);
            }}
            className={cx(
              "ds-type-body-compact flex cursor-pointer items-center justify-between rounded-ds-sm px-ds-2 py-ds-2 text-ds-ink",
              i === active && "bg-ds-sunken",
            )}
          >
            {o.label}
            {o.value === value && <Check aria-hidden className="h-4 w-4 text-ds-accent" />}
          </li>
        ))}
      </ul>
    </div>
  );
}

import { useId, useMemo, useState, type ReactNode } from "react";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";

import { useField } from "./Field";
import { cx } from "../lib/cx";

export interface ComboboxOption {
  value: string;
  label: string;
  /**
   * A control shown at the end of the row (e.g. a play button to audition a voice). Clicking it
   * does its own thing and does not pick the row.
   */
  trailing?: ReactNode;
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
  /** Ties the control to its hint or error text; defaults to the surrounding Field's. */
  "aria-describedby"?: string;
  /** Marks the control as holding an invalid value; defaults to the surrounding Field's error state. */
  "aria-invalid"?: boolean;
  /**
   * For lists too long to load whole: called as the reader types, and the options are shown as
   * given (the server has already narrowed them) instead of being filtered here. Include the
   * chosen option in `options` so its label stays visible after the list narrows.
   */
  onQueryChange?: (query: string) => void;
  /** Shown in the open list when there are no options at all. Defaults to "No options". */
  emptyText?: string;
  /** The options are still being fetched: the open list says so instead of looking empty. */
  loading?: boolean;
  /** Shown while `loading`. Defaults to "Loading…". */
  loadingText?: string;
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
  "aria-describedby": describedByProp,
  "aria-invalid": invalidProp,
  onQueryChange,
  emptyText = "No options",
  loading = false,
  loadingText = "Loading…",
}: ComboboxProps) {
  const list = useId();
  const field = useField();
  const id = idProp ?? field?.id;
  const describedBy = describedByProp ?? field?.describedBy;
  const invalid = invalidProp ?? (field?.invalid || undefined);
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
    <PopoverPrimitive.Root open={open && !disabled}>
      <PopoverPrimitive.Anchor asChild>
        <div className="relative">
          <input
            id={id}
            role="combobox"
            aria-label={ariaLabel}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            disabled={disabled}
            aria-expanded={open && !disabled}
            aria-controls={list}
            aria-autocomplete="list"
            aria-activedescendant={
              open && shown[active] ? `${list}-${shown[active].value}` : undefined
            }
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
        </div>
      </PopoverPrimitive.Anchor>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          role="presentation"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={e => e.preventDefault()}
          onCloseAutoFocus={e => e.preventDefault()}
          onInteractOutside={e => {
            if ((e.target as HTMLElement | null)?.closest("[role=combobox]")) e.preventDefault();
          }}
          className="z-50 max-h-60 w-[var(--radix-popover-trigger-width)] overflow-auto rounded-ds-control border border-ds-line bg-ds-surface p-ds-1 text-ds-ink shadow-ds-float"
        >
          {shown.length === 0 ? (
            <>
              <ul id={list} role="listbox" hidden />
              <div role="status" className="ds-type-body-compact px-ds-2 py-ds-2 text-ds-muted">
                {loading
                  ? loadingText
                  : options.length === 0 && !query.trim()
                    ? emptyText
                    : "No matches"}
              </div>
            </>
          ) : (
            <ul id={list} role="listbox" className="m-0 list-none p-0">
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
                  <span className="min-w-0 truncate">{o.label}</span>
                  <span className="flex flex-none items-center gap-ds-1">
                    {o.trailing && (
                      <span
                        onMouseDown={e => {
                          // Keep focus in the input (so the list stays open) and keep the row from picking.
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                      >
                        {o.trailing}
                      </span>
                    )}
                    {o.value === value && <Check aria-hidden className="h-4 w-4 text-ds-accent" />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

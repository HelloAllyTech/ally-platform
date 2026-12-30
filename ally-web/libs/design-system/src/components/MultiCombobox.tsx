import { useId, useMemo, useState } from "react";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { Check, ChevronDown, X } from "lucide-react";

import { useField } from "./Field";
import { cx } from "../lib/cx";

export interface MultiComboboxOption {
  value: string;
  label: string;
}
export interface MultiComboboxProps {
  options: MultiComboboxOption[];
  values: string[];
  onValuesChange: (values: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Defaults to the surrounding Field's id, so its label names the input. */
  id?: string;
  "aria-label"?: string;
  /** Ties the control to its hint or error text; defaults to the surrounding Field's. */
  "aria-describedby"?: string;
  /** Marks the control as holding an invalid value; defaults to the surrounding Field's error state. */
  "aria-invalid"?: boolean;
  /** Names each chip's remove button: `${removeLabel} ${option label}`. Defaults to "Remove". */
  removeLabel?: string;
  /** Shown in the open list when there are no options at all. Defaults to "No options". */
  emptyText?: string;
  /** The options are still being fetched: the open list says so instead of looking empty. */
  loading?: boolean;
  /** Shown while `loading`. Defaults to "Loading…". */
  loadingText?: string;
}

/** Searchable multi select (WAI-ARIA combobox with a multiselectable listbox). Picked options stay
 *  in the list, ticked, and show above the input as chips that can be removed. */
export function MultiCombobox({
  options,
  values,
  onValuesChange,
  placeholder = "Search…",
  disabled = false,
  id: idProp,
  "aria-label": ariaLabel,
  "aria-describedby": describedByProp,
  "aria-invalid": invalidProp,
  removeLabel = "Remove",
  emptyText = "No options",
  loading = false,
  loadingText = "Loading…",
}: MultiComboboxProps) {
  const list = useId();
  const field = useField();
  const id = idProp ?? field?.id;
  const describedBy = describedByProp ?? field?.describedBy;
  const invalid = invalidProp ?? (field?.invalid || undefined);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return q ? options.filter(o => o.label.toLocaleLowerCase().includes(q)) : options;
  }, [options, query]);
  const chosen = options.filter(o => values.includes(o.value));
  const toggle = (o: MultiComboboxOption) =>
    onValuesChange(
      values.includes(o.value) ? values.filter(v => v !== o.value) : [...values, o.value],
    );
  return (
    <div className="flex flex-col gap-ds-2">
      {chosen.length > 0 && (
        <ul className="flex flex-wrap gap-ds-2">
          {chosen.map(o => (
            <li
              key={o.value}
              className="ds-type-body-compact flex items-center gap-ds-1 rounded-ds-control bg-ds-sunken py-ds-1 pl-ds-2 pr-ds-1 text-ds-ink"
            >
              {o.label}
              <button
                type="button"
                disabled={disabled}
                aria-label={`${removeLabel} ${o.label}`}
                onClick={() => toggle(o)}
                className="flex h-5 w-5 items-center justify-center rounded-ds-sm text-ds-muted hover:text-ds-ink disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
              >
                <X aria-hidden className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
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
              value={query}
              placeholder={placeholder}
              onFocus={() => setOpen(true)}
              onBlur={() => {
                setOpen(false);
                setQuery("");
              }}
              onChange={e => {
                setQuery(e.target.value);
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
                  toggle(shown[active]);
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
              <ul
                id={list}
                role="listbox"
                aria-multiselectable="true"
                className="m-0 list-none p-0"
              >
                {shown.map((o, i) => (
                  <li
                    key={o.value}
                    id={`${list}-${o.value}`}
                    role="option"
                    aria-selected={values.includes(o.value)}
                    onMouseDown={e => {
                      e.preventDefault();
                      toggle(o);
                    }}
                    className={cx(
                      "ds-type-body-compact flex cursor-pointer items-center justify-between rounded-ds-sm px-ds-2 py-ds-2 text-ds-ink",
                      i === active && "bg-ds-sunken",
                    )}
                  >
                    {o.label}
                    {values.includes(o.value) && (
                      <Check aria-hidden className="h-4 w-4 text-ds-accent" />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </div>
  );
}

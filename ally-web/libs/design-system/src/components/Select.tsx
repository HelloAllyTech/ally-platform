import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

import { useField } from "./Field";
import { cx } from "../lib/cx";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}
export interface SelectProps {
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Associates the trigger with a Field label; defaults to the surrounding Field's id. */
  id?: string;
  "aria-label"?: string;
  /** Ties the control to its hint or error text; defaults to the surrounding Field's. */
  "aria-describedby"?: string;
  /** Marks the control as holding an invalid value; defaults to the surrounding Field's error state. */
  "aria-invalid"?: boolean;
  /** Shown in the open list when there are no options. Defaults to "No options". */
  emptyText?: string;
  /** The options are still being fetched: the open list says so instead of looking empty. */
  loading?: boolean;
  /** Shown while `loading`. Defaults to "Loading…". */
  loadingText?: string;
}

/** Radix cannot take an empty-string item, so `""` travels as this sentinel and is mapped back. */
const EMPTY = "__ds_empty__";
const toInner = (v: string | undefined) => (v === "" ? EMPTY : v);
let warned = false;

/** For fewer than 8 options. An option with value `""` works like a native select's blank option.
 *   Eight or more need a searchable Combobox. */
export function Select({
  options,
  placeholder = "Select…",
  id: idProp,
  "aria-label": ariaLabel,
  "aria-describedby": describedByProp,
  "aria-invalid": invalidProp,
  value,
  defaultValue,
  onValueChange,
  emptyText = "No options",
  loading = false,
  loadingText = "Loading…",
  ...rest
}: SelectProps) {
  const field = useField();
  const id = idProp ?? field?.id;
  const describedBy = describedByProp ?? field?.describedBy;
  const invalid = invalidProp ?? (field?.invalid || undefined);
  const hasEmpty = options.some(o => o.value === "");
  const inner = (v: string | undefined) => (hasEmpty ? toInner(v) : v);
  if (options.length >= 8 && !warned) {
    warned = true;
    // Dev-time nudge; the Combobox lands with the rich-controls batch.
    // eslint-disable-next-line no-console
    console.warn("Select: 8 or more options — use Combobox instead");
  }
  return (
    <SelectPrimitive.Root
      {...rest}
      value={inner(value)}
      defaultValue={inner(defaultValue)}
      onValueChange={v => onValueChange?.(v === EMPTY ? "" : v)}
    >
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        className={cx(
          "ds-type-body-compact flex h-ds-control w-full items-center justify-between gap-ds-2 rounded-ds-control border border-ds-line-strong bg-ds-surface px-ds-3 text-ds-ink",
          "hover:border-ds-muted data-[placeholder]:text-ds-muted disabled:cursor-not-allowed disabled:opacity-60",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown aria-hidden className="h-4 w-4 text-ds-muted" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-50 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-ds-control border border-ds-line bg-ds-surface shadow-ds-float"
        >
          <SelectPrimitive.Viewport className="p-ds-1">
            {(loading || options.length === 0) && (
              <div role="status" className="ds-type-body-compact px-ds-2 py-ds-2 text-ds-muted">
                {loading ? loadingText : emptyText}
              </div>
            )}
            {options.map(o => (
              <SelectPrimitive.Item
                key={o.value}
                value={toInner(o.value) as string}
                disabled={o.disabled}
                className="ds-type-body-compact flex cursor-pointer items-center justify-between rounded-ds-sm px-ds-2 py-ds-2 text-ds-ink outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-ds-sunken"
              >
                <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator>
                  <Check aria-hidden className="h-4 w-4 text-ds-accent" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";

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
  /** Associates the trigger with a Field label. */
  id?: string;
  "aria-label"?: string;
}

/** For fewer than 8 options. Eight or more need a searchable Combobox. */
export function Select({
  options,
  placeholder = "Select…",
  id,
  "aria-label": ariaLabel,
  ...rest
}: SelectProps) {
  if (options.length >= 8) {
    // Dev-time nudge; the Combobox lands with the rich-controls batch.
    // eslint-disable-next-line no-console
    console.warn("Select: 8 or more options — use Combobox instead");
  }
  return (
    <SelectPrimitive.Root {...rest}>
      <SelectPrimitive.Trigger
        id={id}
        aria-label={ariaLabel}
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
            {options.map(o => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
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

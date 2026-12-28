import { useId, type MouseEventHandler, type ReactNode } from "react";

import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { Check, Minus } from "lucide-react";

import { cx } from "../lib/cx";

const FOCUS =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent";
const BOX = cx(
  "flex h-5 w-5 shrink-0 items-center justify-center border border-ds-line-strong bg-ds-surface",
  "transition-[background-color,border-color] duration-ds-fast ease-ds-standard disabled:cursor-not-allowed disabled:opacity-50",
  FOCUS,
);

export interface CheckboxProps {
  /** The visible label. Optional only when `aria-label` names the checkbox instead. */
  label?: ReactNode;
  /** Names a checkbox that has no visible label (e.g. a row selector in a table). */
  "aria-label"?: string;
  checked?: boolean | "indeterminate";
  /** Shorthand for `checked="indeterminate"`: the mixed state of a "select all" box. */
  indeterminate?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  /** Keeps clicks on the checkbox (and its label) from reaching a clickable parent such as a row. */
  stopPropagation?: boolean;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onClickCapture?: MouseEventHandler<HTMLButtonElement>;
}

export function Checkbox({
  label,
  onCheckedChange,
  indeterminate = false,
  stopPropagation = false,
  checked,
  "aria-label": ariaLabel,
  ...rest
}: CheckboxProps) {
  const id = useId();
  if (label === undefined && !ariaLabel) {
    throw new Error("Checkbox: needs a visible label or an aria-label");
  }
  const state = indeterminate ? "indeterminate" : checked;
  return (
    <div
      className="flex items-center gap-ds-2"
      onClick={stopPropagation ? e => e.stopPropagation() : undefined}
    >
      <CheckboxPrimitive.Root
        id={id}
        aria-label={ariaLabel}
        checked={state}
        onCheckedChange={v => onCheckedChange?.(v === true)}
        className={cx(
          BOX,
          "rounded-ds-sm data-[state=checked]:border-ds-accent data-[state=checked]:bg-ds-accent data-[state=indeterminate]:border-ds-accent data-[state=indeterminate]:bg-ds-accent",
        )}
        {...rest}
      >
        <CheckboxPrimitive.Indicator className="text-ds-on-accent">
          {state === "indeterminate" ? (
            <Minus aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />
          ) : (
            <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />
          )}
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      {label !== undefined && (
        <label htmlFor={id} className="ds-type-body-compact cursor-pointer text-ds-ink">
          {label}
        </label>
      )}
    </div>
  );
}

export interface RadioOption {
  value: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}
export interface RadioGroupProps {
  label: string;
  options: RadioOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** "cards" is for the few choices that matter most (large, selectable). */
  display?: "list" | "cards";
  /** Disables every option; an option's own `disabled` still works on its own. */
  disabled?: boolean;
}

export function RadioGroup({
  label,
  options,
  display = "list",
  disabled = false,
  ...rest
}: RadioGroupProps) {
  const base = useId();
  return (
    <RadioGroupPrimitive.Root
      aria-label={label}
      disabled={disabled}
      className={cx("flex gap-ds-3", display === "cards" ? "flex-col sm:flex-row" : "flex-col")}
      {...rest}
    >
      {options.map(o => {
        const id = `${base}-${o.value}`;
        return (
          <label
            key={o.value}
            htmlFor={id}
            className={cx(
              "flex cursor-pointer items-start gap-ds-3",
              display === "cards" &&
                "flex-1 rounded-ds-card border border-ds-line bg-ds-surface p-ds-4 transition-[border-color,background-color] duration-ds-base ease-ds-standard has-[[data-state=checked]]:border-ds-accent has-[[data-state=checked]]:bg-ds-accent-soft",
              (disabled || o.disabled) && "cursor-not-allowed opacity-50",
            )}
          >
            <RadioGroupPrimitive.Item
              id={id}
              value={o.value}
              disabled={o.disabled}
              className={cx(BOX, "mt-0.5 rounded-ds-full data-[state=checked]:border-ds-accent")}
            >
              <RadioGroupPrimitive.Indicator className="h-2.5 w-2.5 rounded-ds-full bg-ds-accent" />
            </RadioGroupPrimitive.Item>
            <span className="flex flex-col">
              <span className="ds-type-body-compact text-ds-ink">{o.label}</span>
              {o.description && (
                <span className="ds-type-caption text-ds-muted">{o.description}</span>
              )}
            </span>
          </label>
        );
      })}
    </RadioGroupPrimitive.Root>
  );
}

export interface SwitchProps {
  label: ReactNode;
  /** Keep the label for screen readers only, for a switch whose meaning is clear from the row it sits in. */
  hideLabel?: boolean;
  checked?: boolean;
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
}

export function Switch({ label, hideLabel = false, ...rest }: SwitchProps) {
  const id = useId();
  return (
    <div className="flex items-center gap-ds-3">
      <SwitchPrimitive.Root
        id={id}
        className={cx(
          "relative h-6 w-10 shrink-0 rounded-ds-full border border-transparent bg-ds-line-strong",
          "transition-colors duration-ds-base ease-ds-standard data-[state=checked]:bg-ds-accent disabled:cursor-not-allowed disabled:opacity-50",
          FOCUS,
        )}
        {...rest}
      >
        <SwitchPrimitive.Thumb className="block h-5 w-5 translate-x-0.5 rounded-ds-full bg-ds-surface transition-transform duration-ds-base ease-ds-spring data-[state=checked]:translate-x-[18px]" />
      </SwitchPrimitive.Root>
      <label
        htmlFor={id}
        className={cx("ds-type-body-compact cursor-pointer text-ds-ink", hideLabel && "sr-only")}
      >
        {label}
      </label>
    </div>
  );
}

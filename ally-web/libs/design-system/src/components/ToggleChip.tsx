import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface ToggleChipProps extends NoStyle<
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed">
> {
  /** Whether it is on: draws the filled look and sets `aria-pressed`. Leave out for a plain pill button. */
  selected?: boolean;
  /** A quiet pill with no fill while off. */
  outline?: boolean;
}

/** A pill you switch on and off, for picking several things from a short list (topics, days, tags). */
export const ToggleChip = forwardRef<HTMLButtonElement, ToggleChipProps>(
  ({ selected, outline = false, type = "button", children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      {...stripStyle(props)}
      className={cx(
        "ds-type-body-compact inline-flex min-h-ds-control cursor-pointer items-center rounded-ds-full border px-ds-4 transition-colors duration-ds-fast ease-ds-standard",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-ds-ink bg-ds-ink text-ds-surface"
          : cx(
              "border-ds-line-strong text-ds-ink hover:bg-ds-sunken",
              outline ? "bg-transparent" : "bg-ds-surface",
            ),
      )}
    >
      {children}
    </button>
  ),
);
ToggleChip.displayName = "ToggleChip";

import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface OptionCardProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  /** Whether this option is chosen; sets `aria-pressed` and draws the ring. */
  selected?: boolean;
  /** A filled, emphasised option (the recommended one). */
  emphasis?: boolean;
  /** Draws the "press again to confirm" ring. */
  armed?: boolean;
  /** Reserves a leading column for a key hint: children are then laid out as
   *  `[key] [label] [aside]`, with further children on their own row. */
  keyed?: boolean;
  /** Taller rows, for touch. */
  roomy?: boolean;
}

/**
 * A selectable option drawn as a bordered card: a toggle button with a grid inside, so a label, an
 * aside and a description line up. For lists of choices that need more than a radio's label.
 */
export const OptionCard = forwardRef<HTMLButtonElement, OptionCardProps>(
  ({ selected, emphasis, armed, keyed, roomy, type = "button", children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      {...stripStyle(props)}
      className={cx(
        "relative grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-x-ds-3 gap-y-ds-1 border px-ds-4 text-left transition-colors duration-ds-fast ease-ds-standard",
        keyed && "sm:grid-cols-[26px_minmax(0,1fr)_auto]",
        roomy ? "min-h-14 py-ds-3" : "min-h-12 py-ds-3",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
        "disabled:cursor-not-allowed",
        emphasis
          ? "border-ds-accent bg-ds-accent text-ds-on-accent hover:bg-ds-accent-hover"
          : selected
            ? "border-ds-ink bg-ds-accent-soft text-ds-ink ring-1 ring-ds-ink"
            : "border-ds-line-strong bg-ds-surface text-ds-ink hover:bg-ds-sunken",
        armed && "ring-2 ring-ds-ink ring-offset-2",
      )}
    >
      {children}
    </button>
  ),
);
OptionCard.displayName = "OptionCard";

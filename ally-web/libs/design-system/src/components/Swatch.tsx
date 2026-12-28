import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface SwatchProps extends Omit<
  NoStyle<ButtonHTMLAttributes<HTMLButtonElement>>,
  "color" | "children"
> {
  /** The colour the swatch shows: any CSS colour value. This is data (a label's colour), not styling. */
  color: string;
  /** Whether this is the chosen colour; sets `aria-pressed` and draws the ring. */
  selected?: boolean;
  /** Names the colour for assistive technology. */
  "aria-label": string;
}

/**
 * One colour in a row of colour choices: a small square button filled with the colour, ringed when
 * chosen, dimmed when it can't be picked. Several of them make a palette.
 */
export const Swatch = forwardRef<HTMLButtonElement, SwatchProps>(
  ({ color, selected = false, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      {...stripStyle(props)}
      style={{ background: color }}
      className={cx(
        "h-6 w-6 shrink-0 rounded-ds-control border-2 transition-[border-color] duration-ds-fast ease-ds-standard",
        selected ? "border-ds-ink" : "border-transparent hover:border-ds-line-strong",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
        "disabled:cursor-not-allowed disabled:opacity-25",
      )}
    />
  ),
);
Swatch.displayName = "Swatch";

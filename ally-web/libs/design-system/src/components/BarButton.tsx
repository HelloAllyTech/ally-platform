import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface BarButtonProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  /** The current section: bolder and in the accent colour. */
  active?: boolean;
}

/** One item of a bottom navigation bar that opens something instead of navigating: an icon over a
 *  short label, filling its share of the bar. */
export const BarButton = forwardRef<HTMLButtonElement, BarButtonProps>(
  ({ active = false, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      {...stripStyle(props)}
      className={cx(
        "ds-type-caption flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-ds-1 text-center",
        active ? "font-semibold text-ds-accent" : "text-ds-muted",
        "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ds-accent",
      )}
    />
  ),
);
BarButton.displayName = "BarButton";

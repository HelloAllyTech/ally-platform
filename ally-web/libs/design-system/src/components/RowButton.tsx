import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface RowButtonProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  /** When defined the row is a toggle (`aria-pressed`) and is highlighted while true. Leave it
   *  undefined for a plain clickable row. */
  selected?: boolean;
}

/** A full-width, left-aligned clickable row for lists and cards with multi-line children. */
export const RowButton = forwardRef<HTMLButtonElement, RowButtonProps>(
  ({ selected, type = "button", children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      {...stripStyle(props)}
      className={cx(
        "flex w-full items-start gap-ds-2 rounded-ds-control border border-transparent px-ds-3 py-ds-2 text-left text-ds-ink",
        "transition-[background-color] duration-ds-fast ease-ds-standard hover:bg-ds-sunken",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
        selected && "bg-ds-accent-soft hover:bg-ds-accent-soft",
      )}
    >
      {children}
    </button>
  ),
);
RowButton.displayName = "RowButton";

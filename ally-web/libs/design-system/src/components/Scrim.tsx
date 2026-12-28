import { forwardRef, type ButtonHTMLAttributes } from "react";

import { stripStyle, type NoStyle } from "../lib/types";

export interface ScrimProps extends Omit<
  NoStyle<ButtonHTMLAttributes<HTMLButtonElement>>,
  "aria-label" | "tabIndex" | "type"
> {
  /** Says what a click does, e.g. "Close menu". Required: the scrim is a real button. */
  "aria-label": string;
  /** Lets keyboard users tab to the scrim. Off by default: Escape or a close button is the
   *  keyboard way out, so the scrim is only a pointer target. */
  focusable?: boolean;
}

/** A full-size click-away layer behind a sheet, menu or palette. Place it as a sibling just under
 *  the surface it dismisses, inside a `relative` (or `fixed`) parent; it fills that parent. It uses
 *  the same shade as the Dialog backdrop. */
export const Scrim = forwardRef<HTMLButtonElement, ScrimProps>(
  ({ focusable = false, ...rawProps }, ref) => {
    const props = stripStyle(rawProps);
    if (!props["aria-label"]) {
      throw new Error("Scrim: needs an aria-label that says what a click does");
    }
    return (
      <button
        ref={ref}
        type="button"
        tabIndex={focusable ? 0 : -1}
        {...props}
        className="absolute inset-0 cursor-default bg-ds-ink opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
      />
    );
  },
);

import { forwardRef, type ButtonHTMLAttributes } from "react";

import { Check } from "lucide-react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface PickTileProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  /** Whether the tile is chosen: dims it under a check mark. */
  selected?: boolean;
}

/** A picture (or other media) you can choose: clicking it toggles it, a chosen one shows a check
 *  over a scrim. For image libraries and galleries. */
export const PickTile = forwardRef<HTMLButtonElement, PickTileProps>(
  ({ selected = false, type = "button", children, ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      {...stripStyle(props)}
      className={cx(
        "relative flex items-center justify-center overflow-hidden rounded-ds-control transition-opacity duration-ds-fast ease-ds-standard hover:opacity-90",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
      )}
    >
      <span
        aria-hidden
        className={cx(
          "absolute inset-0 z-10 flex items-center justify-center bg-ds-immersive-bg/40 text-ds-immersive-ink transition-opacity duration-ds-base",
          selected ? "opacity-100" : "opacity-0",
        )}
      >
        <Check className="h-6 w-6" />
      </span>
      {children}
    </button>
  ),
);
PickTile.displayName = "PickTile";

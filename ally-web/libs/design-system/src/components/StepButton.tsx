import { forwardRef, type ButtonHTMLAttributes } from "react";

import { ChevronDown, ChevronUp } from "lucide-react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface StepButtonProps extends Omit<
  NoStyle<ButtonHTMLAttributes<HTMLButtonElement>>,
  "children"
> {
  direction: "up" | "down";
  /** Names the button, e.g. "Increase". */
  "aria-label": string;
}

/** A tiny chevron button for stacking a spinner beside a number inside a table cell. */
export const StepButton = forwardRef<HTMLButtonElement, StepButtonProps>(
  ({ direction, type = "button", ...props }, ref) => {
    const Icon = direction === "up" ? ChevronUp : ChevronDown;
    return (
      <button
        ref={ref}
        type={type}
        {...stripStyle(props)}
        className={cx(
          "flex items-center justify-center text-ds-ink-2 transition-colors duration-ds-fast ease-ds-standard hover:text-ds-ink",
          "disabled:cursor-not-allowed disabled:text-ds-line-strong",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
        )}
      >
        <Icon aria-hidden className="h-2.5 w-2.5" />
      </button>
    );
  },
);
StepButton.displayName = "StepButton";

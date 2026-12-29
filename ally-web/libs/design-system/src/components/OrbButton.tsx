import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface OrbButtonProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  /** Names the button: it has only an icon. */
  "aria-label": string;
  /** Live level (1 = rest) the orb scales to, e.g. from microphone volume. Data, not styling. */
  scale?: number;
  /** Dims and desaturates the orb while it is idle. */
  idle?: boolean;
  /** Pulses slowly (paused state). */
  breathing?: boolean;
}

/** The big round primary control of an immersive screen (the record orb). Sits on the immersive
 *  (always dark) surface. */
export const OrbButton = forwardRef<HTMLButtonElement, OrbButtonProps>(
  ({ scale = 1, idle = false, breathing = false, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      {...stripStyle(props)}
      style={{
        transform: `scale(${scale})`,
        transition: "transform 90ms linear, filter 500ms, opacity 500ms",
      }}
      className={cx(
        "relative flex h-24 w-24 cursor-pointer items-center justify-center rounded-ds-full bg-ds-immersive-accent text-ds-immersive-on-accent shadow-ds-float md:h-28 md:w-28",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ds-immersive-ink",
        "disabled:cursor-not-allowed",
        idle && "opacity-70 saturate-50",
        breathing && "animate-pulse",
      )}
    />
  ),
);
OrbButton.displayName = "OrbButton";

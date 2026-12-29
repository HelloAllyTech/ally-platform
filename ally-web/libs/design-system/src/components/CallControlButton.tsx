import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export type CallControlTone = "default" | "active" | "danger";

export interface CallControlButtonProps extends NoStyle<
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children">
> {
  icon: ReactNode;
  /** The visible words; with `iconOnly`, the accessible name. */
  label: string;
  /** "active": a toggle that is on. "danger": ends the call, or a muted microphone. */
  tone?: CallControlTone;
  iconOnly?: boolean;
  /** An unread dot, with these words for screen readers. */
  dot?: string | null;
}

const TONE: Record<CallControlTone, string> = {
  default: "bg-ds-immersive-surface text-ds-immersive-ink hover:bg-ds-immersive-hover",
  active: "bg-ds-immersive-accent text-ds-immersive-on-accent",
  danger: "bg-ds-immersive-danger text-ds-immersive-on-danger",
};

/** One control of a voice or video call's bar: an icon and a short label in a pill, on the
 *  immersive (always dark) surface. */
export const CallControlButton = forwardRef<HTMLButtonElement, CallControlButtonProps>(
  ({ icon, label, tone = "default", iconOnly = false, dot, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={iconOnly ? label : undefined}
      {...stripStyle(props)}
      className={cx(
        "ds-type-label relative inline-flex h-12 cursor-pointer items-center justify-center gap-ds-2 rounded-full",
        iconOnly ? "w-12" : "px-ds-4",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-immersive-ink",
        "disabled:cursor-not-allowed disabled:opacity-40",
        TONE[tone],
      )}
    >
      <span aria-hidden className="inline-flex [&>svg]:h-5 [&>svg]:w-5">
        {icon}
      </span>
      {!iconOnly && <span>{label}</span>}
      {dot && (
        <>
          <span
            aria-hidden
            className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-ds-immersive-live"
          />
          <span className="sr-only">, {dot}</span>
        </>
      )}
    </button>
  ),
);
CallControlButton.displayName = "CallControlButton";

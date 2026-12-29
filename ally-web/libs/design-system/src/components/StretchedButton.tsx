import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export type StretchedButtonProps = NoStyle<ButtonHTMLAttributes<HTMLButtonElement>>;

/**
 * The main action of a list row: a text-styled button whose click area stretches over the whole
 * row (the nearest positioned ancestor, `relative`), so the row is one big target while other
 * controls inside it (placed above, `relative z-10`) stay separately clickable. Put `group` on the
 * row to underline the text while focus is inside.
 */
export const StretchedButton = forwardRef<HTMLButtonElement, StretchedButtonProps>(
  ({ type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      {...stripStyle(props)}
      className={cx(
        "text-left ds-type-label leading-snug text-ds-ink after:absolute after:inset-0 after:content-['']",
        "focus-visible:outline-none group-focus-within:underline",
      )}
    />
  ),
);
StretchedButton.displayName = "StretchedButton";

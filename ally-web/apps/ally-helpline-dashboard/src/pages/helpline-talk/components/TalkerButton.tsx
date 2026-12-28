import { ButtonHTMLAttributes, forwardRef } from "react";

import { Button } from "@ally-ui-mono/design-system";

type Variant = "primary" | "secondary" | "ghost" | "danger";

export interface TalkerButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "style"> {
  variant?: Variant;
  fullWidth?: boolean;
}

/**
 * The talker page's button: the library Button (a touch-sized target, a visible focus ring, no
 * hover lift: this page is used one-handed on a phone, often by someone in distress, and should
 * feel calm rather than lively). `className` styles the wrapper, so callers can only place it.
 */
export const TalkerButton = forwardRef<HTMLButtonElement, TalkerButtonProps>(
  ({ variant = "primary", fullWidth, className = "", type = "button", ...props }, ref) => (
    <div className={`${fullWidth ? "w-full [&>button]:w-full" : ""} ${className}`}>
      <Button ref={ref} type={type} variant={variant} {...props} />
    </div>
  ),
);

TalkerButton.displayName = "TalkerButton";

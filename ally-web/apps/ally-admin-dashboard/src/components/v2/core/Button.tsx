import React from "react";

/** Mono key cap: "A", "Enter ↵". */
export const Kbd: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <kbd className="ally-kbd">{children}</kbd>
);

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "icon" | "bare";

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  /** Fill the width of its container. */
  fullWidth?: boolean;
};

/**
 * A v2 button. One height (44px) for every variant.
 * - `primary`: the screen's one main action (ink, or the brand colour on visitor pages).
 * - `secondary`: any other action. `ghost`: a quiet one. `danger`: deletes or cannot be undone.
 * - `icon`: a square, icon-only action (give it an `aria-label`).
 * - `bare`: no look of its own. For a tab, a row, a card or a menu item that is clickable: the
 *   screen's class draws it. It is still this component, so focus and press behave the same.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "secondary", fullWidth = false, className = "", type = "button", ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      className={`${variant === "bare" ? "ally-bare" : `ally-btn ally-btn--${variant} ally-press`}${
        fullWidth ? " ally-btn--block" : ""
      } ${className}`.trim()}
      {...rest}
    />
  ),
);
Button.displayName = "Button";

/**
 * The screen's primary action, with the "press Enter ↵" hint beside it on desktop. The hint is a
 * reminder only: Enter itself is bound by the screen (`useEnterToSubmit`) or a form.
 */
export const PrimaryButton = React.forwardRef<
  HTMLButtonElement,
  ButtonProps & { enterHint?: string }
>(({ enterHint, children, ...rest }, ref) => (
  <div className="ally-btn-row">
    <Button ref={ref} variant="primary" {...rest}>
      {children}
    </Button>
    {enterHint && !rest.disabled && (
      <span className="ally-enter-hint" aria-hidden="true">
        {enterHint}
      </span>
    )}
  </div>
));
PrimaryButton.displayName = "PrimaryButton";

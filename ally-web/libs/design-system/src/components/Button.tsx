import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { Loader2 } from "lucide-react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "link";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends NoStyle<ButtonHTMLAttributes<HTMLButtonElement>> {
  variant?: ButtonVariant;
  /** "xs" (24px) is for icon-only buttons in dense rows; give it an `aria-label`. */
  size?: ButtonSize;
  /** Shows progress and blocks clicks; the label stays so the button keeps its width. */
  loading?: boolean;
  /** Icon-only buttons must say what they do. */
  "aria-label"?: string;
  icon?: ReactNode;
  iconOnly?: boolean;
  /** Where the label and icon sit when the button is wider than its content. */
  align?: "start" | "center";
  /** Lets a long label wrap onto several lines; the button grows in height instead of clipping. */
  wrap?: boolean;
  /** Stretches to the width of its container (a form's submit, a card's action row). */
  fullWidth?: boolean;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-ds-accent text-ds-on-accent hover:bg-ds-accent-hover border border-transparent",
  secondary: "bg-ds-surface text-ds-ink border border-ds-line-strong hover:bg-ds-sunken",
  ghost: "bg-transparent text-ds-ink border border-transparent hover:bg-ds-sunken",
  danger: "bg-ds-danger text-ds-on-danger border border-transparent hover:opacity-90",
  link: "bg-transparent text-ds-accent-text underline underline-offset-4 hover:text-ds-accent-text-hover p-0 border-0",
};
const SIZE: Record<ButtonSize, string> = {
  xs: "h-6 px-ds-2 ds-type-caption max-md:min-h-ds-control [&_svg]:h-3.5 [&_svg]:w-3.5",
  sm: "h-8 px-ds-3 ds-type-body-compact max-md:min-h-ds-control",
  md: "h-ds-control px-ds-4 ds-type-label",
  lg: "h-12 px-ds-6 ds-type-label",
};
const ICON_ONLY: Record<ButtonSize, string> = {
  xs: "h-6 w-6 max-md:min-h-ds-control max-md:min-w-ds-control [&_svg]:h-3.5 [&_svg]:w-3.5",
  sm: "h-8 w-8 max-md:min-h-ds-control max-md:min-w-ds-control",
  md: "h-ds-control w-ds-control",
  lg: "h-12 w-12",
};

/** A size's classes without its fixed height, for a button that grows with a wrapped label. */
const growing = (size: ButtonSize) =>
  SIZE[size]
    .split(" ")
    .filter(c => !c.startsWith("h-"))
    .join(" ");

/** A link's type size, without the box (height and padding) a button gets. */
const plain = (size: ButtonSize) =>
  SIZE[size]
    .split(" ")
    .filter(c => !c.startsWith("h-") && !c.startsWith("px-"))
    .join(" ");

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      loading = false,
      icon,
      iconOnly = false,
      align = "center",
      wrap = false,
      fullWidth = false,
      children,
      disabled,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const rest = stripStyle(props);
    if (iconOnly && !rest["aria-label"]) {
      throw new Error("Button: an icon-only button needs an aria-label");
    }
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        data-variant={variant}
        data-size={size}
        className={cx(
          // A link reads as part of its sentence: plain inline text that wraps with it, no box.
          variant === "link"
            ? "relative inline align-baseline"
            : "relative inline-flex items-center",
          align === "start" ? "justify-start" : "justify-center",
          "gap-ds-2 overflow-hidden rounded-ds-control [&>svg]:shrink-0",
          wrap ? "whitespace-normal" : "whitespace-nowrap",
          "transition-[background-color,transform,opacity] duration-ds-fast ease-ds-standard",
          "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
          VARIANT[variant],
          iconOnly
            ? ICON_ONLY[size]
            : variant === "link"
              ? plain(size)
              : wrap
                ? cx(growing(size), "h-auto py-ds-2")
                : SIZE[size],
          fullWidth && "w-full",
        )}
        {...rest}
      >
        {loading && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-full origin-left animate-pulse bg-current opacity-10"
          />
        )}
        {loading ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : icon}
        {!iconOnly && children}
      </button>
    );
  },
);

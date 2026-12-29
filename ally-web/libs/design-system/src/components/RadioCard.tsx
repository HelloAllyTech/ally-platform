import { type InputHTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface RadioCardProps extends Omit<
  NoStyle<InputHTMLAttributes<HTMLInputElement>>,
  "type" | "children" | "onChange"
> {
  /** The group's name; every card of one group shares it. */
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  /** `card` hides the radio and rings the whole card (a thumbnail with a caption); `row` shows the
   *  radio beside its label in a list row. */
  variant?: "card" | "row";
  /** Hover text. */
  title?: string;
  /** The card's content. */
  children: ReactNode;
  /** Card width: a thumbnail gallery uses a narrower one. */
  compact?: boolean;
}

/**
 * One choice of a radio group drawn as a card or a list row. The native radio is kept (arrow keys,
 * form semantics); put several in a `role="radiogroup"` container.
 */
export function RadioCard({
  variant = "card",
  checked,
  onChange,
  title,
  compact,
  children,
  ...rest
}: RadioCardProps) {
  const input = stripStyle(rest);
  const row = variant === "row";
  return (
    <label
      title={title}
      className={cx(
        "flex cursor-pointer transition-colors duration-ds-fast ease-ds-standard",
        row
          ? "min-w-0 flex-1 items-center gap-ds-2 text-ds-ink"
          : cx(
              "relative shrink-0 snap-start flex-col overflow-hidden rounded-ds-card border bg-ds-surface has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ds-accent",
              compact ? "w-24" : "w-32",
              checked
                ? "border-ds-accent ring-1 ring-ds-accent"
                : "border-ds-line hover:bg-ds-sunken",
            ),
        input.disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        {...input}
        type="radio"
        checked={checked}
        onChange={() => onChange(input.value as string)}
        className={row ? "accent-ds-accent" : "sr-only"}
      />
      {children}
      {!row && checked && (
        <span
          aria-hidden="true"
          className="ds-type-caption absolute right-ds-1 top-ds-1 flex h-5 w-5 items-center justify-center rounded-ds-full bg-ds-accent text-ds-on-accent"
        >
          ✓
        </span>
      )}
    </label>
  );
}

import { forwardRef, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type DivProps } from "../lib/types";

export interface CardProps extends DivProps {
  children: ReactNode;
  /** Makes the whole card one control that lifts on hover. Pass `onClick`. */
  interactive?: boolean;
}

/** Hairline-bordered white surface. No shadow: shadow is reserved for floating layers. */
export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ interactive = false, children, ...props }, ref) => {
    const rest = stripStyle(props);
    return (
      <div
        ref={ref}
        {...(interactive
          ? {
              role: "button",
              tabIndex: 0,
              onKeyDown: e => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              },
            }
          : {})}
        {...rest}
        className={cx(
          "rounded-ds-card border border-ds-line bg-ds-surface p-ds-5 text-ds-ink",
          interactive &&
            "cursor-pointer transition-[transform,border-color] duration-ds-base ease-ds-liquid hover:-translate-y-0.5 hover:border-ds-line-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
        )}
      >
        {children}
      </div>
    );
  },
);

import { forwardRef, type AnchorHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

export interface LinkProps extends NoStyle<AnchorHTMLAttributes<HTMLAnchorElement>> {
  /** Label read out for a link that opens a new tab; it is added, hidden, after the text. */
  newTabLabel?: string;
}

/**
 * A real anchor in running text: accent colour, underlined, with a visible focus ring. A link that
 * opens a new tab (`target="_blank"`) always gets `rel="noopener noreferrer"`, and `newTabLabel`
 * says so to a screen reader.
 */
export const Link = forwardRef<HTMLAnchorElement, LinkProps>(
  ({ children, newTabLabel, target, rel, ...props }, ref) => (
    <a
      ref={ref}
      target={target}
      rel={target === "_blank" ? "noopener noreferrer" : rel}
      {...stripStyle(props)}
      className={cx(
        "text-ds-accent-text underline underline-offset-4 hover:text-ds-accent-text-hover",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ds-accent",
      )}
    >
      {children}
      {target === "_blank" && newTabLabel ? (
        <span className="sr-only"> ({newTabLabel})</span>
      ) : null}
    </a>
  ),
);
Link.displayName = "Link";

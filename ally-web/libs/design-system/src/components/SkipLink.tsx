import type { ReactNode } from "react";

export interface SkipLinkProps {
  /** The `id` of the page's `<main>`. */
  targetId: string;
  /** The words, translated where the app is, e.g. "Skip to content". */
  children: ReactNode;
}

/**
 * The first thing a keyboard user can reach: hidden until it has focus, then a button-like link at
 * the top-left that jumps past the navigation to the page's main region. Put it first in the page
 * and give the target `<main>` the same `id` and `tabIndex={-1}`.
 */
export function SkipLink({ targetId, children }: SkipLinkProps) {
  return (
    <a
      href={`#${targetId}`}
      className="ds-type-label sr-only focus:not-sr-only focus:fixed focus:left-ds-2 focus:top-ds-2 focus:z-[1001] focus:rounded-ds-control focus:bg-ds-surface focus:px-ds-3 focus:py-ds-2 focus:text-ds-ink focus:shadow-ds-float focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
    >
      {children}
    </a>
  );
}

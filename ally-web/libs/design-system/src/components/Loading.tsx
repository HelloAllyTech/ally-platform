import type { ReactNode } from "react";

import { cx } from "../lib/cx";

/** Placeholder shaped like the content it stands in for. Hidden from assistive tech: announce loading once, on the region. */
export function Skeleton({ lines = 1, block = false }: { lines?: number; block?: boolean }) {
  if (block)
    return <div aria-hidden className="h-24 w-full animate-pulse rounded-ds-card bg-ds-sunken" />;
  return (
    <div aria-hidden className="flex flex-col gap-ds-2">
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          className={cx(
            "h-4 animate-pulse rounded-ds-sm bg-ds-sunken",
            i === lines - 1 && lines > 1 ? "w-2/3" : "w-full",
          )}
        />
      ))}
    </div>
  );
}

/** A spinning ring for work in progress. `label` is announced to assistive tech and, with `showLabel`, shown beside the ring. */
export function Spinner({
  label,
  size = "md",
  showLabel = false,
}: {
  label: string;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
}) {
  const box =
    size === "sm" ? "h-4 w-4 border-2" : size === "lg" ? "h-8 w-8 border-4" : "h-6 w-6 border-2";
  return (
    <span role="status" className="inline-flex items-center gap-ds-2 text-ds-muted">
      <span
        aria-hidden
        className={cx(
          "inline-block animate-spin rounded-full border-ds-line border-t-ds-accent",
          box,
        )}
      />
      {showLabel ? (
        <span className="ds-type-body-compact">{label}</span>
      ) : (
        <span className="sr-only">{label}</span>
      )}
    </span>
  );
}

/** Wraps a region: announces "Loading" once and shows the skeleton until `loading` is false. */
export function LoadingRegion({
  loading,
  skeleton,
  children,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}) {
  return (
    <div aria-busy={loading} aria-live="polite">
      {loading ? (
        <>
          <span className="sr-only">Loading</span>
          {skeleton}
        </>
      ) : (
        children
      )}
    </div>
  );
}

/** What to show when there is nothing yet: say what this place is for and offer the first step. */
export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-ds-3 rounded-ds-card border border-dashed border-ds-line-strong p-ds-10 text-center">
      {icon && (
        <div aria-hidden className="text-ds-muted">
          {icon}
        </div>
      )}
      <h3 className="ds-type-h4 text-ds-ink">{title}</h3>
      {description && <p className="ds-type-body-compact max-w-md text-ds-muted">{description}</p>}
      {action}
    </div>
  );
}

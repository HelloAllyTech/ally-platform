import type { ReactNode } from "react";

/** Page title, optional description, and the page's primary actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-ds-4 pb-ds-5">
      <div className="flex flex-col gap-ds-1">
        <h1 className="ds-type-h1 text-ds-ink">{title}</h1>
        {description && (
          <p className="ds-type-body-compact max-w-2xl text-ds-muted">{description}</p>
        )}
      </div>
      {actions && <div className="flex gap-ds-2">{actions}</div>}
    </header>
  );
}

/** Filters under the header; stays visible while the content scrolls. */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="search"
      className="sticky top-0 z-10 flex flex-wrap items-end gap-ds-3 border-b border-ds-line bg-ds-paper py-ds-3"
    >
      {children}
    </div>
  );
}

/** One headline number with its label and, optionally, how it moved. */
export function StatTile({
  label,
  value,
  delta,
  tone = "neutral",
}: {
  label: string;
  value: string;
  delta?: string;
  tone?: "neutral" | "good" | "bad";
}) {
  return (
    <div className="flex flex-col gap-ds-1 rounded-ds-card border border-ds-line bg-ds-surface p-ds-4">
      <p className="ds-type-caption text-ds-muted">{label}</p>
      <p className="ds-type-h2 text-ds-ink">{value}</p>
      {delta && (
        <p
          className={`ds-type-caption ${tone === "good" ? "text-ds-success" : tone === "bad" ? "text-ds-danger" : "text-ds-muted"}`}
        >
          {delta}
        </p>
      )}
    </div>
  );
}

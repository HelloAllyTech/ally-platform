import type { ReactNode } from "react";

/** Dark, immersive stage for voice and video. Uses the `immersive-*` tokens, which look the same in light and dark themes. */
export function CallRoom({
  title,
  status,
  children,
  controls,
}: {
  title: string;
  status?: ReactNode;
  children: ReactNode;
  controls: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="flex min-h-96 flex-col rounded-ds-card bg-ds-immersive-bg text-ds-immersive-ink"
    >
      <header className="flex items-center justify-between border-b border-ds-immersive-line p-ds-4">
        <h2 className="ds-type-h4">{title}</h2>
        {status && (
          <div className="ds-type-caption flex items-center gap-ds-2 text-ds-immersive-muted">
            {status}
          </div>
        )}
      </header>
      <div className="flex flex-1 items-center justify-center p-ds-6">{children}</div>
      <footer className="flex items-center justify-center gap-ds-3 border-t border-ds-immersive-line p-ds-4">
        {controls}
      </footer>
    </section>
  );
}

/** "Live" indicator dot with text, so state is never colour alone. */
export function LiveBadge({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-ds-1">
      <span aria-hidden className="h-2 w-2 animate-pulse rounded-ds-full bg-ds-immersive-live" />
      {label}
    </span>
  );
}

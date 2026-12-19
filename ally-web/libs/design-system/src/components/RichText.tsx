import type { ReactNode } from "react";

import { Info } from "lucide-react";

/** A reading column: comfortable line length and spacing for long text. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className="ds-type-body mx-auto max-w-prose text-ds-ink [&_a]:text-ds-accent [&_a]:underline [&_a]:underline-offset-4 [&_h2]:ds-type-h2 [&_h3]:ds-type-h3 [&_h2]:mt-ds-8 [&_h3]:mt-ds-6 [&_p]:mt-ds-4 [&_ul]:mt-ds-4 [&_ul]:list-disc [&_ul]:pl-ds-6 [&_ol]:mt-ds-4 [&_ol]:list-decimal [&_ol]:pl-ds-6 [&_code]:ds-type-code [&_code]:rounded-ds-sm [&_code]:bg-ds-sunken [&_code]:px-ds-1">
      {children}
    </div>
  );
}

/** Accent-edged aside for a tip or warning inside long text. */
export function Callout({
  title,
  tone = "info",
  children,
}: {
  title?: string;
  tone?: "info" | "warning";
  children: ReactNode;
}) {
  return (
    <aside
      className={`my-ds-5 flex gap-ds-3 rounded-ds-control border-l-4 bg-ds-sunken p-ds-4 ${tone === "warning" ? "border-ds-warning" : "border-ds-accent"}`}
    >
      <Info aria-hidden className="mt-1 h-4 w-4 shrink-0 text-ds-muted" />
      <div className="ds-type-body-compact">
        {title && <p className="ds-type-label">{title}</p>}
        {children}
      </div>
    </aside>
  );
}

/** Block of code or an ID. Monospace is only for this. */
export function CodeBlock({ children, label }: { children: string; label: string }) {
  return (
    <pre
      aria-label={label}
      tabIndex={0}
      className="ds-type-code my-ds-4 overflow-auto rounded-ds-control border border-ds-line bg-ds-sunken p-ds-4 text-ds-ink"
    >
      <code>{children}</code>
    </pre>
  );
}

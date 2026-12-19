import type { ReactNode } from "react";

import { cx } from "../lib/cx";

export interface ChatMessageProps {
  role: "user" | "assistant";
  children: ReactNode;
  /** Source links under an assistant answer. */
  citations?: { id: string; label: string; href: string }[];
  /** Shown while the assistant is still writing. */
  streaming?: boolean;
}

/** User messages sit in a tinted bubble; assistant messages are plain reading text with sources underneath. */
export function ChatMessage({ role, children, citations, streaming }: ChatMessageProps) {
  const user = role === "user";
  return (
    <div className={cx("flex", user ? "justify-end" : "justify-start")}>
      <div
        className={cx(
          "ds-type-body max-w-prose",
          user ? "rounded-ds-card bg-ds-accent-soft px-ds-4 py-ds-2 text-ds-ink" : "text-ds-ink",
        )}
      >
        <div aria-busy={streaming || undefined}>
          {children}
          {streaming && (
            <span
              aria-hidden
              className="ml-1 inline-block h-4 w-1 animate-pulse bg-ds-accent align-middle"
            />
          )}
        </div>
        {!user && citations && citations.length > 0 && (
          <ol
            aria-label="Sources"
            className="ds-type-caption mt-ds-2 flex list-none flex-wrap gap-ds-2 p-0"
          >
            {citations.map((c, i) => (
              <li key={c.id}>
                <a
                  href={c.href}
                  className="inline-flex items-center gap-ds-1 rounded-ds-full border border-ds-line px-ds-2 text-ds-accent hover:bg-ds-sunken"
                >
                  <span aria-hidden>{i + 1}</span>
                  {c.label}
                </a>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** Scrolling transcript. `role="log"` makes new messages announce politely. */
export function ChatThread({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="log" aria-label={label} aria-live="polite" className="flex flex-col gap-ds-4">
      {children}
    </div>
  );
}

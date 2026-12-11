import React from "react";

/** `{name}` → its value; a missing one stays as written. */
export const fillIn = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

/**
 * Text with `**bold**` (TEXTS-TE1 lines, and the plan's goal lines from the server) as React
 * nodes. Nothing else is read as markup: no HTML, no links.
 */
export const rich = (text: string): React.ReactNode[] =>
  text
    .split(/\*\*(.+?)\*\*/g)
    .map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : part))
    .filter(part => part !== "");

/** A small lock, for Ally's fixed parts. */
export const lockIcon = (
  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true" focusable="false">
    <path
      d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    />
  </svg>
);

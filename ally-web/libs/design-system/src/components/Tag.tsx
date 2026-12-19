import type { ReactNode } from "react";

import { cx } from "../lib/cx";

export type TagTone = "neutral" | "accent" | "success" | "warning" | "danger";
const TONE: Record<TagTone, string> = {
  neutral: "bg-ds-sunken text-ds-ink-2",
  accent: "bg-ds-accent-soft text-ds-accent",
  success: "bg-ds-success-bg text-ds-success",
  warning: "bg-ds-warning-bg text-ds-warning",
  danger: "bg-ds-danger-bg text-ds-danger",
};

/** Soft pill for a status or category. Colour never carries meaning alone: always give it text. */
export function Tag({ tone = "neutral", children }: { tone?: TagTone; children: ReactNode }) {
  return (
    <span
      className={cx(
        "ds-type-caption inline-flex items-center rounded-ds-full px-ds-2 py-px font-semibold",
        TONE[tone],
      )}
    >
      {children}
    </span>
  );
}

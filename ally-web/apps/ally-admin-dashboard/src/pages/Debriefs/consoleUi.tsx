import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";

/** The outlined "back" link the PM agent, Settings and session pages open with. */
/**
 * Back to where the viewer came from. `labelClassName` lets a crowded header
 * hide the label at some widths (e.g. `sr-only`); the label then stays as the
 * tooltip and for screen readers.
 */
export const BackLink: React.FC<{
  to: string;
  children: React.ReactNode;
  labelClassName?: string;
}> = ({ to, children, labelClassName }) => (
  <Link
    to={to}
    title={labelClassName && typeof children === "string" ? children : undefined}
    className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-primary-500 px-2.5 text-sm text-primary-500 no-underline hover:text-primary-600"
  >
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3L5 8l5 5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
    {labelClassName ? <span className={labelClassName}>{children}</span> : children}
  </Link>
);

export type TagTone = "neutral" | "info" | "success" | "warning" | "danger" | "urgent" | "flag";

const TAG: Record<TagTone, string> = {
  neutral: "bg-neutral-100 text-neutral-900",
  info: "bg-primary-50 text-primary-700",
  success: "bg-success-50 text-success-600",
  warning: "bg-ds-warning-bg text-ds-warning",
  danger: "bg-destructive-100 text-destructive-600",
  urgent: "bg-destructive-500 text-white",
  flag: "bg-destructive-100 text-destructive-600",
};

/** A Carbon-coloured tag as a span: cards are links, and a Carbon Tag is a button. */
export const ConsoleTag: React.FC<{
  tone?: TagTone;
  children: React.ReactNode;
  title?: string;
  testId?: string;
}> = ({ tone = "neutral", children, title, testId }) => (
  <span
    title={title}
    data-testid={testId}
    className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TAG[tone]}`}
  >
    {children}
  </span>
);

/** The house segmented switcher (category picker, Debrief column tabs). */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  role = "group",
}: {
  items: Array<{ id: T; label: React.ReactNode }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  role?: "group" | "tablist";
}) {
  return (
    <div
      role={role}
      aria-label={label}
      className="inline-flex flex-wrap gap-1 rounded-sm bg-ds-sunken p-1"
    >
      {items.map(item => {
        const on = item.id === value;
        return (
          <Button
            key={item.id}
            variant={on ? "primary" : "ghost"}
            size="sm"
            role={role === "tablist" ? "tab" : undefined}
            aria-selected={role === "tablist" ? on : undefined}
            aria-pressed={role === "group" ? on : undefined}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </Button>
        );
      })}
    </div>
  );
}

/** A grey tile: the house `#F4F4F4` surface with 2px corners. */
export const Tile: React.FC<{
  children: React.ReactNode;
  className?: string;
  testId?: string;
  id?: string;
}> = ({ children, className, testId, id }) => (
  <div id={id} data-testid={testId} className={`rounded-sm bg-neutral-50 ${className ?? ""}`}>
    {children}
  </div>
);

/**
 * One open/close control for a block of detail: a text button (`aria-expanded`) that shows or hides
 * its children. The children are not rendered while closed. `openLabel` defaults to `label`.
 */
export const Disclosure: React.FC<{
  label: React.ReactNode;
  openLabel?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  buttonTestId?: string;
  testId?: string;
}> = ({ label, openLabel, children, className, buttonTestId, testId }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={className} data-testid={testId}>
      <div className="self-start">
        <Button
          variant="link"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          data-testid={buttonTestId}
        >
          {open ? (openLabel ?? label) : label}
        </Button>
      </div>
      {open && children}
    </div>
  );
};

import React from "react";

import {
  Button,
  Checkbox,
  Combobox,
  Input,
  Select as DsSelect,
  Textarea,
} from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";

import type { TemplateIssue } from "./templatesAdminApi";

/** The problems at or under a path: `lists.2` covers `lists.2.line`. */
export const issuesAt = (issues: TemplateIssue[], path: string): TemplateIssue[] =>
  issues.filter(i => i.path === path || i.path.startsWith(`${path}.`));

/** Only the problems exactly at a path (what a single field shows). */
export const issuesOn = (issues: TemplateIssue[], path: string): TemplateIssue[] =>
  issues.filter(i => i.path === path);

/** A new array with item `i` replaced by `next`. */
export const replaceAt = <T,>(list: T[], i: number, next: T): T[] =>
  list.map((x, n) => (n === i ? next : x));

/** A new array with item `i` removed. */
export const removeAt = <T,>(list: T[], i: number): T[] => list.filter((_, n) => n !== i);

/** A new array with item `i` moved by `by` places (kept in range). */
export const moveBy = <T,>(list: T[], i: number, by: number): T[] => {
  const to = i + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[i], next[to]] = [next[to], next[i]];
  return next;
};

export const toLines = (text: string): string[] =>
  text
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean);

export const fromLines = (lines: string[] | undefined): string => (lines ?? []).join("\n");

/** A help tooltip for a control that isn't obvious from its label. */
export const Hint: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <Button variant="ghost" size="sm" iconOnly aria-label={label} icon={<TooltipIcon />} />
  </Tooltip>
);

/** What a field shows when the server found something wrong with it. */
export const Problems: React.FC<{ issues: TemplateIssue[] }> = ({ issues }) =>
  issues.length ? (
    <ul className="space-y-ds-1" data-testid="field-problems">
      {issues.map((i, n) => (
        <li
          key={n}
          className={
            i.severity === "error"
              ? "ds-type-caption text-ds-danger"
              : "ds-type-caption text-ds-muted"
          }
        >
          {i.message}
        </li>
      ))}
    </ul>
  ) : null;

interface FieldProps {
  label: string;
  hint?: string;
  tip?: string;
  issues?: TemplateIssue[];
  children: React.ReactNode;
  className?: string;
}

/** A labelled control with its help line and its problems. */
export const Field: React.FC<FieldProps> = ({
  label,
  hint,
  tip,
  issues = [],
  children,
  className,
}) => (
  <label className={`block text-sm space-y-1 ${className ?? ""}`}>
    <span className="inline-flex items-center gap-1 font-medium">
      {label}
      {tip && <Hint label={tip} />}
    </span>
    {children}
    {hint && <span className="ds-type-caption block text-ds-muted">{hint}</span>}
    <Problems issues={issues} />
  </label>
);

export const TextInput: React.FC<
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "className" | "style"> & {
    value: string;
    onChange: (value: string) => void;
  }
> = ({ onChange, ...rest }) => <Input {...rest} onChange={e => onChange(e.target.value)} />;

export const TextArea: React.FC<{
  value: string;
  onChange: (value: string) => void;
  rows?: number;
  testId?: string;
}> = ({ value, onChange, rows = 3, testId }) => (
  <Textarea
    rows={rows}
    value={value}
    data-testid={testId}
    onChange={e => onChange(e.target.value)}
  />
);

/** The library Select cannot hold an empty-string value, so "no choice" travels as this. */
const NONE = "__none__";

export const Select: React.FC<{
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; disabled?: boolean }[];
  testId?: string;
  /** Names the control when no wrapping label does. */
  ariaLabel?: string;
}> = ({ value, onChange, options, testId, ariaLabel }) => {
  // Eight or more choices need the searchable Combobox (the library asks for it).
  const many = options.length >= 8;
  return (
    <div data-testid={testId}>
      {many ? (
        <Combobox
          options={options
            .filter(o => !o.disabled)
            .map(o => ({ value: o.value || NONE, label: o.label }))}
          value={value || NONE}
          onValueChange={v => onChange(v === NONE ? "" : v)}
          aria-label={ariaLabel}
        />
      ) : (
        <DsSelect
          options={options.map(o => ({ ...o, value: o.value || NONE }))}
          value={value || NONE}
          onValueChange={v => onChange(v === NONE ? "" : v)}
          aria-label={ariaLabel}
        />
      )}
    </div>
  );
};

export const Check: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
}> = ({ label, hint, checked, onChange, testId }) => (
  <div data-testid={testId}>
    <Checkbox
      label={
        <span>
          <span className="font-medium">{label}</span>
          {hint && <span className="ds-type-caption block text-ds-muted">{hint}</span>}
        </span>
      }
      checked={checked}
      onCheckedChange={onChange}
    />
  </div>
);

/** A bordered group with a title row (name on the left, actions on the right). */
export const Card: React.FC<{
  title: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
  problems?: number;
}> = ({ title, actions, children, testId, problems = 0 }) => (
  <section
    className={`rounded-md border p-3 space-y-3 ${problems ? "border-red-700" : "border-border-light"}`}
    data-testid={testId}
  >
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="font-medium text-sm">{title}</h4>
      <div className="flex items-center gap-2">{actions}</div>
    </header>
    {children}
  </section>
);

/** "dental clinic!" → "dental_clinic": a template key from a name. */
export const keyFromName = (name: string): string => {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/g, "");
  return /^[a-z]/.test(base) ? base : base ? `t_${base}`.slice(0, 40) : "";
};

export const day = (at: string | null): string => (at ? new Date(at).toLocaleDateString() : "");

/** The error code ally-be put on a failed request, if any. */
export const errorCode = (error: unknown): string | undefined => {
  const data = (error as { data?: { errorCode?: string; code?: string } })?.data;
  return data?.errorCode ?? data?.code;
};

/** The problems a refused publish carried. */
export const issuesOfError = (error: unknown): TemplateIssue[] =>
  ((error as { data?: { issues?: TemplateIssue[] } })?.data?.issues ?? []) as TemplateIssue[];

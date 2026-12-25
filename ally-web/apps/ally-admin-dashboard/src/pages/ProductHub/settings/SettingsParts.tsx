import React, { useEffect, useState } from "react";

import { ChevronRight } from "@carbon/icons-react";

import { RowButton } from "@ally-ui-mono/design-system";

import { settingsBarCopy as c } from "../copy";
import { Button } from "../HubButton";
import { Checkbox, TextInput } from "../HubControls";

/** One group of settings: its name, what it's for, and its controls (12-23, canvas). */
export const SettingsCard: React.FC<{
  title: string;
  about?: string;
  /** Beside the title: a button, or a count. */
  aside?: React.ReactNode;
  testId?: string;
  children: React.ReactNode;
}> = ({ title, about, aside, testId, children }) => (
  <section
    aria-label={title}
    data-testid={testId}
    className="flex flex-col gap-4 border border-solid border-border-medium bg-white px-4 py-5"
  >
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div className={`flex min-w-0 flex-col gap-1 ${about ? "flex-[1_1_320px]" : "flex-1"}`}>
        <h3 className="m-0 text-lg font-semibold">{title}</h3>
        {about && <p className="m-0 max-w-[720px] text-sm text-typography-700">{about}</p>}
      </div>
      {aside}
    </div>
    {children}
  </section>
);

/** A page's name, one line on what it sets, and its History. */
export const SettingsHead: React.FC<{
  title: string;
  intro: string;
  onHistory?: () => void;
}> = ({ title, intro, onHistory }) => (
  <div className="flex items-start justify-between gap-4">
    <div className="flex min-w-0 flex-col gap-1">
      <h2 className="m-0 font-serif text-xl font-normal">{title}</h2>
      <p className="m-0 max-w-[720px] text-sm text-typography-700">{intro}</p>
    </div>
    {onHistory && (
      <Button kind="ghost" size="sm" onClick={onHistory}>
        {c.history}
      </Button>
    )}
  </div>
);

/** A page of closed blocks, at the width the canvas draws them. */
export const SettingsPage: React.FC<{ testId: string; children: React.ReactNode }> = ({
  testId,
  children,
}) => (
  <div className="relative flex w-full max-w-[1040px] flex-col gap-4" data-testid={testId}>
    {children}
  </div>
);

/** One block (12-25): closed, it says in a line what is set; opened, it holds the controls. */
export const SettingsBlock: React.FC<{
  title: string;
  summary: string;
  testId: string;
  children: React.ReactNode;
}> = ({ title, summary, testId, children }) => {
  const [open, setOpen] = useState(false);
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className="border border-solid border-border-medium bg-white"
    >
      <h3 className="m-0">
        <RowButton aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="flex min-h-11 min-w-0 flex-1 items-center gap-4 px-1">
            <span className="flex min-w-0 flex-1 items-baseline gap-4 max-md:flex-col max-md:gap-0.5">
              <span className="max-w-full shrink-0 truncate text-lg font-semibold">{title}</span>
              <span className="min-w-0 max-w-full truncate text-sm text-typography-700">
                {summary}
              </span>
            </span>
            <ChevronRight aria-hidden className={`shrink-0 ${open ? "rotate-90" : ""}`} />
          </span>
        </RowButton>
      </h3>
      {open && <div className="flex flex-col gap-6 px-4 pb-6 pt-2">{children}</div>}
    </section>
  );
};

export const SubHead: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h4 className="m-0 text-base font-semibold">{children}</h4>
);

export const Hint: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="m-0 max-w-[640px] text-sm text-typography-700">{children}</p>
);

/** A whole number. Emptied, it holds NaN until something is typed, and Save waits. */
export const NumberInput: React.FC<{
  id: string;
  label: string;
  hint?: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}> = ({ id, label, hint, value, min = 0, max, step, onChange }) => (
  <TextInput
    id={id}
    labelText={label}
    helperText={hint}
    type="number"
    min={min}
    max={max}
    step={step}
    value={Number.isNaN(value) ? "" : String(value)}
    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
      onChange(e.target.value === "" ? NaN : Number(e.target.value))
    }
  />
);

/** A least and a most, side by side, with one line on what they do. */
export const LeastAndMost: React.FC<{
  legend: string;
  note: string;
  children: React.ReactNode;
}> = ({ legend, note, children }) => (
  <fieldset className="m-0 flex min-w-0 max-w-[420px] flex-col gap-2 border-0 p-0">
    <legend className="pb-2 text-base font-semibold">{legend}</legend>
    <div className="grid grid-cols-2 gap-4">{children}</div>
    <Hint>{note}</Hint>
  </fieldset>
);

export const Tick: React.FC<{
  id: string;
  label: string;
  note?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}> = ({ id, label, note, checked, onChange }) => (
  <div className="flex flex-col gap-1">
    <Checkbox
      id={id}
      labelText={label}
      checked={checked}
      onChange={(_e: unknown, state: { checked: boolean }) => onChange(state.checked)}
    />
    {note && <p className="m-0 max-w-[640px] pl-7 text-sm text-typography-700">{note}</p>}
  </div>
);

/**
 * The bar a page with edits on it shows (12-25): what a save would change, line by line, with one
 * Save for the page, or why it can't be saved. Leaving the site with edits asks first [FP-0959].
 */
export const SettingsSaveBar: React.FC<{
  changes: string[];
  /** What stops the save. */
  problems?: string[];
  /** Worth a second look, but doesn't stop it. */
  warnings?: string[];
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}> = ({ changes, problems = [], warnings = [], saving, onSave, onDiscard }) => {
  const dirty = changes.length + problems.length > 0;
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (!dirty) return null;
  return (
    <section
      aria-label={c.label}
      data-testid="hub-settings-bar"
      className="sticky top-0 z-10 flex flex-wrap items-center gap-x-6 gap-y-3 border border-solid border-primary-500 bg-primary-50 px-4 py-3"
    >
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        {changes.length > 0 && (
          <>
            <strong className="text-sm font-semibold">{c.count(changes.length)}</strong>
            <ul className="m-0 flex max-h-32 list-none flex-col gap-1 overflow-y-auto p-0 text-sm">
              {changes.map(text => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </>
        )}
        {warnings.map(text => (
          <p key={text} className="m-0 text-sm font-medium text-warning-600">
            {text}
          </p>
        ))}
        {problems.map(text => (
          <p key={text} role="alert" className="m-0 text-sm font-semibold text-destructive-600">
            {text}
          </p>
        ))}
      </div>
      <div className="flex shrink-0 gap-2">
        <Button kind="primary" size="md" disabled={problems.length > 0 || saving} onClick={onSave}>
          {saving ? c.saving : c.save}
        </Button>
        <Button kind="tertiary" size="md" disabled={saving} onClick={onDiscard}>
          {c.discard}
        </Button>
      </div>
    </section>
  );
};

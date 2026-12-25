import React, { useEffect } from "react";

import { settingsBarCopy as c } from "../copy";
import { Button } from "../HubButton";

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

/** A page's name and one line on what it sets. */
export const SettingsHead: React.FC<{ title: string; intro: string }> = ({ title, intro }) => (
  <div className="flex flex-col gap-1">
    <h2 className="m-0 font-serif text-xl font-normal">{title}</h2>
    <p className="m-0 max-w-[720px] text-sm text-typography-700">{intro}</p>
  </div>
);

/**
 * The bar a page with edits on it shows: one Save for everything on the page, or why it can't be
 * saved. Leaving the site with edits asks first.
 */
export const SettingsSaveBar: React.FC<{
  dirty: boolean;
  /** Why this can't be saved as it stands. */
  problem?: string | null;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}> = ({ dirty, problem, saving, onSave, onDiscard }) => {
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (!dirty) return null;
  return (
    <section
      aria-label={c.unsaved}
      data-testid="hub-settings-bar"
      className="sticky top-0 z-10 flex flex-wrap items-center gap-x-4 gap-y-3 border border-solid border-primary-500 bg-primary-50 p-4"
    >
      <span
        role={problem ? "alert" : undefined}
        className={`min-w-0 flex-[1_1_240px] text-sm font-semibold ${problem ? "text-destructive-600" : ""}`}
      >
        {problem || c.unsaved}
      </span>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" size="md" disabled={!!problem || saving} onClick={onSave}>
          {saving ? c.saving : c.save}
        </Button>
        <Button kind="tertiary" size="md" disabled={saving} onClick={onDiscard}>
          {c.discard}
        </Button>
      </div>
    </section>
  );
};

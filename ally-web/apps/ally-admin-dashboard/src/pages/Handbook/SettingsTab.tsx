import React, { useEffect, useMemo, useState } from "react";

import { toast } from "sonner";

import { NumberInput } from "@ally-ui-mono/ui-shared";
import {
  useGetHandbookSettingsQuery,
  useUpdateHandbookSettingsMutation,
  type HandbookSettings,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Dropdown as CarbonDropdown } from "@components/design-system-v2/adapters/Controls";
import { TextArea, TextInput } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import { en } from "@constants";

import { ConfirmDialog } from "./ConfirmDialog";
import { capProblem } from "./handbookRun";
import { HelpTip } from "./HelpTip";
import { LoadFailed } from "./LoadFailed";
import { SpendingLimitField } from "./update/SpendingLimitField";

import type { HandbookTabContext } from "./handbookTabs";

/** The server's bounds (ally-be `UpdateHandbookSettingsDto`). */
const SETTINGS_LIMITS = {
  taglineMax: 200,
  aboutMax: 4000,
  newWindowDays: [1, 365] as const,
  nudgeAfterDocuments: [1, 100] as const,
};

const VOICES = ["beginner_friendly", "balanced", "intermediate"] as const;

type Draft = Omit<HandbookSettings, "newWindowDays" | "nudgeAfterDocuments" | "defaultCapUsd"> & {
  newWindowDays: number | null;
  nudgeAfterDocuments: number | null;
  defaultCapUsd: number | null;
};

const wholeProblem = (value: number | null, [min, max]: readonly [number, number]) =>
  value === null || !Number.isInteger(value) || value < min || value > max
    ? en.handbook.settings.invalidNumber(min, max)
    : null;

/**
 * Settings (PLAN §10.7): the voice the handbook is written in, with a sample paragraph for each;
 * the words on its front page; the "New" window; when to suggest an update; and the default
 * spending limit. Changing the voice rewrites every chapter on the next update, so saving a new
 * voice asks first and says that nothing changes, or is spent, until then.
 */
export const SettingsTab: React.FC<HandbookTabContext> = ({ slug, overview }) => {
  const copy = en.handbook.settings;
  const query = useGetHandbookSettingsQuery(slug);
  const [save, saveState] = useUpdateHandbookSettingsMutation();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [failed, setFailed] = useState(false);
  const [askVoice, setAskVoice] = useState(false);

  useEffect(() => {
    if (query.data) setDraft({ ...query.data });
  }, [query.data]);

  const problems = useMemo(
    () =>
      draft
        ? {
            newWindowDays: wholeProblem(draft.newWindowDays, SETTINGS_LIMITS.newWindowDays),
            nudgeAfterDocuments: wholeProblem(
              draft.nudgeAfterDocuments,
              SETTINGS_LIMITS.nudgeAfterDocuments,
            ),
            defaultCapUsd: capProblem(draft.defaultCapUsd),
          }
        : null,
    [draft],
  );

  if (query.isLoading || (!draft && !query.isError)) {
    return <SkeletonText paragraph lineCount={6} data-testid="handbook-settings-loading" />;
  }
  if (query.isError || !query.data || !draft || !problems) {
    return <LoadFailed onRetry={() => void query.refetch()} />;
  }

  const saved = query.data;
  const patch: Partial<HandbookSettings> = {};
  if (draft.voice !== saved.voice) patch.voice = draft.voice;
  if (draft.tagline !== saved.tagline) patch.tagline = draft.tagline;
  if (draft.aboutText !== saved.aboutText) patch.aboutText = draft.aboutText;
  if (draft.newWindowDays !== saved.newWindowDays && draft.newWindowDays !== null)
    patch.newWindowDays = draft.newWindowDays;
  if (draft.nudgeAfterDocuments !== saved.nudgeAfterDocuments && draft.nudgeAfterDocuments !== null)
    patch.nudgeAfterDocuments = draft.nudgeAfterDocuments;
  if (draft.defaultCapUsd !== saved.defaultCapUsd && draft.defaultCapUsd !== null)
    patch.defaultCapUsd = draft.defaultCapUsd;
  const dirty = Object.keys(patch).length > 0;
  const blocked = Object.values(problems).some(Boolean);

  const submit = () => {
    setFailed(false);
    save({ slug, patch })
      .unwrap()
      .then(() => {
        setAskVoice(false);
        toast.success(copy.saved);
      })
      .catch(() => setFailed(true));
  };

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setDraft(prev => (prev ? { ...prev, [key]: value } : prev));

  const number = (value: number | string | undefined) => {
    if (value === "" || value === undefined) return null;
    const n = Number(value);
    return Number.isNaN(n) ? null : n;
  };

  return (
    <>
      <form
        className="flex max-w-[44rem] flex-col gap-6"
        data-testid="handbook-settings"
        // Our own checks say what's wrong in words; the browser's would block a valid limit such as
        // $10 because the field steps in dollars from a $0.50 minimum.
        noValidate
        onSubmit={event => {
          event.preventDefault();
          if (!dirty || blocked) return;
          if (patch.voice) setAskVoice(true);
          else submit();
        }}
      >
        <h2 className="text-lg text-typography-900">{copy.heading}</h2>

        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-1 text-xs text-typography-600">
            {copy.voiceLabel}
            <HelpTip text={copy.voiceTip} name={copy.voiceLabel} />
          </span>
          <CarbonDropdown
            id="handbook-voice"
            titleText={copy.voiceLabel}
            hideLabel
            label={copy.voiceLabel}
            items={[...VOICES]}
            itemToString={(item: string | null) => (item ? (copy.voices[item] ?? item) : "")}
            selectedItem={draft.voice}
            onChange={({ selectedItem }: { selectedItem: string | null }) =>
              selectedItem && set("voice", selectedItem)
            }
          />
          <figure
            className="flex flex-col gap-1 border-l-4 border-neutral-300 bg-neutral-50 px-4 py-3"
            data-testid="handbook-voice-sample"
          >
            <figcaption className="text-xs text-typography-600">{copy.sampleHeading}</figcaption>
            <p className="text-sm text-typography-900">{copy.samples[draft.voice] ?? ""}</p>
          </figure>
        </div>

        <TextInput
          id="handbook-tagline"
          labelText={copy.taglineLabel}
          helperText={copy.taglineHelp}
          value={draft.tagline}
          maxLength={SETTINGS_LIMITS.taglineMax}
          onChange={event => set("tagline", event.target.value)}
        />

        <TextArea
          id="handbook-about"
          labelText={copy.aboutLabel}
          helperText={copy.aboutHelp}
          value={draft.aboutText}
          rows={6}
          maxCount={SETTINGS_LIMITS.aboutMax}
          enableCounter
          onChange={event => set("aboutText", event.target.value)}
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <NumberField
            id="handbook-new-window"
            label={copy.newWindowLabel}
            tip={copy.newWindowTip}
            value={draft.newWindowDays}
            problem={problems.newWindowDays}
            range={SETTINGS_LIMITS.newWindowDays}
            onChange={value => set("newWindowDays", number(value))}
          />
          <NumberField
            id="handbook-nudge"
            label={copy.nudgeLabel}
            tip={copy.nudgeTip}
            value={draft.nudgeAfterDocuments}
            problem={problems.nudgeAfterDocuments}
            range={SETTINGS_LIMITS.nudgeAfterDocuments}
            onChange={value => set("nudgeAfterDocuments", number(value))}
          />
        </div>

        <div className="flex flex-col gap-1">
          <SpendingLimitField
            id="handbook-default-cap"
            label={copy.capLabel}
            value={draft.defaultCapUsd}
            onChange={value => set("defaultCapUsd", value)}
            problem={problems.defaultCapUsd}
            helper={copy.capTip}
          />
        </div>

        {failed && !askVoice && (
          <p role="alert" className="text-sm text-typography-900">
            {copy.failed}
          </p>
        )}

        <div>
          <Button
            kind="primary"
            type="submit"
            disabled={!dirty || blocked || saveState.isLoading}
            data-testid="handbook-settings-save"
          >
            {saveState.isLoading ? copy.saving : copy.save}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={askVoice}
        title={copy.voiceDialogTitle}
        confirmLabel={copy.voiceConfirm}
        cancelLabel={copy.cancel}
        isWorking={saveState.isLoading}
        failure={failed && askVoice ? copy.failed : null}
        onClose={() => setAskVoice(false)}
        onConfirm={submit}
        testId="handbook-voice-dialog"
      >
        <p>{copy.voiceDialogBody(overview.data?.chapters ?? 0)}</p>
      </ConfirmDialog>
    </>
  );
};

const NumberField: React.FC<{
  id: string;
  label: string;
  tip: string;
  value: number | null;
  problem: string | null;
  range: readonly [number, number];
  onChange: (value: number | string | undefined) => void;
}> = ({ id, label, tip, value, problem, range, onChange }) => (
  <div className="flex flex-col gap-1">
    <span className="flex items-center gap-1 text-xs text-typography-600">
      {label}
      <HelpTip text={tip} name={label} />
    </span>
    <NumberInput
      id={id}
      label={label}
      hideLabel
      min={range[0]}
      max={range[1]}
      step={1}
      allowEmpty
      value={value ?? ""}
      invalid={Boolean(problem)}
      invalidText={problem ?? undefined}
      onChange={(_event: unknown, state: { value: number | string }) => onChange(state?.value)}
    />
  </div>
);

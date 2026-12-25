import React, { useState } from "react";

import { toast } from "sonner";

import {
  Combobox,
  Field as DsField,
  NumberField,
  Select,
  type SelectOption,
} from "@ally-ui-mono/design-system";
import {
  useGetLlmModelsQuery,
  useGetStrategyAgentBudgetQuery,
  useGetStrategyAgentRunsQuery,
  useGetStrategyAgentSettingsQuery,
  useUpdateStrategyAgentSettingsMutation,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";
import type {
  StrategyAgentState,
  StrategyBudgetView,
  StrategyModelChoice,
  StrategySettings,
  StrategySettingsPatch,
} from "@types";
import { getErrorMessage } from "@utils";

import { InfoTip } from "../../../../components/ally-guide/InfoTip";
import { absoluteTime, relativeTime } from "../../../PmAgent/format";
import { copy } from "../copy";
import { formatUsd, shortDate } from "../format";

const t = copy.settings;

export const SPENDING_LIMIT = { min: 1, max: 5000 } as const;

/** Target research's share of the monthly limit, in whole percent (api.md: 0–0.5). */
export const RESEARCH_SHARE = { min: 0, max: 50, default: 25 } as const;

/** The roles Settings offers when the server sends no list (api.md's five). */
const FALLBACK_ROLES: StrategySettings["roles"] = [
  { role: "interpreter", label: "Interpreter", defaultTier: "fast" },
  { role: "researcher", label: "Researcher", defaultTier: "fast" },
  { role: "writer", label: "Writer", defaultTier: "reasoning" },
  { role: "selector", label: "Question selector", defaultTier: "reasoning" },
  { role: "critic", label: "Critic", defaultTier: "reasoning" },
];

/** A model choice as one select value: `provider::model`, or the bare model with no provider. */
export const encodeModel = (choice: StrategyModelChoice | undefined): string =>
  !choice?.model ? "" : choice.provider ? `${choice.provider}::${choice.model}` : choice.model;

export const decodeModel = (value: string): StrategyModelChoice | null => {
  if (!value) return null;
  const at = value.indexOf("::");
  return at > 0
    ? { provider: value.slice(0, at), model: value.slice(at + 2) }
    : { model: value.replace(/^::/, "") };
};

export interface SettingsForm {
  limit: string;
  /** Whole percent of the limit for target research. */
  researchShare: string;
  models: Record<string, string>;
  answersPerDeepPass: string;
  nightlyHourIst: string;
  driftWeekday: string;
  digestWeekday: string;
  digestHourIst: string;
  recheckDays: string;
}

export const formOf = (settings: StrategySettings): SettingsForm => ({
  limit: String(settings.monthlyBudgetUsd),
  researchShare: String(
    Number.isFinite(settings.targetResearchShare)
      ? Math.round(settings.targetResearchShare * 100)
      : RESEARCH_SHARE.default,
  ),
  models: Object.fromEntries(
    Object.entries(settings.models ?? {}).map(([role, choice]) => [role, encodeModel(choice)]),
  ),
  answersPerDeepPass: String(settings.answersPerDeepPass),
  nightlyHourIst: String(settings.nightlyHourIst),
  driftWeekday: String(settings.driftWeekday),
  digestWeekday: String(settings.digestWeekday),
  digestHourIst: String(settings.digestHourIst),
  recheckDays: String(settings.recheckDays),
});

type IntField =
  | "answersPerDeepPass"
  | "nightlyHourIst"
  | "driftWeekday"
  | "digestWeekday"
  | "digestHourIst"
  | "recheckDays";

const INT_FIELDS: Array<[IntField, number, number]> = [
  ["answersPerDeepPass", 1, 50],
  ["nightlyHourIst", 0, 23],
  ["driftWeekday", 0, 6],
  ["digestWeekday", 0, 6],
  ["digestHourIst", 0, 23],
  ["recheckDays", 7, 730],
];

/**
 * The settings form as a PATCH, or the per-field errors. Pure. The models go as the whole map
 * (the server replaces it), so a role set back to Automatic is simply left out.
 */
export const validateStrategySettings = (
  form: SettingsForm,
): { patch?: StrategySettingsPatch; errors: Record<string, string> } => {
  const errors: Record<string, string> = {};
  const limit = Number(form.limit);
  if (
    form.limit.trim() === "" ||
    !Number.isFinite(limit) ||
    limit < SPENDING_LIMIT.min ||
    limit > SPENDING_LIMIT.max
  ) {
    errors.limit = t.invalidLimit;
  }
  const share = Number(form.researchShare);
  if (
    form.researchShare.trim() === "" ||
    !Number.isInteger(share) ||
    share < RESEARCH_SHARE.min ||
    share > RESEARCH_SHARE.max
  ) {
    errors.researchShare = t.invalidShare;
  }
  const ints: Partial<Record<IntField, number>> = {};
  for (const [key, min, max] of INT_FIELDS) {
    const raw = form[key];
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isInteger(n) || n < min || n > max) {
      errors[key] = t.wholeNumber(min, max);
    } else {
      ints[key] = n;
    }
  }
  if (Object.keys(errors).length) return { errors };
  const models: StrategySettingsPatch["models"] = {};
  for (const [role, value] of Object.entries(form.models)) {
    const choice = decodeModel(value);
    if (choice) (models as Record<string, StrategyModelChoice>)[role] = choice;
  }
  return {
    errors,
    patch: {
      monthlyBudgetUsd: Math.round(limit * 100) / 100,
      targetResearchShare: share / 100,
      models,
      ...ints,
    },
  };
};

const SpendMeter: React.FC<{ budget: StrategyBudgetView }> = ({ budget }) => {
  const limit = budget.monthlyLimitUsd;
  const share = (x: number) => (limit > 0 ? Math.min(100, Math.max(0, (x / limit) * 100)) : 0);
  const spentPct = share(budget.spentUsd);
  const reservedPct = Math.min(100 - spentPct, share(budget.reservedUsd));
  const label = t.meterLabel(
    formatUsd(budget.spentUsd),
    formatUsd(budget.reservedUsd),
    formatUsd(limit),
  );
  const level = budget.level ?? "normal";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Tag
          type={level === "exhausted" ? "red" : level === "degraded" ? "warm-gray" : "green"}
          size="sm"
        >
          {copy.status.budgetTag[level] ?? level}
        </Tag>
        <span className="text-sm text-typography-800">{label}</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={budget.spentUsd + budget.reservedUsd}
        className="flex h-3 w-full max-w-xl overflow-hidden rounded bg-neutral-100"
      >
        <div
          className={`h-full ${level === "exhausted" ? "bg-red-600" : "bg-primary-600"}`}
          style={{ width: `${spentPct}%` }}
        />
        {reservedPct > 0 && (
          <div
            className="h-full border-l-2 border-white bg-primary-300"
            style={{ width: `${reservedPct}%` }}
          />
        )}
      </div>
      {level !== "normal" && (
        <p className="m-0 text-sm text-typography-800">{copy.status.budget[level]}</p>
      )}
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-sm text-typography-700">
        <li>{t.forecast(formatUsd(budget.forecastUsd))}</li>
        <li>
          {budget.costPerAnswerUsd === null || budget.costPerAnswerUsd === undefined
            ? t.noCostPerAnswer
            : t.costPerAnswer(formatUsd(budget.costPerAnswerUsd))}
        </li>
        {budget.monthStart && budget.monthEnd && (
          <li>{t.month(shortDate(budget.monthStart), shortDate(budget.monthEnd))}</li>
        )}
        {budget.approximate && <li className="text-xs text-typography-600">{t.approximate}</li>}
      </ul>
    </div>
  );
};

const RecentRuns: React.FC = () => {
  const { data: runs, isLoading, isError } = useGetStrategyAgentRunsQuery({ limit: 20 });
  return (
    <section aria-labelledby="strategy-runs" className="flex flex-col gap-2">
      <h3 id="strategy-runs" className="m-0 text-base font-semibold text-typography-900">
        {t.runs}
      </h3>
      {isLoading ? (
        <SkeletonText paragraph lineCount={3} />
      ) : isError || !runs ? (
        <p className="m-0 text-sm text-typography-700">{t.runsFailed}</p>
      ) : runs.length === 0 ? (
        <p className="m-0 text-sm text-typography-600">{t.noRuns}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {runs.map(run => {
            const when = run.startedAt ?? run.createdAt;
            const kind = copy.status.runKind[run.kind] ?? run.kind;
            return (
              <li
                key={run.id}
                className="flex flex-col gap-1 rounded border border-neutral-200 p-3 text-sm"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium text-typography-900">
                    {t.runLine(
                      kind.charAt(0).toUpperCase() + kind.slice(1),
                      t.runTrigger[run.trigger] ?? run.trigger,
                    )}
                  </span>
                  <span className="text-xs text-typography-600" title={absoluteTime(when)}>
                    {relativeTime(when)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-typography-700">
                  <Tag type={run.status === "failed" ? "red" : "gray"} size="sm">
                    {t.runStatus[run.status] ?? run.status}
                  </Tag>
                  {typeof run.spentUsd === "number" && (
                    <span>{t.runSpent(formatUsd(run.spentUsd))}</span>
                  )}
                </div>
                {run.error && <p className="m-0 text-xs text-support-error">{run.error}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

/** The library asks for a searchable Combobox from 8 options up, a plain Select below. */
const OptionPicker: React.FC<{
  id: string;
  value: string;
  options: SelectOption[];
  onValueChange: (value: string) => void;
}> = ({ id, value, options, onValueChange }) =>
  options.length >= 8 ? (
    <Combobox id={id} value={value} options={options} onValueChange={onValueChange} />
  ) : (
    <Select id={id} value={value} options={options} onValueChange={onValueChange} />
  );

const Field: React.FC<{ tip?: string; tipLabel?: string; children: React.ReactNode }> = ({
  tip,
  tipLabel,
  children,
}) => (
  <div className="flex items-end gap-1">
    <div className="min-w-0">{children}</div>
    {tip && (
      <span className="pb-2">
        <InfoTip label={tip} ariaLabel={tipLabel} />
      </span>
    )}
  </div>
);

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** "$50.00 of the $200.00 monthly limit", from the form as typed; empty while either is invalid. */
const researchShareHelper = (form: SettingsForm): string | undefined => {
  const limit = Number(form.limit);
  const share = Number(form.researchShare);
  if (!Number.isFinite(limit) || !Number.isFinite(share) || form.researchShare.trim() === "") {
    return undefined;
  }
  return t.researchShareHelper(formatUsd((limit * share) / 100), formatUsd(limit));
};

/**
 * The owner's settings (spec §9, §12): the spending limit with its meter and forecast, the model per
 * role from the model catalog (empty = Automatic), the schedule, the pause switch and recent runs.
 */
export const SettingsView: React.FC<{ state: StrategyAgentState | undefined }> = ({ state }) => {
  const { data: settings, isLoading, isError, refetch } = useGetStrategyAgentSettingsQuery();
  const { data: budgetAlone } = useGetStrategyAgentBudgetQuery(undefined, {
    skip: Boolean(state?.budget),
  });
  const budget = state?.budget ?? budgetAlone;
  const { data: catalog = [] } = useGetLlmModelsQuery();
  const [update, { isLoading: saving }] = useUpdateStrategyAgentSettingsMutation();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Pick up server changes (another tab, a socket push) after each save or refetch.
  const [seenSettings, setSeenSettings] = useState(settings);
  if (settings !== seenSettings) {
    setSeenSettings(settings);
    if (settings) setForm(formOf(settings));
  }

  // Until the form has caught up, the form is the server's values.
  const current = form ?? (settings ? formOf(settings) : null);

  if (isLoading || (!settings && !isError)) return <SkeletonText paragraph lineCount={8} />;
  if (isError || !settings || !current) {
    return (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="m-0 text-sm text-typography-900">{t.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {copy.document.retry}
        </Button>
      </div>
    );
  }

  const set = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm(f => ({ ...(f ?? current), [key]: value }));
    if (errors[key]) setErrors(e => ({ ...e, [key]: "" }));
  };
  const roles = settings.roles?.length ? settings.roles : FALLBACK_ROLES;

  const save = async (patch: StrategySettingsPatch, message: string) => {
    try {
      await update(patch).unwrap();
      toast.success(message);
    } catch (error) {
      toast.error(getErrorMessage(error, t.saveFailed));
    }
  };

  const submit = () => {
    const result = validateStrategySettings(current);
    setErrors(result.errors);
    if (result.patch) void save(result.patch, t.saved);
  };

  const numberField = (
    key: "limit" | "researchShare" | "answersPerDeepPass" | "recheckDays",
    label: string,
    min: number,
    max: number,
    step = 1,
    helper?: string,
  ) => (
    <DsField id={`strategy-${key}`} label={label} hint={helper} error={errors[key] || undefined}>
      <NumberField
        min={min}
        max={max}
        step={step}
        value={
          current[key] === "" || Number.isNaN(Number(current[key])) ? null : Number(current[key])
        }
        decrementLabel={`Decrease ${label}`}
        incrementLabel={`Increase ${label}`}
        onValueChange={value => set(key, value === null ? "" : String(value))}
      />
    </DsField>
  );

  const selectField = (
    key: "nightlyHourIst" | "driftWeekday" | "digestWeekday" | "digestHourIst",
    label: string,
    options: Array<{ value: number; text: string }>,
  ) => (
    <DsField label={label} error={errors[key] || undefined}>
      <OptionPicker
        id={`strategy-${key}`}
        value={String(current[key])}
        onValueChange={value => set(key, value)}
        options={options.map(o => ({ value: String(o.value), label: o.text }))}
      />
    </DsField>
  );
  const hourOptions = HOURS.map(h => ({ value: h, text: t.hour(h) }));
  const dayOptions = t.weekdays.map((name, i) => ({ value: i, text: name }));

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <section aria-labelledby="strategy-spending" className="flex flex-col gap-3">
        <h3 id="strategy-spending" className="m-0 text-base font-semibold text-typography-900">
          {t.spending}
        </h3>
        {budget && <SpendMeter budget={budget} />}
        <Field tip={t.spendingLimitTip} tipLabel={`About the ${t.spendingLimit.toLowerCase()}`}>
          {numberField(
            "limit",
            t.spendingLimit,
            SPENDING_LIMIT.min,
            SPENDING_LIMIT.max,
            10,
            t.spendingLimitHelper,
          )}
        </Field>
        <Field tip={t.researchShareTip} tipLabel="About the share for researching organisations">
          {numberField(
            "researchShare",
            t.researchShare,
            RESEARCH_SHARE.min,
            RESEARCH_SHARE.max,
            5,
            researchShareHelper(current),
          )}
        </Field>
      </section>

      <section aria-labelledby="strategy-models" className="flex flex-col gap-3">
        <div className="flex items-center gap-1">
          <h3 id="strategy-models" className="m-0 text-base font-semibold text-typography-900">
            {t.models}
          </h3>
          <InfoTip label={t.modelsTip} ariaLabel={`About ${t.models.toLowerCase()}`} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {roles.map(role => {
            const value = current.models[role.role] ?? "";
            const known = catalog.some(m => `${m.provider}::${m.model}` === value);
            return (
              <DsField key={role.role} label={role.label}>
                <OptionPicker
                  id={`strategy-model-${role.role}`}
                  value={value}
                  onValueChange={next => set("models", { ...current.models, [role.role]: next })}
                  options={[
                    { value: "", label: t.automatic(role.defaultTier) },
                    // A choice the catalog no longer offers keeps its own row, so opening Settings
                    // cannot silently reset it.
                    ...(value && !known
                      ? [{ value, label: decodeModel(value)?.model ?? value }]
                      : []),
                    ...catalog.map(m => ({
                      value: `${m.provider}::${m.model}`,
                      label: `${m.label || m.model} (${m.provider})`,
                    })),
                  ]}
                />
              </DsField>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="strategy-schedule" className="flex flex-col gap-3">
        <h3 id="strategy-schedule" className="m-0 text-base font-semibold text-typography-900">
          {t.schedule}
        </h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field tip={t.answersPerDeepPassTip} tipLabel="About the full review">
            {numberField("answersPerDeepPass", t.answersPerDeepPass, 1, 50)}
          </Field>
          {selectField("nightlyHourIst", t.nightlyHour, hourOptions)}
          <Field tip={t.driftWeekdayTip} tipLabel="About the drift check">
            {selectField("driftWeekday", t.driftWeekday, dayOptions)}
          </Field>
          <Field tip={t.recheckDaysTip} tipLabel="About asking again">
            {numberField("recheckDays", t.recheckDays, 7, 730)}
          </Field>
          <Field tip={t.digestTip} tipLabel="About the weekly email">
            {selectField("digestWeekday", t.digestWeekday, dayOptions)}
          </Field>
          {selectField("digestHourIst", t.digestHour, hourOptions)}
        </div>
      </section>

      <div>
        <Button size="md" disabled={saving} onClick={submit}>
          {t.save}
        </Button>
      </div>

      <div className="flex items-center gap-2 border-t border-border-light pt-4">
        <CarbonToggle
          id="strategy-running"
          labelText={t.running}
          labelA={t.off}
          labelB={t.on}
          toggled={!settings.paused}
          disabled={saving}
          onToggle={(on: boolean) => void save({ paused: !on }, on ? t.resumedNow : t.pausedNow)}
        />
        <InfoTip label={t.runningTip} ariaLabel="About pausing the agent" />
      </div>

      <RecentRuns />
    </div>
  );
};

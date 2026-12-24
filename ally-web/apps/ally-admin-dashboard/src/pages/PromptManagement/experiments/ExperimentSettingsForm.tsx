import React, { useEffect, useMemo, useState } from "react";

import { Combobox, Input, Select } from "@ally-ui-mono/design-system";
import { useGetLlmModelsQuery } from "@api";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";
import { ConfigureSkillExperimentRequest, SkillExperimentSettings } from "@types";

import { FieldHelp } from "./FieldHelp";

const DEFAULT_MODEL = "__default__";

type NumericKey = keyof SkillExperimentSettings;

/** Mirrors ally-be SKILL_EXPERIMENT_LIMITS; the server enforces the same bounds. */
const FIELDS: Array<{
  key: NumericKey;
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
}> = (() => {
  const c = en.skillExperiments.settings;
  return [
    {
      key: "targetScore",
      label: c.targetScore,
      help: c.targetScoreHelp,
      min: 50,
      max: 100,
      step: 1,
    },
    {
      key: "minSamplesPerVariant",
      label: c.minSamples,
      help: c.minSamplesHelp,
      min: 10,
      max: 500,
      step: 1,
    },
    {
      key: "challengerTrafficPercent",
      label: c.traffic,
      help: c.trafficHelp,
      min: 5,
      max: 50,
      step: 1,
    },
    { key: "maxVariants", label: c.maxVariants, help: c.maxVariantsHelp, min: 1, max: 30, step: 1 },
    {
      key: "maxConsecutiveLosses",
      label: c.maxLosses,
      help: c.maxLossesHelp,
      min: 1,
      max: 10,
      step: 1,
    },
    {
      key: "minImprovement",
      label: c.minImprovement,
      help: c.minImprovementHelp,
      min: 0,
      max: 20,
      step: 0.5,
    },
  ];
})();

interface Values extends Record<NumericKey, string> {
  judgeModel: string;
  designerModel: string;
}

interface ExperimentSettingsFormProps {
  settings: SkillExperimentSettings;
  judgeModel: string | null;
  designerModel: string | null;
  /** True while a run is live: the judge model is locked. */
  live: boolean;
  canEdit: boolean;
  saving: boolean;
  onSave: (patch: ConfigureSkillExperimentRequest) => void;
  onDirtyChange: (dirty: boolean) => void;
}

const toValues = (
  settings: SkillExperimentSettings,
  judgeModel: string | null,
  designerModel: string | null,
): Values => ({
  ...(Object.fromEntries(FIELDS.map(f => [f.key, String(settings[f.key])])) as Record<
    NumericKey,
    string
  >),
  judgeModel: judgeModel ?? "",
  designerModel: designerModel ?? "",
});

export const ExperimentSettingsForm: React.FC<ExperimentSettingsFormProps> = ({
  settings,
  judgeModel,
  designerModel,
  live,
  canEdit,
  saving,
  onSave,
  onDirtyChange,
}) => {
  const copy = en.skillExperiments.settings;
  const initial = useMemo(
    () => toValues(settings, judgeModel, designerModel),
    [settings, judgeModel, designerModel],
  );
  const [values, setValues] = useState<Values>(initial);
  useEffect(() => setValues(initial), [initial]);

  const { data: models = [] } = useGetLlmModelsQuery();

  const errors = FIELDS.flatMap(f => {
    const n = Number(values[f.key]);
    return values[f.key] === "" || !Number.isFinite(n) || n < f.min || n > f.max
      ? [copy.invalid(f.label, f.min, f.max)]
      : [];
  });
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const save = () => {
    const patch: ConfigureSkillExperimentRequest = {};
    for (const f of FIELDS) {
      if (values[f.key] !== initial[f.key]) patch[f.key] = Number(values[f.key]);
    }
    if (values.judgeModel !== initial.judgeModel) patch.judgeModel = values.judgeModel;
    if (values.designerModel !== initial.designerModel) patch.designerModel = values.designerModel;
    onSave(patch);
  };

  // Radix items can't carry an empty value, so "use the default" travels as a sentinel.
  const setModel = (field: "judgeModel" | "designerModel", v: string) =>
    setValues(prev => ({ ...prev, [field]: v === DEFAULT_MODEL ? "" : v }));
  const modelOptions = (field: "judgeModel" | "designerModel") => [
    { value: DEFAULT_MODEL, label: copy.defaultModel },
    // Keep a saved model selectable even if the catalog no longer lists it.
    ...(values[field] && !models.some(m => m.model === values[field])
      ? [{ value: values[field], label: values[field] }]
      : []),
    ...models.map(m => ({ value: m.model, label: m.label })),
  ];

  const modelSelect = (
    field: "judgeModel" | "designerModel",
    label: string,
    help: string,
    disabled: boolean,
  ) => (
    <div className="flex flex-col gap-1">
      <span className="flex items-center gap-1 ds-type-caption text-ds-muted">
        <label htmlFor={`settings-${field}`}>{label}</label>
        <FieldHelp text={help} />
      </span>
      {modelOptions(field).length >= 8 && !disabled ? (
        <Combobox
          id={`settings-${field}`}
          options={modelOptions(field)}
          value={values[field] || DEFAULT_MODEL}
          onValueChange={v => setModel(field, v)}
        />
      ) : (
        <Select
          id={`settings-${field}`}
          options={modelOptions(field)}
          value={values[field] || DEFAULT_MODEL}
          disabled={disabled}
          onValueChange={v => setModel(field, v)}
        />
      )}
    </div>
  );

  return (
    <section className="flex flex-col gap-3" aria-labelledby="settings-heading">
      <h3 id="settings-heading" className="text-base font-medium text-typography-900">
        {copy.heading}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        {FIELDS.map(f => (
          <div key={f.key} className="flex flex-col gap-1">
            <span className="flex items-center gap-1 ds-type-caption text-ds-muted">
              <label htmlFor={`settings-${f.key}`}>{f.label}</label>
              <FieldHelp text={f.help} />
            </span>
            <Input
              id={`settings-${f.key}`}
              type="number"
              min={f.min}
              max={f.max}
              step={f.step}
              value={values[f.key]}
              disabled={!canEdit}
              onChange={e => setValues(prev => ({ ...prev, [f.key]: e.target.value }))}
            />
          </div>
        ))}
        {modelSelect("judgeModel", copy.judgeModel, copy.judgeModelHelp, !canEdit || live)}
        {modelSelect("designerModel", copy.designerModel, copy.designerModelHelp, !canEdit)}
      </div>
      {canEdit && (
        <div className="flex justify-end">
          <Button
            variant={ButtonVariant.SECONDARY}
            disabled={!dirty || errors.length > 0 || saving}
            title={errors[0]}
            onClick={save}
          >
            {copy.save}
          </Button>
        </div>
      )}
      {dirty && errors.length > 0 && (
        <ul className="text-xs text-destructive-700" role="alert">
          {errors.map(error => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
    </section>
  );
};

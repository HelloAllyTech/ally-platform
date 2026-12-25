import React from "react";

import { Link } from "react-router-dom";

import { Combobox, Field, Select } from "@ally-ui-mono/design-system";
import type { HubModelRole, HubModelsView } from "@api/productHub";
import { ROUTES } from "@constants";

import { hubModelsCopy as c } from "../copy";

export const MODEL_ROLES: HubModelRole[] = ["drafter", "critic", "backup"];

/** What each job's select holds: a model id, or "" for the default. */
export type ModelsDraft = Record<HubModelRole, string>;

/** 12-17: an OpenRouter catalog id names its maker first (`google/gemini-2.5-flash`). */
const VENDOR = /^(openai|anthropic|google|meta-llama|mistralai|x-ai|qwen|deepseek|openrouter)\//i;
const viaOpenRouter = (model: string) => VENDOR.test(model.trim());
/** The model itself, however it is reached: `google/gemini-2.5-flash` is `gemini-2.5-flash`. */
const bareId = (model: string) => {
  const id = model.trim().toLowerCase();
  return /^anthropic\//.test(id)
    ? id.replace(/^anthropic\//, "").replace(/-(\d+)\.(\d+)$/, "-$1-$2")
    : id.replace(VENDOR, "");
};

export const savedModels = (view: HubModelsView | undefined): ModelsDraft => ({
  drafter: view?.picked.includes("drafter") ? view.drafter : "",
  critic: view?.picked.includes("critic") ? view.critic : "",
  backup: view?.picked.includes("backup") ? view.backup : "",
});

/** One model through OpenRouter and direct is still one grader. */
export const gradesItself = (view: HubModelsView, draft: ModelsDraft) =>
  bareId(draft.critic || view.defaults.critic) === bareId(draft.drafter || view.defaults.drafter);

/**
 * Settings › Agent › Models (12-17): one model per Hub
 * job, from the Language Models list; "" keeps the job on today's model. A prompt's own model in
 * the Skills Store still wins for its one step.
 */
export const ModelFields: React.FC<{
  view: HubModelsView;
  draft: ModelsDraft;
  onChange: (role: HubModelRole, model: string) => void;
}> = ({ view, draft, onChange }) => {
  const choiceLabel = (ch: { label: string; provider: string }) =>
    ch.provider === "openrouter" && !/openrouter/i.test(ch.label)
      ? c.viaOpenRouter(ch.label)
      : ch.label;
  const labelOf = (model: string) => {
    const ch = view.choices.find(x => x.model === model);
    return ch ? choiceLabel(ch) : model;
  };
  const options = (role: HubModelRole) => [
    { value: "", label: c.defaultOption(labelOf(view.defaults[role])) },
    ...view.choices.map(ch => ({ value: ch.model, label: choiceLabel(ch) })),
    // A saved pick that left the list still shows, so the select never lies.
    ...(draft[role] && !view.choices.some(ch => ch.model === draft[role])
      ? [{ value: draft[role], label: draft[role] }]
      : []),
  ];
  const effective = (role: HubModelRole) => draft[role] || view.defaults[role];
  // The backup is there for when the main call fails: through OpenRouter too, one outage stops both.
  const backupSameRoute = viaOpenRouter(effective("drafter")) && viaOpenRouter(effective("backup"));
  return (
    <>
      {view.choices.length === 0 && (
        <p className="m-0 bg-background-secondary px-4 py-3 text-sm" data-testid="hub-models-none">
          {c.noChoices}
        </p>
      )}
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {MODEL_ROLES.map(role => (
          <div key={role} className="flex min-w-0 flex-col gap-1">
            <Field id={`hub-models-${role}`} label={c.roles[role].label}>
              {options(role).length >= 8 ? (
                <Combobox
                  options={options(role)}
                  value={draft[role]}
                  onValueChange={value => onChange(role, value)}
                />
              ) : (
                <Select
                  options={options(role)}
                  value={draft[role]}
                  onValueChange={value => onChange(role, value)}
                />
              )}
            </Field>
            <span className="text-sm text-typography-700">{c.roles[role].hint}</span>
          </div>
        ))}
      </div>
      {backupSameRoute && (
        <p className="m-0 text-sm text-typography-700" data-testid="hub-models-backup-route">
          {c.backupSameRoute}
        </p>
      )}
      {gradesItself(view, draft) && (
        <p role="alert" className="m-0 text-sm text-destructive-600" data-testid="hub-models-same">
          {c.sameModel}
        </p>
      )}
      <p className="m-0 text-sm text-typography-700">
        {c.promptWins}{" "}
        <Link to={ROUTES.MANAGE_LLM_MODEL_CATALOG} className="text-primary-600 underline">
          {c.addModels}
        </Link>
      </p>
    </>
  );
};

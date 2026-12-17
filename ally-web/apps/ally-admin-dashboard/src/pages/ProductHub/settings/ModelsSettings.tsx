import React, { useEffect, useState } from "react";

import { Link } from "react-router-dom";

import {
  hubErrorMessage,
  type HubModelRole,
  type HubSettings,
  useUpdateHubModelsMutation,
} from "@api/productHub";
import { ROUTES } from "@constants";

import { hubModelsCopy as c } from "../copy";
import { SaveNotice, type SaveNoticeState } from "./SaveNotice";

const ROLES: HubModelRole[] = ["drafter", "critic", "backup"];
const primary =
  "inline-flex min-h-10 cursor-pointer items-center border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
const input =
  "min-h-10 w-full max-w-[420px] border-0 border-b border-solid border-border-medium bg-background-secondary px-3 text-sm";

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

/** What each role's select holds: a model id, or "" for the default. */
type Draft = Record<HubModelRole, string>;

/**
 * 12-17: Settings › Models. One model per Hub role, from the Language Models list; "" keeps the
 * role on today's model. A prompt's own model in the Skills Store still wins for its one step.
 */
export const ModelsSettings: React.FC<{ settings: HubSettings }> = ({ settings }) => {
  const view = settings.models;
  const fromView = (): Draft => ({
    drafter: view?.picked.includes("drafter") ? view.drafter : "",
    critic: view?.picked.includes("critic") ? view.critic : "",
    backup: view?.picked.includes("backup") ? view.backup : "",
  });
  const [draft, setDraft] = useState<Draft>(fromView);
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [save, saving] = useUpdateHubModelsMutation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setDraft(fromView()), [view]);
  if (!view) return null; // An older ally-be: nothing to show.

  const choiceLabel = (ch: { label: string; provider: string }) =>
    ch.provider === "openrouter" && !/openrouter/i.test(ch.label)
      ? c.viaOpenRouter(ch.label)
      : ch.label;
  const labelOf = (model: string) => {
    const ch = view.choices.find(x => x.model === model);
    return ch ? choiceLabel(ch) : model;
  };
  const effective = (role: HubModelRole) => draft[role] || view.defaults[role];
  // One model through OpenRouter and direct is still one grader.
  const sameModel = bareId(effective("critic")) === bareId(effective("drafter"));
  // The backup is there for when the main call fails: through OpenRouter too, one outage stops both.
  const backupSameRoute = viaOpenRouter(effective("drafter")) && viaOpenRouter(effective("backup"));
  const saved = fromView();
  const changed = ROLES.some(r => draft[r] !== saved[r]);

  const go = async () => {
    const body: Partial<Record<HubModelRole, string | null>> = {};
    for (const r of ROLES) if (draft[r] !== saved[r]) body[r] = draft[r] || null;
    try {
      await save(body).unwrap();
      setNotice({ kind: "success", text: c.saved });
    } catch (e) {
      setNotice({ kind: "error", text: hubErrorMessage(e, c.failed) });
    }
  };

  return (
    <section className="flex max-w-[760px] flex-col gap-5" data-testid="hub-models-settings">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 font-serif text-xl font-normal">{c.title}</h2>
        <p className="m-0 text-sm text-typography-700">{c.intro}</p>
        <p className="m-0 text-sm text-typography-700">{c.promptWins}</p>
      </div>
      {notice && (
        <SaveNotice notice={notice} onClose={() => setNotice(null)} testId="hub-models-notice" />
      )}
      {view.choices.length === 0 && (
        <p className="m-0 bg-background-secondary px-4 py-3 text-sm" data-testid="hub-models-none">
          {c.noChoices}
        </p>
      )}
      {ROLES.map(role => {
        const defaultModel = view.defaults[role];
        return (
          <label key={role} className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-typography-900">{c.roles[role].label}</span>
            <span className="text-xs text-typography-700">{c.roles[role].hint}</span>
            <select
              value={draft[role]}
              onChange={e => setDraft(d => ({ ...d, [role]: e.target.value }))}
              className={input}
              data-testid={`hub-models-${role}`}
            >
              <option value="">{c.defaultOption(labelOf(defaultModel))}</option>
              {view.choices.map(ch => (
                <option key={ch.model} value={ch.model}>
                  {choiceLabel(ch)}
                </option>
              ))}
              {/* A saved pick that left the list still shows, so the select never lies. */}
              {draft[role] && !view.choices.some(ch => ch.model === draft[role]) && (
                <option value={draft[role]}>{draft[role]}</option>
              )}
            </select>
          </label>
        );
      })}
      {backupSameRoute && (
        <p className="m-0 text-sm text-typography-700" data-testid="hub-models-backup-route">
          {c.backupSameRoute}
        </p>
      )}
      {sameModel && (
        <p role="alert" className="m-0 text-sm text-destructive-600" data-testid="hub-models-same">
          {c.sameModel}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          className={primary}
          disabled={!changed || sameModel || saving.isLoading}
          onClick={() => void go()}
          data-testid="hub-models-save"
        >
          {saving.isLoading ? c.saving : c.save}
        </button>
        <Link to={ROUTES.MANAGE_LLM_MODEL_CATALOG} className="text-sm text-primary-600 underline">
          {c.addModels}
        </Link>
      </div>
    </section>
  );
};

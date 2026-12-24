import React, { useEffect, useMemo, useState } from "react";

import { toast } from "sonner";

import { Button, Checkbox, Select, Tag, type TagTone } from "@ally-ui-mono/design-system";
import {
  useGetLanguagesQuery,
  useGetLlmModelsQuery,
  useGetPromptTranslationsQuery,
  useRetranslatePromptMutation,
  useRetranslatePromptLanguageMutation,
  useSetTranslationRuntimeModelMutation,
} from "@api";
import { PROMPT_LLM_MODEL_OPTIONS, providerForModel } from "@constants";
import { PromptTranslation, PromptTranslationStatus } from "@types";

interface Props {
  promptId: string;
  /** Current (form) value of the opt-in flag. */
  translationEnabled: boolean;
  /** Flip the opt-in flag on the parent form (auto-saved like any edit). */
  onToggleEnabled: (value: boolean) => void;
  /**
   * The version whose translations to show (each version's English text has
   * its own). Omitted = the live version.
   */
  version?: number;
}

/** Poll cadence while a translation is still in flight. */
const POLL_MS = 4000;
/** A row stuck `translating`/`pending` past this is treated as timed out (the
 *  background job likely died) so it never spins forever. */
const STUCK_MS = 3 * 60 * 1000;

/** UI view state, incl. the synthetic "timedout" (not a stored status). */
type RowView = PromptTranslationStatus | "timedout";

const VIEW_TONE: Record<RowView, TagTone> = {
  ready: "success",
  translating: "accent",
  pending: "neutral",
  failed: "danger",
  timedout: "warning",
};

/** Radix Select cannot take an empty-string item, so "inherit" travels under this stand-in. */
const INHERIT = "__inherit__";

const VIEW_LABEL: Record<RowView, string> = {
  ready: "Ready",
  translating: "Translating…",
  pending: "Queued",
  failed: "Failed",
  timedout: "Timed out",
};

/** In-flight (still expected to change on its own) vs stuck (won't). */
const isInFlight = (s: PromptTranslationStatus) => s === "pending" || s === "translating";

const isStuck = (row: PromptTranslation): boolean => {
  if (!isInFlight(row.status) || !row.updatedAt) return false;
  return Date.now() - Date.parse(row.updatedAt) > STUCK_MS;
};

/** What to show: a stuck in-flight row reads as "timed out". */
const rowView = (row: PromptTranslation): RowView => (isStuck(row) ? "timedout" : row.status);

/**
 * Read-only view of a prompt's auto-generated translations. Bodies are NOT
 * editable here — they are kept aligned to the English source; the only actions
 * are the opt-in toggle and (re)translate. Rendered only for main_agent /
 * branching prompts.
 */
const PromptTranslationsSection: React.FC<Props> = ({
  promptId,
  translationEnabled,
  onToggleEnabled,
  version,
}) => {
  const { data: languages } = useGetLanguagesQuery({});
  // Poll only while something is genuinely in flight — the background translate
  // job doesn't notify the client, so without this a completed/failed run keeps
  // showing "Translating…" until a manual refresh. Polling stops once every row
  // is settled (ready/failed) or stuck (timed out), so it never runs forever.
  const [pollMs, setPollMs] = useState(0);
  const { data: translations, isFetching } = useGetPromptTranslationsQuery(
    version != null ? { id: promptId, version } : promptId,
    {
      skip: !promptId || !translationEnabled,
      pollingInterval: pollMs,
    },
  );
  useEffect(() => {
    const active = (translations ?? []).some(r => isInFlight(r.status) && !isStuck(r));
    setPollMs(active ? POLL_MS : 0);
  }, [translations]);
  const [retranslateAll, { isLoading: isRetranslatingAll }] = useRetranslatePromptMutation();
  const [retranslateLanguage] = useRetranslatePromptLanguageMutation();
  const [setRuntimeModel] = useSetTranslationRuntimeModelMutation();
  const { data: llmModels } = useGetLlmModelsQuery();
  const [busyLanguageId, setBusyLanguageId] = useState<number | null>(null);

  // Model options for the per-language runtime override (which model runs the
  // main agent when a translated body is served). Backend registry when
  // available, else the static fallback used elsewhere in the studio.
  const modelOptions = useMemo(() => {
    if (llmModels?.length) {
      return llmModels.map(m => ({ value: m.model, label: m.label }));
    }
    return PROMPT_LLM_MODEL_OPTIONS.flatMap(g =>
      g.models.map(m => ({ value: m.value, label: m.label })),
    );
  }, [llmModels]);
  // Bodies collapsed by default so the panel stays short as languages grow.
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpanded = (id: string) =>
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const languageLabel = useMemo(() => {
    const map = new Map<number, string>();
    (languages ?? []).forEach(l => {
      if (typeof l.id === "number") map.set(l.id, l.label);
    });
    return (id: number) => map.get(id) ?? `Language ${id}`;
  }, [languages]);

  const sortedRows = useMemo(
    () =>
      [...(translations ?? [])].sort((a, b) =>
        languageLabel(a.languageId).localeCompare(languageLabel(b.languageId)),
      ),
    [translations, languageLabel],
  );

  const handleRetranslateAll = async () => {
    try {
      await retranslateAll(promptId).unwrap();
      toast.success("Re-translation started for all languages.");
    } catch {
      toast.error("Could not start re-translation.");
    }
  };

  const handleRetranslateLanguage = async (row: PromptTranslation) => {
    setBusyLanguageId(row.languageId);
    try {
      await retranslateLanguage({
        id: promptId,
        languageId: row.languageId,
      }).unwrap();
      toast.success(`Re-translated ${languageLabel(row.languageId)}.`);
    } catch {
      toast.error(`Could not re-translate ${languageLabel(row.languageId)}.`);
    } finally {
      setBusyLanguageId(null);
    }
  };

  // Empty model = inherit the prompt's own model. Provider is derived so the
  // runtime doesn't have to infer it.
  const handleRuntimeModelChange = async (row: PromptTranslation, model: string) => {
    try {
      await setRuntimeModel({
        id: promptId,
        languageId: row.languageId,
        model,
        provider: model ? (providerForModel(model) ?? "") : "",
      }).unwrap();
      toast.success(`Runtime model updated for ${languageLabel(row.languageId)}.`);
    } catch {
      toast.error(`Could not update the runtime model for ${languageLabel(row.languageId)}.`);
    }
  };

  return (
    <div className="w-full space-y-3 pt-2">
      {/* Opt-in toggle */}
      <Checkbox
        label="Auto-translate this prompt into the supported Indian languages"
        checked={translationEnabled}
        onCheckedChange={onToggleEnabled}
      />

      {!translationEnabled && (
        <p className="text-sm leading-5 text-typography-600">
          Enable to generate read-only translations of this English source. They re-generate
          automatically whenever the English body changes.
        </p>
      )}

      {translationEnabled && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-sm text-typography-700">
              Read-only — kept aligned with the English source.
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRetranslateAll}
              disabled={isRetranslatingAll}
            >
              {isRetranslatingAll ? "Starting…" : "Re-translate all"}
            </Button>
          </div>

          {isFetching && !sortedRows.length ? (
            <p className="text-sm text-typography-600">Loading translations…</p>
          ) : sortedRows.length === 0 ? (
            <p className="text-sm text-typography-600">
              No translations yet — they will generate shortly, or use “Re-translate all”.
            </p>
          ) : (
            <div className="space-y-3">
              {sortedRows.map(row => {
                const view = rowView(row);
                return (
                  <div
                    key={row.id}
                    className="rounded-md border border-border-light bg-neutral-50 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => row.translatedPrompt && toggleExpanded(row.id)}
                        disabled={!row.translatedPrompt}
                        aria-expanded={expandedIds.has(row.id)}
                      >
                        <span
                          className={`text-typography-500 transition-transform ${
                            expandedIds.has(row.id) ? "rotate-90" : ""
                          } ${row.translatedPrompt ? "" : "opacity-0"}`}
                          aria-hidden
                        >
                          ▸
                        </span>
                        <span className="text-sm font-medium text-typography-900">
                          {languageLabel(row.languageId)}
                        </span>
                        <Tag tone={VIEW_TONE[view]}>{VIEW_LABEL[view]}</Tag>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleRetranslateLanguage(row)}
                        disabled={busyLanguageId === row.languageId}
                      >
                        {busyLanguageId === row.languageId ? "Retrying…" : "Retry"}
                      </Button>
                    </div>

                    {view === "failed" && row.error && (
                      <p className="mt-1 text-xs text-red-700">{row.error}</p>
                    )}

                    {view === "timedout" && (
                      <p className="mt-1 text-xs text-amber-700">
                        Translation is taking longer than expected — it may have stalled. Use Retry
                        to run it again.
                      </p>
                    )}

                    {view === "ready" && (
                      <div className="mt-2 flex items-center gap-2">
                        <label
                          htmlFor={`prompt-translation-model-${row.id}`}
                          className="text-xs text-typography-600"
                        >
                          Run agent with:
                        </label>
                        <div title="Which model runs the main agent when this translated prompt is used for this language">
                          <Select
                            id={`prompt-translation-model-${row.id}`}
                            value={row.runtimeModel || INHERIT}
                            onValueChange={value =>
                              handleRuntimeModelChange(row, value === INHERIT ? "" : value)
                            }
                            options={[
                              { value: INHERIT, label: "Inherit (prompt default)" },
                              ...modelOptions,
                            ]}
                          />
                        </div>
                      </div>
                    )}

                    {row.translatedPrompt && expandedIds.has(row.id) && (
                      <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded bg-white px-2 py-2 text-xs text-neutral-800 custom-scrollbar border border-border-light select-all">
                        {row.translatedPrompt}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default PromptTranslationsSection;

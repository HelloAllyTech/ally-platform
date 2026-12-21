import { useCallback, useState } from "react";

import { UseFormReturn } from "react-hook-form";

import {
  useEnhanceFieldMutation,
  useGenerateAgentBuilderFieldMutation,
  useGetAvailableLanguageVoicesQuery,
  useGetTriggerWarningsQuery,
  useRevisePlanMutation,
} from "@api";
import type { AgentBuilderAssessment } from "@api";
import {
  ALLOWED_FILLER_WORDS_FIELD,
  ALLOWED_FILLER_WORDS_MAX,
  DEFAULT_SAMPLE_COUNT,
  uniqueFillerNamesPreserveOrder,
} from "@components/linguistic-style-samples/scenarioLanguageUtils";
import { en } from "@constants";
import { applyAgentBuilderField, readEstablishedContext } from "@utils/agentBuilderApply";
import { assessmentSummary } from "@utils/agentBuilderAssessment";

import { useCoverMaker } from "./useCoverMaker";
import { scriptName, scriptOf, writtenIn } from "../../utils/agentBuilderCarryOn";
import { fieldsOfKind, ROLEPLAY_AGENT_FIELDS } from "../../utils/roleplayAgentFields";

import type { CarryOnSuggestion } from "../../utils/agentBuilderCarryOn";

/** How much of the role instruction a carry-on suggestion reads (a Lab one runs ~7,000). */
const PROMPT_CONTEXT_CHARS = 9000;
/** CreateScenarioDto.characterProfileText's @MaxLength. */
const MAX_BACKSTORY_CHARS = 2500;

/**
 * After the roleplay is generated, a trainer's message changes only what it is about. One call
 * plans which fields the request touches (and what to change in each); each of those is then
 * rewritten from its current text by enhance-field, the same call the form's Improve buttons
 * make. Every other field, including the trainer's own edits, is left exactly as it is.
 *
 * Which fields a message can change comes from ROLEPLAY_AGENT_FIELDS (utils/roleplayAgentFields),
 * so a field added to the form is changeable here once it is listed there.
 */

/** The settings the agent may change, as one JSON field. */
export const SETTINGS_ID = "settings";

const STATE_PREFIX = "state:";

/**
 * Who the client is, as one JSON field: a change to it ("make him a girl") is planned and
 * rewritten as a whole, then every other field is rewritten to match (the backend's rule).
 */
export const CHARACTER_DETAILS_ID = "characterDetails";
const CHARACTER_DETAIL_KEYS = [
  "name",
  "age",
  "gender",
  "genderIdentity",
  "sexualOrientation",
  "profession",
  "currentLocation",
] as const;
type CharacterDetails = Partial<Record<(typeof CHARACTER_DETAIL_KEYS)[number], string | number>>;

const readCharacterDetails = (formMethods: UseFormReturn<any>): CharacterDetails =>
  Object.fromEntries(
    CHARACTER_DETAIL_KEYS.map(key => [key, formMethods.getValues(key) ?? ""]),
  ) as CharacterDetails;

/**
 * What the fields rewritten after the character details are told about the new client. The name
 * is an instruction, so every field uses the same one; the rest is reference, so a field that
 * never mentioned the age does not gain it.
 */
export const describeCharacterChange = (
  before: CharacterDetails,
  after: CharacterDetails,
): string => {
  const lines: string[] = [];
  if (after.name && after.name !== before.name) {
    lines.push(
      `The client's name is now "${after.name}"${before.name ? ` (it was "${before.name}")` : ""}: ` +
        `wherever this text names the client, use exactly "${after.name}".`,
    );
  }
  const reference = [
    after.age && `age ${after.age}`,
    after.gender && `gender ${after.gender}`,
    after.genderIdentity && `gender identity ${after.genderIdentity}`,
    after.sexualOrientation && `sexual orientation ${after.sexualOrientation}`,
  ].filter(Boolean);
  if (reference.length) {
    lines.push(
      `For reference, the client is now: ${reference.join(", ")}. Use these only where this ` +
        "text already describes the client; never add them, or the name, where it did not.",
    );
  }
  return lines.join("\n");
};

interface CatalogLanguage {
  language_id: number;
  label: string;
  voices?: { id: string; gender?: string | null }[];
}

/**
 * The form's voices after a gender change: a voice of another gender is swapped for the
 * language's first voice of the new gender; a voice with no gender recorded is kept.
 */
export const voicesForGender = (
  current: Record<string, string>,
  gender: string,
  catalog: CatalogLanguage[],
): { voices: Record<string, string>; unmatched: string[] } => {
  const wanted = gender.toLowerCase();
  const voices = { ...current };
  const unmatched: string[] = [];
  for (const [languageId, voiceId] of Object.entries(current)) {
    const language = catalog.find(l => String(l.language_id) === languageId);
    const voice = language?.voices?.find(v => v.id === voiceId);
    const voiceGender = voice?.gender?.toLowerCase();
    if (!language || !voiceGender || voiceGender === wanted) continue;
    const replacement = language.voices?.find(v => v.gender?.toLowerCase() === wanted);
    if (replacement) voices[languageId] = replacement.id;
    else unmatched.push(language.label);
  }
  return { voices, unmatched };
};

export type RevisionRowStatus = "active" | "done" | "error";

export interface RevisionRow {
  id: string;
  label: string;
  status: RevisionRowStatus;
  error?: string;
  /** What changed, when it is worth saying (e.g. which settings). */
  detail?: string;
}

export interface Revision {
  note: string;
  status: "planning" | "applying" | "done" | "failed";
  /** The agent's one-line answer: what it will change. */
  reply?: string;
  rows: RevisionRow[];
  error?: string;
}

interface FormState {
  id: string;
  name?: string;
  guidelines?: string;
  [key: string]: unknown;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const errorMessage = (err: unknown): string => {
  const anyErr = err as { data?: { message?: string }; error?: string; message?: string };
  return anyErr?.data?.message || anyErr?.error || anyErr?.message || "could not be changed";
};

/** One field the plan may pick: what it is now, how it is improved, and how it lands. */
interface RevisionTarget {
  id: string;
  label: string;
  value: string;
  fieldName: string;
  fieldLabel?: string;
  translateTo?: { languageId: string; languageCode: string }[];
  /** Writes the result to the form; may say what changed, for the chat. */
  apply: (content: string, translations?: Record<string, string>) => string | void;
}

const splitLines = (value: string) =>
  value
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
const asText = (value: unknown): string =>
  Array.isArray(value) ? value.filter(v => typeof v === "string").join("\n") : text(value);

/** An answer written in another script than its language's: worth one retry. */
class WrongScript extends Error {
  constructor() {
    super("came back in the wrong script");
  }
}

const DURATION = /^(\d{2}):([0-5]\d):([0-5]\d)$/;
const seconds = (value: string) => {
  const m = DURATION.exec(value);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : NaN;
};

/** A setting's value is one the form can hold (the type, the choices, the range). */
export const acceptSetting = (id: string, value: unknown): boolean => {
  const field = ROLEPLAY_AGENT_FIELDS[id];
  if (field?.kind !== "setting") return false;
  if (field.type === "boolean") return typeof value === "boolean";
  if (field.type === "number") return typeof value === "number" && Number.isFinite(value);
  if (field.type === "duration") {
    if (typeof value !== "string" || !DURATION.test(value)) return false;
    const s = seconds(value);
    return (!field.min || s >= seconds(field.min)) && (!field.max || s <= seconds(field.max));
  }
  return typeof value === "string" && (field.options ?? []).includes(value);
};

/** The settings the form holds now, each of the type the registry says. */
const readSettings = (formMethods: UseFormReturn<any>) =>
  Object.fromEntries(
    fieldsOfKind("setting")
      .map(([id]) => [id, formMethods.getValues(id)] as const)
      .filter(([id, value]) => acceptSetting(id, value)),
  ) as Record<string, boolean | number | string>;

/** A setting's value in words, for the chat ("on", "Hard", "00:15:00"). */
const settingValue = (value: unknown) =>
  value === true ? "on" : value === false ? "off" : String(value);

/** Every field the plan may pick, read from the form as it is now. */
const buildTargets = (
  formMethods: UseFormReturn<any>,
  catalog: CatalogLanguage[] = [],
): RevisionTarget[] => {
  const set = (id: string, value: unknown) =>
    formMethods.setValue(id, value, { shouldDirty: true });
  const languageLabel = (id: string) =>
    catalog.find(l => String(l.language_id) === id)?.label ?? `language ${id}`;
  const languageCode = (id: string) =>
    (catalog.find(l => String(l.language_id) === id) as { value?: string } | undefined)?.value;
  const targets: RevisionTarget[] = [];

  for (const [formId, field] of fieldsOfKind("text")) {
    const translations = fieldsOfKind("translation").filter(([, t]) => t.of === formId);
    const translateTo = translations.flatMap(([translationId]) =>
      Object.entries((formMethods.getValues(translationId) ?? {}) as Record<string, unknown>)
        .filter(([languageId, value]) => asText(value).trim() && languageCode(languageId))
        .map(([languageId]) => ({ languageId, languageCode: languageCode(languageId)! })),
    );
    targets.push({
      id: field.enhanceAs ?? formId,
      label: field.label,
      value: asText(formMethods.getValues(formId)),
      fieldName: field.enhanceAs ?? "text",
      ...(field.enhanceAs ? {} : { fieldLabel: field.label }),
      ...(translateTo.length ? { translateTo } : {}),
      apply: (content, translated) => {
        set(formId, content);
        for (const [translationId, translation] of translations) {
          const current = (formMethods.getValues(translationId) ?? {}) as Record<string, unknown>;
          const next = { ...current };
          for (const [languageId, value] of Object.entries(translated ?? {})) {
            if (!(languageId in current) || !value?.trim()) continue;
            next[languageId] = translation.shape === "lines" ? splitLines(value) : value;
          }
          set(translationId, next);
        }
      },
    });
  }

  for (const [formId, field] of fieldsOfKind("perLanguage")) {
    const map = (formMethods.getValues(formId) ?? {}) as Record<string, unknown>;
    for (const [languageId, value] of Object.entries(map)) {
      const label = `${field.label} (${languageLabel(languageId)})`;
      targets.push({
        id: `${formId}:${languageId}`,
        label,
        value: asText(value),
        fieldName: field.enhanceAs ?? "text",
        ...(field.enhanceAs ? {} : { fieldLabel: label }),
        apply: content => {
          const current = (formMethods.getValues(formId) ?? {}) as Record<string, unknown>;
          set(formId, {
            ...current,
            [languageId]: field.shape === "lines" ? splitLines(content) : content,
          });
        },
      });
    }
  }

  for (const [formId, field] of fieldsOfKind("items")) {
    const items = formMethods.getValues(formId);
    for (const item of Array.isArray(items) ? items : []) {
      if (!item?.id) continue;
      const label = `${field.label} "${item.title ?? ""}"`;
      targets.push({
        id: `${formId}:${item.id}`,
        label,
        value: text(item.content),
        fieldName: field.enhanceAs ?? "text",
        ...(field.enhanceAs ? {} : { fieldLabel: label }),
        apply: content => {
          const current = formMethods.getValues(formId);
          set(
            formId,
            (Array.isArray(current) ? current : []).map((row: { id?: string }) =>
              row?.id === item.id ? { ...row, content } : row,
            ),
          );
        },
      });
    }
  }

  const details = readCharacterDetails(formMethods);
  if (details.name || details.gender) {
    targets.push({
      id: CHARACTER_DETAILS_ID,
      label: en.agentBuilderRevision.characterDetails,
      value: JSON.stringify(details),
      fieldName: CHARACTER_DETAILS_ID,
      // Applied by its own step (it runs first and steers the others).
      apply: () => undefined,
    });
  }

  const settings = readSettings(formMethods);
  if (Object.keys(settings).length) {
    const described = Object.keys(settings)
      .map(id => {
        const field = ROLEPLAY_AGENT_FIELDS[id] as Extract<
          (typeof ROLEPLAY_AGENT_FIELDS)[string],
          { kind: "setting" }
        >;
        const values =
          field.type === "boolean"
            ? "true or false"
            : field.type === "number"
              ? "a number"
              : field.type === "duration"
                ? `a time as HH:MM:SS, from ${field.min ?? "00:00:00"} to ${field.max ?? "02:00:00"}`
                : `one of ${(field.options ?? []).join(", ")}`;
        return `- ${id}: ${field.label} (${values})`;
      })
      .join("\n");
    targets.push({
      id: SETTINGS_ID,
      // Short: the plan's labels are capped (200 characters); the value names every setting,
      // and the improve call gets each one's meaning and allowed values.
      label: en.agentBuilderRevision.settings,
      value: JSON.stringify(settings),
      fieldName: SETTINGS_ID,
      fieldLabel: described,
      apply: content => {
        const changed = JSON.parse(content) as Record<string, unknown>;
        const made: string[] = [];
        for (const [id, value] of Object.entries(changed)) {
          if (!(id in settings) || value === settings[id] || !acceptSetting(id, value)) continue;
          set(id, value);
          const label = (ROLEPLAY_AGENT_FIELDS[id] as { label: string }).label;
          made.push(`${label}: ${settingValue(settings[id])} → ${settingValue(value)}`);
        }
        return made.length ? made.join("; ") : en.agentBuilderRevision.noSettingChanged;
      },
    });
  }

  const states = (formMethods.getValues("states") ?? []) as FormState[];
  for (const state of Array.isArray(states) ? states : []) {
    if (!state?.id) continue;
    targets.push({
      id: `${STATE_PREFIX}${state.id}`,
      label: `State "${state.name ?? ""}"`,
      value: JSON.stringify({ name: state.name ?? "", guidelines: state.guidelines ?? "" }),
      fieldName: "state",
      apply: content => {
        const parsed = JSON.parse(content) as { name?: string; guidelines?: string };
        const current = (formMethods.getValues("states") ?? []) as FormState[];
        set(
          "states",
          current.map(row =>
            row.id === state.id
              ? {
                  ...row,
                  ...(typeof parsed.name === "string" ? { name: parsed.name } : {}),
                  ...(typeof parsed.guidelines === "string"
                    ? { guidelines: parsed.guidelines }
                    : {}),
                }
              : row,
          ),
        );
      },
    });
  }

  return targets.filter(target => target.value.trim());
};

/** The form's revisable fields as they are now, for the plan. */
export const readRevisableFields = (
  formMethods: UseFormReturn<any>,
  catalog: CatalogLanguage[] = [],
) => buildTargets(formMethods, catalog).map(({ id, label, value }) => ({ id, label, value }));

export const useAgentBuilderRevision = (
  formMethods: UseFormReturn<any>,
  options: {
    /** A scoring design's events, placed in the roleplay's events table by the page. */
    onAssessmentEvents?: (events: AgentBuilderAssessment["events"]) => void;
  } = {},
) => {
  const { onAssessmentEvents } = options;
  const [requestPlan] = useRevisePlanMutation();
  const [enhanceField] = useEnhanceFieldMutation();
  const [generateField] = useGenerateAgentBuilderFieldMutation();
  // The trigger warnings a roleplay can carry (the form's picker list).
  const { data: warningCatalog } = useGetTriggerWarningsQuery({ limit: 100 });
  // The same cover the wizard makes for a new roleplay.
  const makeCoverImage = useCoverMaker();
  const { data: voiceCatalog } = useGetAvailableLanguageVoicesQuery({
    active: true,
    voicesNeeded: true,
  });
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [busy, setBusy] = useState(false);

  const patchLast = useCallback((patch: (revision: Revision) => Revision) => {
    setRevisions(previous =>
      previous.length ? [...previous.slice(0, -1), patch(previous[previous.length - 1])] : previous,
    );
  }, []);

  const revise = useCallback(
    async (note: string) => {
      setBusy(true);
      setRevisions(previous => [...previous, { note, status: "planning", rows: [] }]);
      const catalog = (Array.isArray(voiceCatalog) ? voiceCatalog : []) as CatalogLanguage[];
      const targets = buildTargets(formMethods, catalog);
      const fields = targets.map(({ id, label, value }) => ({ id, label, value }));
      try {
        const plan = await requestPlan({ instruction: note, fields }).unwrap();
        const targetsById = new Map(targets.map(target => [target.id, target]));
        const labels = new Map(fields.map(field => [field.id, field.label]));
        const values = new Map(fields.map(field => [field.id, field.value]));
        patchLast(revision => ({
          ...revision,
          status: plan.fields.length ? "applying" : "done",
          reply: plan.reply,
          rows: plan.fields.map(field => ({
            id: field.id,
            label: labels.get(field.id) ?? field.id,
            status: "active" as RevisionRowStatus,
          })),
        }));

        const setRow = (id: string, patch: Partial<RevisionRow>) =>
          patchLast(revision => ({
            ...revision,
            rows: revision.rows.map(row => (row.id === id ? { ...row, ...patch } : row)),
          }));

        const strings = en.agentBuilderRevision;
        const addRow = (row: RevisionRow) =>
          patchLast(revision => ({ ...revision, rows: [...revision.rows, row] }));

        // Who the client is goes first: the other fields are rewritten with the new details,
        // so the backstory and the opening lines use the same new name.
        let newDetails = "";
        const characterField = plan.fields.find(field => field.id === CHARACTER_DETAILS_ID);
        if (characterField) {
          const before = readCharacterDetails(formMethods);
          try {
            const response = await enhanceField({
              fieldName: CHARACTER_DETAILS_ID,
              currentValue: values.get(CHARACTER_DETAILS_ID) ?? JSON.stringify(before),
              guidance: `${note}\nIn this field: ${characterField.change}`,
            }).unwrap();
            const after = JSON.parse(String(response?.content ?? "")) as CharacterDetails;
            for (const key of CHARACTER_DETAIL_KEYS) {
              if (after[key] === undefined || after[key] === "") continue;
              formMethods.setValue(key, after[key], { shouldDirty: true });
            }
            newDetails = describeCharacterChange(before, after);
            setRow(CHARACTER_DETAILS_ID, { status: "done" });

            const genderChanged =
              typeof after.gender === "string" &&
              after.gender.toLowerCase() !== String(before.gender ?? "").toLowerCase();
            if (genderChanged) {
              const current = (formMethods.getValues("languageVoices") ?? {}) as Record<
                string,
                string
              >;
              const { voices, unmatched } = voicesForGender(current, String(after.gender), catalog);
              if (JSON.stringify(voices) !== JSON.stringify(current)) {
                formMethods.setValue("languageVoices", voices, { shouldDirty: true });
              }
              if (Object.keys(current).length) {
                addRow({
                  id: "voices",
                  label: strings.voices,
                  status: unmatched.length ? "error" : "done",
                  ...(unmatched.length
                    ? { error: unmatched.map(strings.noMatchingVoice).join("; ") }
                    : {}),
                });
              }
              if (text(formMethods.getValues("coverImageUrl"))) {
                addRow({
                  id: "coverImage",
                  label: strings.coverImage,
                  status: "error",
                  error: strings.coverImageStale,
                });
              }
            }
          } catch (err) {
            setRow(CHARACTER_DETAILS_ID, { status: "error", error: errorMessage(err) });
          }
        }

        await Promise.allSettled(
          plan.fields
            .filter(field => field.id !== CHARACTER_DETAILS_ID)
            .map(async field => {
              const target = targetsById.get(field.id);
              try {
                if (!target) throw new Error("not on the form");
                const response = await enhanceField({
                  fieldName: target.fieldName,
                  ...(target.fieldLabel ? { fieldLabel: target.fieldLabel } : {}),
                  ...(target.translateTo ? { translateTo: target.translateTo } : {}),
                  currentValue: target.value,
                  guidance:
                    `${note}\nIn this field: ${field.change}\n` +
                    (newDetails ? `${newDetails}\n` : "") +
                    "Change only what this asks for; keep everything else exactly as it is.",
                }).unwrap();
                const content = response?.content;
                if (typeof content !== "string" || !content.trim()) {
                  throw new Error("came back empty");
                }
                const detail = target.apply(content, response?.translations);
                setRow(field.id, { status: "done", ...(detail ? { detail } : {}) });
              } catch (err) {
                setRow(field.id, { status: "error", error: errorMessage(err) });
              }
            }),
        );
        patchLast(revision => ({ ...revision, status: "done" }));
      } catch (err) {
        patchLast(revision => ({ ...revision, status: "failed", error: errorMessage(err) }));
      } finally {
        setBusy(false);
      }
    },
    [formMethods, requestPlan, enhanceField, patchLast, voiceCatalog],
  );

  /**
   * One clicked suggestion for a built roleplay (see utils/agentBuilderCarryOn): adds a language,
   * or writes one missing field from the role instruction. It shows in the chat like a message.
   */
  const carryOn = useCallback(
    async (suggestion: CarryOnSuggestion, note: string) => {
      const strings = en.agentBuilderCarryOn;
      const catalog = (Array.isArray(voiceCatalog) ? voiceCatalog : []) as CatalogLanguage[];
      const codeOf = (id: string) =>
        (catalog.find(l => String(l.language_id) === id) as { value?: string } | undefined)?.value;
      const labelOf = (id: string) =>
        catalog.find(l => String(l.language_id) === id)?.label ?? `language ${id}`;
      // English is written in Latin letters; the Indian languages each have their own script.
      const scriptFor = (id: string) => scriptOf(codeOf(id)) ?? "Latin";
      const latinScript = (id: string) => scriptFor(id) === "Latin";
      // The enhance prompt keeps the language and script of what it is given, so a line the
      // client says is sent in the target language: its opening line there, when it has one.
      const spokenSeed = (id: string) => {
        const translated = (formMethods.getValues("translationOpeningStatements") ?? {}) as Record<
          string,
          unknown
        >;
        const source = latinScript(id)
          ? formMethods.getValues("openingStatements")
          : translated[id];
        return splitLines(asText(source))[0] || name || "the client";
      };
      const set = (id: string, value: unknown) =>
        formMethods.setValue(id, value, { shouldDirty: true });
      const name = text(formMethods.getValues("name"));
      // The role instruction is where a built roleplay keeps who the client is.
      const prompt = text(formMethods.getValues("prompt")).slice(0, PROMPT_CONTEXT_CHARS);

      setBusy(true);
      const row = (id: string, label: string): RevisionRow => ({ id, label, status: "active" });
      const rows: RevisionRow[] =
        suggestion.kind === "language"
          ? [row("voices", strings.addLanguage(suggestion.label))]
          : suggestion.kind === "styleSamples"
            ? suggestion.languageIds.map(id => row(id, strings.styleSamplesFor(labelOf(id))))
            : suggestion.kind === "fillers"
              ? suggestion.languageIds.map(id => row(id, strings.fillersFor(labelOf(id))))
              : [row(suggestion.kind, note)];
      setRevisions(previous => [...previous, { note, status: "applying", rows }]);
      const setRow = (id: string, patch: Partial<RevisionRow>) =>
        patchLast(revision => ({
          ...revision,
          rows: revision.rows.map(r => (r.id === id ? { ...r, ...patch } : r)),
        }));
      const write = async (
        id: string,
        request: {
          fieldName: string;
          currentValue: string;
          guidance: string;
          fieldLabel?: string;
          translateTo?: { languageId: string; languageCode: string }[];
        },
        apply: (content: string, translations?: Record<string, string>) => string | void,
        // A line the voice speaks must be in its language's script: one retry, told so.
        script?: string,
      ) => {
        try {
          for (let attempt = 0; ; attempt++) {
            const response = await enhanceField(
              attempt && script
                ? {
                    ...request,
                    guidance: `${request.guidance}\n\n${strings.guidance.wrongScript(scriptName(script))}`,
                  }
                : request,
            ).unwrap();
            const content = response?.content;
            if (typeof content !== "string" || !content.trim()) throw new Error("came back empty");
            try {
              const detail = apply(content, response?.translations);
              setRow(id, { status: "done", ...(detail ? { detail } : {}) });
              return;
            } catch (err) {
              if (!(err instanceof WrongScript) || attempt >= 1) throw err;
            }
          }
        } catch (err) {
          setRow(id, { status: "error", error: errorMessage(err) });
        }
      };

      try {
        if (suggestion.kind === "language") {
          const current = (formMethods.getValues("languageVoices") ?? {}) as Record<string, string>;
          set("languageVoices", { ...current, [suggestion.languageId]: suggestion.voice.id });
          setRow("voices", {
            status: "done",
            detail: strings.languageDone(
              suggestion.label,
              suggestion.voice.name ?? suggestion.voice.id,
            ),
          });
          // Studio translates the title and description on save, but never the opening lines:
          // without this, learners in the new language hear the first line in English.
          const opening = asText(formMethods.getValues("openingStatements"));
          const code = codeOf(suggestion.languageId);
          if (opening.trim() && code) {
            const rowId = `opening:${suggestion.languageId}`;
            patchLast(revision => ({
              ...revision,
              rows: [...revision.rows, row(rowId, strings.openingLinesIn(suggestion.label))],
            }));
            await write(
              rowId,
              {
                fieldName: "openingStatements",
                currentValue: opening,
                guidance: strings.guidance.keepAsIs,
                translateTo: [{ languageId: suggestion.languageId, languageCode: code }],
              },
              (_content, translations) => {
                const translated = translations?.[suggestion.languageId];
                if (!translated?.trim()) throw new Error("came back without a translation");
                const all = (formMethods.getValues("translationOpeningStatements") ?? {}) as Record<
                  string,
                  unknown
                >;
                set("translationOpeningStatements", {
                  ...all,
                  [suggestion.languageId]: splitLines(translated),
                });
              },
            );
          }
        } else if (suggestion.kind === "styleSamples") {
          await Promise.allSettled(
            suggestion.languageIds.map(languageId =>
              write(
                languageId,
                {
                  // As plain text, named for its language: the samples field's own prompt keeps
                  // the language of what it is given (the English opening lines).
                  fieldName: "text",
                  fieldLabel: strings.styleSamplesLabel(labelOf(languageId)),
                  currentValue: spokenSeed(languageId),
                  guidance: strings.guidance.styleSamples(
                    name,
                    labelOf(languageId),
                    prompt,
                    scriptName(scriptFor(languageId)),
                  ),
                },
                content => {
                  const samples = splitLines(content).filter(line =>
                    writtenIn(line, scriptFor(languageId), true),
                  );
                  if (!samples.length) throw new WrongScript();
                  const current = (formMethods.getValues("linguisticStyleSamples") ?? {}) as Record<
                    string,
                    unknown
                  >;
                  set("linguisticStyleSamples", {
                    ...current,
                    [languageId]: samples.slice(0, DEFAULT_SAMPLE_COUNT),
                  });
                },
                scriptFor(languageId),
              ),
            ),
          );
        } else if (suggestion.kind === "fillers") {
          await Promise.allSettled(
            suggestion.languageIds.map(languageId =>
              write(
                languageId,
                {
                  // Plain text named for its language, as for the sample lines.
                  fieldName: "text",
                  fieldLabel: strings.fillersLabel(labelOf(languageId)),
                  currentValue: spokenSeed(languageId),
                  guidance: strings.guidance.fillers(
                    name,
                    labelOf(languageId),
                    prompt,
                    scriptName(scriptFor(languageId)),
                  ),
                },
                content => {
                  // A voice spells out letters of another script ("hmm" -> "H M M" in Hindi), so
                  // only fillers wholly in the language's own script are kept.
                  const spoken = splitLines(content)
                    .map(filler => filler.replace(/^[.…]+|[.…,!?।]+$/gu, "").trim())
                    .filter(filler => writtenIn(filler, scriptFor(languageId)));
                  const fillers = uniqueFillerNamesPreserveOrder(spoken).slice(
                    0,
                    ALLOWED_FILLER_WORDS_MAX,
                  );
                  if (!fillers.length) throw new WrongScript();
                  const current = (formMethods.getValues(ALLOWED_FILLER_WORDS_FIELD) ??
                    {}) as Record<string, unknown>;
                  set(ALLOWED_FILLER_WORDS_FIELD, { ...current, [languageId]: fillers });
                },
                scriptFor(languageId),
              ),
            ),
          );
        } else if (suggestion.kind === "warnings") {
          const choices = (Array.isArray(warningCatalog) ? warningCatalog : []).filter(warning =>
            text(warning?.name),
          );
          if (!choices.length) {
            setRow("warnings", { status: "error", error: strings.warningsNoList });
          } else {
            await write(
              "warnings",
              {
                // Read from the role instruction: a warning is for what the call involves,
                // including what the client holds back.
                fieldName: "text",
                fieldLabel: strings.warningsLabel,
                currentValue: "none chosen yet",
                guidance: strings.guidance.warnings(
                  choices.map(warning => warning.name).join("\n"),
                  prompt,
                ),
              },
              content => {
                const wanted = new Set(
                  splitLines(content).map(line =>
                    line
                      .replace(/^[-*•\d.)\s]+/, "")
                      .trim()
                      .toLowerCase(),
                  ),
                );
                // Only names on the list are kept: a made-up warning has no id to save.
                const picked = choices.filter(warning =>
                  wanted.has(warning.name.trim().toLowerCase()),
                );
                if (!picked.length) return strings.warningsNone;
                set(
                  "triggerWarningIds",
                  picked.map(warning => ({ id: warning.id, name: warning.name })),
                );
                return picked.map(warning => warning.name).join(", ");
              },
            );
          }
        } else if (suggestion.kind === "assessment") {
          // The same scoring design a new build runs, from the roleplay as it is built.
          const competency = formMethods.getValues("competency") as
            | { id?: string; name?: string }
            | undefined;
          const competencies = (formMethods.getValues("competencies") ?? []) as {
            id?: string;
            name?: string;
          }[];
          const scored = competency?.id ? competency : competencies[0];
          const brief = [
            text(formMethods.getValues("agentBuilderDescription")),
            text(formMethods.getValues("description")).replace(/<[^>]*>/g, " "),
            prompt ? `Role instruction:\n${prompt}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");
          const established = readEstablishedContext(formMethods);
          try {
            const response = await generateField({
              field: "assessment",
              actorDescription: brief,
              ...(scored?.name ? { competency: scored.name } : {}),
              ...(scored?.id ? { competencyId: scored.id } : {}),
              ...(established ? { establishedContext: established } : {}),
            }).unwrap();
            const assessment = response.value as AgentBuilderAssessment;
            if (
              !applyAgentBuilderField("assessment", assessment, formMethods, { validate: false })
            ) {
              throw new Error(strings.assessmentEmpty);
            }
            // A roleplay that already has scoring events keeps them: only its rubric was missing.
            const events = suggestion.withEvents ? (assessment.events ?? []) : [];
            if (events.length) onAssessmentEvents?.(events);
            setRow("assessment", {
              status: "done",
              detail: assessmentSummary(assessment, { withEvents: suggestion.withEvents }),
            });
          } catch (err) {
            setRow("assessment", { status: "error", error: errorMessage(err) });
          }
        } else if (suggestion.kind === "cover") {
          const plain = (value: unknown, max: number) =>
            String(value ?? "")
              .replace(/<[^>]*>/g, " ")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, max);
          const age = Number(formMethods.getValues("age"));
          const outcome = await makeCoverImage({
            title: plain(formMethods.getValues("title"), 300),
            description: plain(formMethods.getValues("description"), 2000) || undefined,
            persona: {
              name: plain(formMethods.getValues("name"), 200) || undefined,
              ...(Number.isInteger(age) && age > 0 && age <= 120 ? { age } : {}),
              gender: plain(formMethods.getValues("gender"), 100) || undefined,
              profession: plain(formMethods.getValues("profession"), 200) || undefined,
              currentLocation: plain(formMethods.getValues("currentLocation"), 300) || undefined,
            },
            isAborted: () => false,
          });
          if (outcome.kind === "done") {
            set("coverImageUrl", outcome.url);
            setRow("cover", {
              status: "done",
              ...(outcome.flagged ? { detail: strings.coverFlagged } : {}),
            });
          } else if (outcome.kind !== "aborted") {
            setRow("cover", {
              status: "error",
              error:
                outcome.kind === "still-running"
                  ? strings.coverStillRunning
                  : outcome.forbidden
                    ? strings.coverForbidden
                    : outcome.error,
            });
          }
        } else if (suggestion.kind === "reminders") {
          // From what the learner may know (title, summary, brief), never the role instruction:
          // it holds what the client is hiding.
          const about = [
            text(formMethods.getValues("title")),
            text(formMethods.getValues("description")),
            text(formMethods.getValues("agentBuilderDescription")),
          ]
            .filter(Boolean)
            .join("\n");
          // Shown in each voiced language's own words, like the agent's other reminder edits.
          const voices = (formMethods.getValues("languageVoices") ?? {}) as Record<string, string>;
          const translateTo = Object.keys(voices)
            .filter(id => voices[id])
            .map(id => ({ languageId: id, languageCode: codeOf(id) ?? "" }))
            .filter(t => t.languageCode && !t.languageCode.toLowerCase().startsWith("en"));
          await write(
            "reminders",
            {
              fieldName: "reminders",
              currentValue: about || name || "the client",
              guidance: strings.guidance.reminders(about),
              ...(translateTo.length ? { translateTo } : {}),
            },
            (content, translations) => {
              set("reminders", splitLines(content).join("\n"));
              if (translations && Object.keys(translations).length) {
                const current = (formMethods.getValues("translationReminders") ?? {}) as Record<
                  string,
                  unknown
                >;
                set("translationReminders", { ...current, ...translations });
              }
              set("remindersEnabled", true);
              return strings.remindersShown;
            },
          );
        } else if (suggestion.kind === "openingLines") {
          // The same field the agent's own edits use: one newline-joined text, and the
          // other languages' copies re-translated with it.
          const target = buildTargets(formMethods, catalog).find(t => t.id === "openingStatements");
          await write(
            "openingLines",
            {
              fieldName: "openingStatements",
              currentValue: asText(formMethods.getValues("openingStatements")),
              guidance: strings.guidance.openingLines,
              ...(target?.translateTo ? { translateTo: target.translateTo } : {}),
            },
            (content, translations) => {
              const lines = splitLines(content).join("\n");
              if (target) return target.apply(lines, translations);
              set("openingStatements", lines);
            },
          );
        } else if (suggestion.kind === "backstory") {
          await write(
            "backstory",
            {
              fieldName: "characterProfileText",
              // The backend refuses an empty value; a roleplay with neither has its title.
              currentValue:
                text(formMethods.getValues("characterProfileText")) ||
                name ||
                text(formMethods.getValues("title")) ||
                "the client",
              guidance: strings.guidance.backstory(prompt),
            },
            content => set("characterProfileText", content.slice(0, MAX_BACKSTORY_CHARS)),
          );
        } else if (suggestion.kind === "details") {
          const before = readCharacterDetails(formMethods);
          await write(
            "details",
            {
              fieldName: CHARACTER_DETAILS_ID,
              currentValue: JSON.stringify(before),
              guidance: strings.guidance.details(prompt),
            },
            content => {
              const after = JSON.parse(content) as CharacterDetails;
              const filled = (["profession", "currentLocation"] as const).filter(
                key => !text(before[key]) && text(after[key]),
              );
              for (const key of filled) set(key, after[key]);
              return filled.length
                ? filled
                    .map(
                      key => `${key === "profession" ? "Profession" : "Location"}: ${after[key]}`,
                    )
                    .join("; ")
                : strings.detailsUnchanged;
            },
          );
        }
        patchLast(revision => ({ ...revision, status: "done" }));
      } finally {
        setBusy(false);
      }
    },
    [
      formMethods,
      enhanceField,
      patchLast,
      voiceCatalog,
      makeCoverImage,
      warningCatalog,
      generateField,
      onAssessmentEvents,
    ],
  );

  const resetRevisions = useCallback(() => setRevisions([]), []);

  return { revisions, revise, carryOn, busy, resetRevisions };
};

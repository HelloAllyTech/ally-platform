import { ALLOWED_FILLER_WORDS_FIELD } from "@components/linguistic-style-samples/scenarioLanguageUtils";
import { FORM_FIELD_IDS } from "@constants";

/**
 * Roleplay Pilot phase 1: after the Agent Builder fills the form, every field it owns is checked
 * here, and what is missing or cut off is named for the trainer ("Opening dialogues (Hindi): 1 of
 * 3") instead of being left as a silent blank. The per-field rules match ally-be's
 * agent-builder-field-check.util.ts; this pass sees the whole form, after every field landed.
 */

export const MIN_OPENING_LINES = 3;
export const MIN_STYLE_SAMPLES = 3;
export const MIN_FILLER_WORDS = 3;
export const MIN_STATES = 3;

export interface CompletenessLanguage {
  languageId: string;
  label: string;
}

export interface CompletenessInputs {
  /** The form's values (formMethods.getValues()). */
  values: Record<string, unknown>;
  /** The languages the roleplay is built in. */
  languages: CompletenessLanguage[];
  /** The language whose opening lines sit in `openingStatements` (the others are per language). */
  primaryLanguageId?: string | number | null;
  /** States were generated (a state-aware main prompt). */
  expectStates: boolean;
  /** The approved plan's opening line is the only opening dialogue, by design. */
  approvedOpening: boolean;
  /** The Assessment Designer ran: the rubric needs a should-do and a should-not-do behaviour. */
  expectScoring?: boolean;
  /** The timer was set from the plan's length: it must be on with a value. */
  expectTimer?: boolean;
}

const plain = (value: unknown): string =>
  typeof value === "string"
    ? value
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

const lineCount = (value: unknown): number => {
  if (Array.isArray(value)) return value.filter(v => plain(v)).length;
  return typeof value === "string" ? value.split("\n").filter(l => l.trim()).length : 0;
};

const endsOnSentence = (text: string): boolean => /[.!?…]["'”’)\]]*$/.test(text.trim());

/**
 * A list's last item needs no full stop: the role instruction ends with the approved plan's
 * moments as a list ("- stay with him"), and a trainer's text may end with one too.
 */
const endsOnListItem = (raw: unknown): boolean => {
  if (typeof raw !== "string") return false;
  if (/<\/li>\s*<\/[ou]l>\s*$/i.test(raw.trim())) return true;
  const lines = raw.split("\n").filter(l => l.trim());
  return /^\s*([-•*]|\d+[.)])\s+\S/.test(lines[lines.length - 1] ?? "");
};

const perLanguage = (value: unknown, languageId: string): unknown =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)[languageId]
    : undefined;

/** What is missing or incomplete, one line each; empty when the roleplay is complete. */
export const roleplayCompletenessProblems = ({
  values,
  languages,
  primaryLanguageId,
  expectStates,
  approvedOpening,
  expectScoring = false,
  expectTimer = false,
}: CompletenessInputs): string[] => {
  const problems: string[] = [];
  const text = (key: string, label: string, sentence: boolean) => {
    const value = plain(values[key]);
    if (!value) problems.push(`${label}: empty`);
    else if (sentence && !endsOnSentence(value) && !endsOnListItem(values[key]))
      problems.push(`${label}: ends mid-sentence`);
  };

  text(FORM_FIELD_IDS.TITLE, "Title", false);
  text(FORM_FIELD_IDS.DESCRIPTION, "Challenge description", true);
  text(FORM_FIELD_IDS.PROMPT, "Role instruction", true);
  text(FORM_FIELD_IDS.CHARACTER_PROFILE_TEXT, "Character backstory", true);

  const missingPersona = (
    [
      ["name", "name"],
      ["age", "age"],
      ["gender", "gender"],
    ] as const
  )
    .filter(([key]) => !plain(String(values[key] ?? "")))
    .map(([, label]) => label);
  if (missingPersona.length) problems.push(`Character: missing ${missingPersona.join(", ")}`);

  const knowledge = Array.isArray(values[FORM_FIELD_IDS.KNOWLEDGE_SOURCE])
    ? (values[FORM_FIELD_IDS.KNOWLEDGE_SOURCE] as { title?: string; content?: string }[]).filter(
        k => plain(k?.title) && plain(k?.content),
      )
    : [];
  if (!knowledge.length) problems.push("Knowledge sources: none");

  if (expectStates) {
    const states = Array.isArray(values[FORM_FIELD_IDS.STATES])
      ? (values[FORM_FIELD_IDS.STATES] as { name?: string; guidelines?: string }[]).filter(
          s => plain(s?.name) && plain(s?.guidelines),
        )
      : [];
    if (states.length < MIN_STATES) {
      problems.push(`States: ${states.length} of at least ${MIN_STATES}`);
    }
  }

  if (values.remindersEnabled !== false && lineCount(values[FORM_FIELD_IDS.REMINDERS]) === 0) {
    problems.push("Reminders: none");
  }

  if (expectScoring) {
    const rows = Array.isArray(values[FORM_FIELD_IDS.BEHAVIOR_INSTRUCTIONS])
      ? (values[FORM_FIELD_IDS.BEHAVIOR_INSTRUCTIONS] as {
          category?: string;
          behaviors?: unknown[];
        }[])
      : [];
    const scored = (category: string) =>
      rows.some(r => r?.category === category && (r.behaviors ?? []).length > 0);
    if (!scored("SHOULD_DO")) problems.push("Scoring: no should-do behaviour");
    if (!scored("SHOULD_NOT_DO")) problems.push("Scoring: no should-not-do behaviour");
  }

  if (
    expectTimer &&
    !(values[FORM_FIELD_IDS.TIMER_MODE] === true && plain(values[FORM_FIELD_IDS.MAX_TIME_VALUE]))
  ) {
    problems.push("Timer: not set");
  }

  const voices = (values.languageVoices ?? {}) as Record<string, unknown>;
  const primary = primaryLanguageId == null ? null : String(primaryLanguageId);
  const minOpening = approvedOpening ? 1 : MIN_OPENING_LINES;
  for (const { languageId, label } of languages) {
    if (!plain(String(voices[languageId] ?? ""))) problems.push(`Voice (${label}): none`);
    const opening =
      languageId === primary
        ? values[FORM_FIELD_IDS.OPENING_STATEMENTS]
        : perLanguage(values.translationOpeningStatements, languageId);
    const openings = lineCount(opening);
    if (openings < minOpening) {
      problems.push(`Opening dialogues (${label}): ${openings} of ${minOpening}`);
    }
    const samples = lineCount(
      perLanguage(values[FORM_FIELD_IDS.LINGUISTIC_STYLE_SAMPLES], languageId),
    );
    if (samples < MIN_STYLE_SAMPLES) {
      problems.push(`Style samples (${label}): ${samples} of ${MIN_STYLE_SAMPLES}`);
    }
    if (values.fillerEnabled !== false) {
      const fillers = lineCount(perLanguage(values[ALLOWED_FILLER_WORDS_FIELD], languageId));
      if (fillers < MIN_FILLER_WORDS) {
        problems.push(`Filler words (${label}): ${fillers} of ${MIN_FILLER_WORDS}`);
      }
    }
  }
  return problems;
};

import type { AssistantConfigField } from "@types";

import { TE1_COPY } from "./te1/copy";

/** How the form edits a setting, from its value and the registry's hint. */
export type FieldKind = "text" | "long" | "lines" | "choice" | "toggle" | "json";

/** Settings people write sentences into. */
const LONG = new Set([
  "introduction",
  "instructions",
  "declineText",
  "ownerNotes",
  "purposeNote",
  "disclaimer",
  "crisisText",
  "humanContact",
  "archivedMessage",
  "busyText",
  "unknownNumberText",
  "unsupportedMediaText",
]);

export const kindOf = (field: AssistantConfigField): FieldKind => {
  const { value, hint } = field;
  if (hint && hint.includes(" | ")) return "choice";
  if (typeof value === "boolean") return "toggle";
  if (Array.isArray(value) || hint?.startsWith("array")) {
    const items = Array.isArray(value) ? value : [];
    return items.every(v => typeof v === "string") ? "lines" : "json";
  }
  if ((value && typeof value === "object") || hint?.startsWith("{")) return "json";
  if (LONG.has(field.name)) return "long";
  return "text";
};

export const choicesOf = (field: AssistantConfigField): string[] =>
  (field.hint ?? "")
    .split(" | ")
    .map(s => s.trim())
    .filter(Boolean);

/** The value as the form's text box shows it. */
export const toText = (kind: FieldKind, value: unknown): string => {
  if (value === null || value === undefined) return "";
  switch (kind) {
    case "lines":
      return Array.isArray(value) ? value.map(String).join("\n") : String(value);
    case "json":
      return JSON.stringify(value, null, 2);
    case "toggle":
      return value ? "true" : "false";
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
};

export class InvalidFieldText extends Error {}

/** The text box back to a value; throws `InvalidFieldText` for JSON that does not parse. */
export const fromText = (kind: FieldKind, text: string): unknown => {
  switch (kind) {
    case "lines":
      return text
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);
    case "json": {
      if (!text.trim()) return null;
      try {
        return JSON.parse(text);
      } catch {
        throw new InvalidFieldText();
      }
    }
    case "toggle":
      return text === "true";
    default:
      return text;
  }
};

/** A short, readable value for History rows and toasts. */
export const showValue = (value: unknown, empty = "—"): string => {
  if (value === null || value === undefined || value === "") return empty;
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every(v => typeof v === "string")) {
    return value.join(" · ") || empty;
  }
  return JSON.stringify(value);
};

/**
 * TE1 Stop 1 fix (TEXTS-TE1 §4): a choice's words, not its stored value (`documents_only` is
 * "Only its knowledge"). A choice with no words here is shown as it is stored.
 */
const CHOICE_WORDS: Readonly<Record<string, Record<string, string>>> = {
  answerMode: TE1_COPY.answers.modes,
};

export const choiceLabel = (field: string, choice: string): string =>
  CHOICE_WORDS[field]?.[choice] ?? choice;

/** One line under a choice, for the choices that have one ("Safest."). */
export const choiceHelp = (field: string, choice: string): string | null =>
  field === "answerMode" ? (TE1_COPY.answers.modeHelp[choice] ?? null) : null;

/**
 * Languages as words (English, Hindi, Hinglish), not codes (`en`, `hi`, `hi-Latn`). The form shows
 * the words; typed words go back as codes, and anything else is kept as typed.
 */
const LANGUAGE_WORDS = TE1_COPY.languages;

export const isLanguageField = (name: string) => name === "languages";

export const toLanguageWords = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(v => (typeof v === "string" ? (LANGUAGE_WORDS[v] ?? v) : v))
    : value;

export const toLanguageCodes = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(v => {
        if (typeof v !== "string") return v;
        const code = Object.keys(LANGUAGE_WORDS).find(
          k => LANGUAGE_WORDS[k].toLowerCase() === v.trim().toLowerCase(),
        );
        return code ?? v;
      })
    : value;

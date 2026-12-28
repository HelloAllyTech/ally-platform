import type { AssistantConfigField } from "@types";

import { TE1_COPY } from "./te1/copy";
import { SAFETY_PRIVACY_COPY } from "../../pages/AssistantHome/copy/safetyPrivacy";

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
  // FX15 N10: "What it is for" showed "session"; the same words the go-live step uses.
  purpose: SAFETY_PRIVACY_COPY.goLive.purposes,
  // FX20 T20-12: "Who it serves (age)" showed `includes_minors`; the words Safety and privacy uses.
  audienceAge: {
    unstated: SAFETY_PRIVACY_COPY.audience.unstated,
    adults: SAFETY_PRIVACY_COPY.audience.adults,
    includes_minors: SAFETY_PRIVACY_COPY.audience.includes_minors,
  },
  // FIX-14DEC 6 (P20): never "selected"; the same words the change receipts use (ally-be
  // change-sentence.ts KNOWLEDGE_SOURCES).
  knowledgeSource: {
    selected: "The documents chosen for it",
    organisation: "Its organisation’s documents",
  },
  // SV3-9 (E-15): "Safety setting" and "Privacy" showed `standard`. COPY: needs approval (SV3-9)
  safetyPack: {
    standard: "Standard rules",
    mental_health: "Mental health and emotional support",
    medical: "Health care",
    pharmacy: "Medicines",
    minors: "People under 18",
    legal_financial: "Money and legal matters",
    care_team_internal: "Care team",
  },
  privacyLevel: { strict: "Strict", standard: "Standard", open: "Open" },
  // SV3-29 (E-13): the Waiting list showed "invite" and "public". COPY: needs approval (SV3-29)
  accessMode: {
    invite: "Only people you invite",
    organisation: "People in your organisation",
    public: "Anyone with the link",
  },
};

/** SV3-9: the packs that also move Privacy to strict (ally-be llm/router/privacy.ts). */
const STRICT_PACKS = new Set([
  "mental_health",
  "minors",
  "medical",
  "pharmacy",
  "care_team_internal",
]);

export const choiceLabel = (field: string, choice: string): string =>
  CHOICE_WORDS[field]?.[choice] ?? choice;

/** SV3-29: a change's value as the person reads it: a choice in its words, anything else as is. */
export const showFieldValue = (field: string | null | undefined, value: unknown): string =>
  field && typeof value === "string" && CHOICE_WORDS[field]?.[value]
    ? CHOICE_WORDS[field][value]
    : showValue(value);

/** One line under a choice, for the choices that have one ("Safest."). */
export const choiceHelp = (field: string, choice: string): string | null =>
  field === "answerMode"
    ? (TE1_COPY.answers.modeHelp[choice] ?? null)
    : field === "safetyPack" && STRICT_PACKS.has(choice)
      ? // SV3-9: the pack change moved Privacy without a word. COPY: needs approval (SV3-9)
        "Also sets Privacy to Strict, unless you changed Privacy yourself."
      : null;

/**
 * Languages as words (English, Hindi, Hinglish), not codes (`en`, `hi`, `hi-Latn`). The form shows
 * the words; typed words go back as codes, and anything else is kept as typed.
 */
export const LANGUAGE_WORDS = TE1_COPY.languages;

let displayNames: Intl.DisplayNames | null | undefined;
/**
 * FIX-14DEC 6 (P20): a code outside our three by its English name ("as" → "Assamese"), so the
 * form never shows a bare code; Hinglish stays ours (the runtime says "Hindi (Latin)").
 */
export const languageWord = (code: string): string => {
  const own = LANGUAGE_WORDS[code] ?? LANGUAGE_WORDS[code.replace(/-latn$/i, "-Latn")];
  if (own) return own;
  if (displayNames === undefined) {
    try {
      displayNames = new Intl.DisplayNames(["en"], { type: "language" });
    } catch {
      displayNames = null;
    }
  }
  try {
    return displayNames?.of(code) ?? code;
  } catch {
    return code;
  }
};

export const isLanguageField = (name: string) => name === "languages";

export const toLanguageWords = (value: unknown): unknown =>
  Array.isArray(value) ? value.map(v => (typeof v === "string" ? languageWord(v) : v)) : value;

/** "Assamese" back to "as": the codes the form showed by name (FIX-14DEC 6), and only those. */
const NAMED_CODES = ["as", "bn", "gu", "kn", "ml", "mr", "or", "pa", "ta", "te", "ur", "ne"];
const languageCodeOf = (word: string): string | undefined =>
  NAMED_CODES.find(code => languageWord(code).toLowerCase() === word.trim().toLowerCase());

export const toLanguageCodes = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(v => {
        if (typeof v !== "string") return v;
        const code = Object.keys(LANGUAGE_WORDS).find(
          k => LANGUAGE_WORDS[k].toLowerCase() === v.trim().toLowerCase(),
        );
        return code ?? languageCodeOf(v) ?? v;
      })
    : value;

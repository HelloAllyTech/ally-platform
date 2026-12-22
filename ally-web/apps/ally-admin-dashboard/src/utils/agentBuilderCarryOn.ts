/**
 * What the roleplay agent offers to do next for a roleplay that is already built (one turned from
 * a Lab roleplay, or built on the form): rule-based, from the form as it is now, so it costs
 * nothing to show. Each suggestion is one click; the agent then writes only that.
 */

export interface CarryOnVoice {
  id: string;
  name?: string;
  gender?: string | null;
}
export interface CarryOnLanguage {
  language_id: number;
  value: string;
  label: string;
  voices?: CarryOnVoice[];
}

export type CarryOnSuggestion =
  | { kind: "language"; key: string; languageId: string; label: string; voice: CarryOnVoice }
  | { kind: "styleSamples"; key: string; languageIds: string[] }
  | { kind: "fillers"; key: string; languageIds: string[] }
  | { kind: "reminders"; key: string }
  | { kind: "warnings"; key: string }
  /** `withEvents`: also map the designed scoring events (only when the roleplay has none yet). */
  | { kind: "assessment"; key: string; withEvents: boolean }
  | { kind: "cover"; key: string }
  | { kind: "openingLines"; key: string }
  | { kind: "backstory"; key: string }
  | { kind: "details"; key: string };

/** Offered first: the app's own languages, then the rest of India's. */
const LANGUAGE_ORDER = ["hi", "mr", "ta", "kn", "bn", "te", "gu", "ml", "pa", "or"];
const MAX_LANGUAGES = 4;
const MIN_OPENING_LINES = 3;
/** A backstory shorter than this is a line, not a backstory. */
const SHORT_BACKSTORY = 300;

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const lines = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : text(value)
        .split("\n")
        .map(line => line.trim())
        .filter(Boolean);

const base = (code: string) => code.toLowerCase().split("-")[0];

/**
 * The language's voice for this character. A male or female client gets a voice of that gender
 * or none (a woman answering in a man's voice is noticed only on listening back). Any other
 * gender, or none, gets a voice with no gender recorded, then any voice: the catalog records only
 * male and female, as the backend's own pick (lab-convert-mapping) does.
 */
/** The Unicode script each voiced language is written in. */
const SCRIPTS: Record<string, string> = {
  en: "Latin",
  hi: "Devanagari",
  mr: "Devanagari",
  ne: "Devanagari",
  bn: "Bengali",
  as: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  ml: "Malayalam",
  gu: "Gujarati",
  pa: "Gurmukhi",
  or: "Oriya",
};

/** The script a language code is written in ("bn-IN" -> "Bengali"), if known. */
export const scriptOf = (code: string | undefined): string | undefined =>
  code ? SCRIPTS[base(code)] : undefined;

/** How the script is named to a person or a model. */
export const scriptName = (script: string) => (script === "Oriya" ? "Odia" : script);

/**
 * Whether a line is written in the script. With `englishWords`, English words in Latin letters
 * may be mixed in (sample lines), but at least half the words must be in the script; without it
 * (fillers, spoken as they are) every letter must be. Words, not letters, are weighed: an Indian
 * script spells many vowels as marks, which are not letters.
 */
export const writtenIn = (line: string, script: string, englishWords = false): boolean => {
  const own = new RegExp(`^\\p{Script=${script}}+$`, "u");
  const words = (line.match(/\p{L}[\p{L}\p{M}]*/gu) ?? []).map(word => word.replace(/\p{M}/gu, ""));
  if (!words.length) return false;
  const native = words.filter(word => own.test(word)).length;
  if (!englishWords || script === "Latin") return native === words.length;
  const latin = words.filter(word => /^\p{Script=Latin}+$/u.test(word)).length;
  return native + latin === words.length && native >= latin;
};

export const voiceForCharacter = (
  language: CarryOnLanguage,
  gender: string,
): CarryOnVoice | undefined => {
  const voices = language.voices ?? [];
  const wanted = gender.toLowerCase();
  if (wanted === "male" || wanted === "female") {
    return voices.find(voice => voice.gender?.toLowerCase() === wanted);
  }
  return voices.find(voice => !voice.gender) ?? voices[0];
};

export const suggestCarryOn = (
  values: Record<string, unknown>,
  catalog: CarryOnLanguage[],
  /** How many scoring events the roleplay has, once loaded; unknown, scoring isn't offered. */
  scoringEvents?: number,
): { languages: CarryOnSuggestion[]; steps: CarryOnSuggestion[] } => {
  const voices = (values.languageVoices ?? {}) as Record<string, unknown>;
  const voiced = Object.entries(voices)
    .filter(([, voice]) => text(voice))
    .map(([id]) => id);
  const gender = text(values.gender);
  const spoken = new Set(
    catalog.filter(l => voiced.includes(String(l.language_id))).map(l => base(l.value)),
  );

  const languages = catalog
    .filter(l => !voiced.includes(String(l.language_id)) && !spoken.has(base(l.value)))
    .map(l => ({ language: l, rank: LANGUAGE_ORDER.indexOf(base(l.value)) }))
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .flatMap(({ language }) => {
      const voice = voiceForCharacter(language, gender);
      if (!voice) return [];
      const languageId = String(language.language_id);
      return [
        {
          kind: "language" as const,
          key: `language:${languageId}`,
          languageId,
          label: language.label,
          voice,
        },
      ];
    })
    .slice(0, MAX_LANGUAGES);

  const steps: CarryOnSuggestion[] = [];
  const samples = (values.linguisticStyleSamples ?? {}) as Record<string, unknown>;
  const needSamples = voiced.filter(id => lines(samples[id]).length === 0);
  if (needSamples.length) {
    steps.push({ kind: "styleSamples", key: "styleSamples", languageIds: needSamples });
  }
  // Thinking fillers play the instant the learner stops speaking, in each voiced language.
  const fillers = (values.allowedFillerWords ?? {}) as Record<string, unknown>;
  const needFillers = voiced.filter(id => lines(fillers[id]).length === 0);
  if (needFillers.length) {
    steps.push({ kind: "fillers", key: "fillers", languageIds: needFillers });
  }
  const opening = lines(values.openingStatements);
  if (opening.length > 0 && opening.length < MIN_OPENING_LINES) {
    steps.push({ kind: "openingLines", key: "openingLines" });
  }
  if (lines(values.reminders).length === 0) steps.push({ kind: "reminders", key: "reminders" });
  const prompt = text(values.prompt);
  if (prompt && text(values.characterProfileText).length < SHORT_BACKSTORY) {
    steps.push({ kind: "backstory", key: "backstory" });
  }
  if (prompt && (!text(values.profession) || !text(values.currentLocation))) {
    steps.push({ kind: "details", key: "details" });
  }
  // A converted roleplay never had the interview that sets these two for a new build.
  const warnings = values.triggerWarningIds;
  if (prompt && !(Array.isArray(warnings) && warnings.length > 0)) {
    steps.push({ kind: "warnings", key: "warnings" });
  }
  const competency = values.competency as { id?: unknown } | undefined;
  const competencies = values.competencies;
  const hasCompetency =
    Boolean(text(competency?.id)) || (Array.isArray(competencies) && competencies.length > 0);
  // Offered when either half of scoring is missing: no events, or no rubric to score against (a
  // roleplay can arrive with events mapped and the rubric still empty). Not before the events load.
  // The rubric table seeds one blank row (no behaviours), so only a row with a behaviour counts.
  const rubric = values.behaviorInstructions;
  const noRubric = !(
    Array.isArray(rubric) &&
    rubric.some(row => {
      const behaviors = (row as { behaviors?: unknown } | null)?.behaviors;
      return Array.isArray(behaviors) && behaviors.length > 0;
    })
  );
  if (prompt && hasCompetency && scoringEvents !== undefined && (scoringEvents === 0 || noRubric)) {
    steps.push({ kind: "assessment", key: "assessment", withEvents: scoringEvents === 0 });
  }
  // Last: the cover is drawn from the title, description and persona the steps above fill. The
  // upload field's empty value is `{}`, so only a URL counts as a cover.
  if (text(values.title) && !text(values.coverImageUrl))
    steps.push({ kind: "cover", key: "cover" });
  return { languages, steps };
};

/**
 * How a Lab roleplay's skills, languages and voice map onto Studio's own records when it is
 * turned into a normal roleplay (RoleplayLabConvertService).
 */

/**
 * The Lab's focus skills are the ENACT competencies (MS-02 is ENACT 2, and so on) under
 * shorter names. Each maps to the library competency names it may be stored as, first wins.
 */
const ENACT_COMPETENCIES: Record<string, string[]> = {
  'MS-01': ['Non-Verbal Communication'],
  'MS-02': ['Verbal Communication'],
  'MS-03': ['Explain & Promote Confidentiality'],
  'MS-04': ['Rapport Building & Self-Disclosure'],
  'MS-05': ['Exploration & Normalization of Feelings'],
  'MS-06': ['Empathy, Warmth & Genuineness'],
  'MS-07': ['Assessment of Harm & Response Planning'],
  'MS-08': [
    'Connection to Social Functioning & Impact on Life',
    'Connection to Social Functioning',
  ],
  'MS-09': ["Explore Client's Explanation for Problem"],
  'MS-10': ['Involvement of Family & Significant Others'],
  'MS-11': ['Collaborative Goal Setting'],
  'MS-12': ['Promote Realistic Hope'],
  'MS-13': ['Strengthen Coping Strategies'],
  'MS-14': ['Psychoeducation with Local Terminology'],
  'MS-15': ['Elicitation of Feedback'],
};

export const competencyNamesFor = (code: string): string[] =>
  ENACT_COMPETENCIES[(code ?? '').trim().toUpperCase()] ?? [];

/** A row of ScenarioService.getScenarioVoiceLanguagesForAdmin(true, true). */
export interface VoicedCatalogLanguage {
  language_id: number;
  value?: string;
  label: string;
  translationCode?: string;
  voices: {
    id: string;
    name: string;
    provider?: string;
    gender?: string | null;
  }[];
}

/**
 * The catalog language for a Lab language code (`en`, `hi`): its Indian variant first (`en-IN`),
 * since the Lab's characters are Indian callers, else any language with that code.
 */
export const catalogLanguageFor = (
  code: string,
  catalog: VoicedCatalogLanguage[],
): VoicedCatalogLanguage | undefined => {
  const base = (code ?? '').split('-')[0].trim().toLowerCase();
  if (!base) return undefined;
  const codeOf = (l: VoicedCatalogLanguage) =>
    (l.translationCode || (l.value ?? '').split('-')[0]).trim().toLowerCase();
  const matches = catalog.filter(
    (l) => codeOf(l) === base && (l.voices ?? []).length,
  );
  return (
    matches.find((l) => (l.value ?? '').toLowerCase() === `${base}-in`) ??
    matches.find((l) => /india/i.test(l.label ?? '')) ??
    matches[0]
  );
};

/**
 * A voice per language, `{ languageId: voiceId }`: the voice staff chose in the Lab where it
 * belongs to that language, else the language's best voice for the character's gender (a match,
 * then an unrecorded gender, then any; a stable order so a retry picks the same voice). A
 * language with no active voice is left out.
 */
export const pickLanguageVoices = (
  languages: string[],
  catalog: VoicedCatalogLanguage[],
  gender: string | undefined,
  chosenVoiceId: string | null,
): Record<string, string> => {
  const wanted = (gender ?? '').trim().toLowerCase();
  const rank = (actual?: string | null) => {
    if (!wanted) return 0;
    const g = (actual ?? '').trim().toLowerCase();
    if (g === wanted) return 0;
    return g ? 2 : 1;
  };
  const out: Record<string, string> = {};
  for (const code of languages ?? []) {
    const language = catalogLanguageFor(code, catalog);
    if (!language) continue;
    const key = String(language.language_id);
    if (out[key]) continue;
    const voices = (language.voices ?? []).filter((v) => v?.id);
    const chosen = chosenVoiceId
      ? voices.find((v) => v.id === chosenVoiceId)
      : undefined;
    const best =
      chosen ??
      [...voices].sort(
        (a, b) =>
          rank(a.gender) - rank(b.gender) ||
          (a.name ?? '').localeCompare(b.name ?? '') ||
          a.id.localeCompare(b.id),
      )[0];
    if (best) out[key] = best.id;
  }
  return out;
};

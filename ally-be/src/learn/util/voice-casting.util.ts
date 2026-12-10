/**
 * Roleplay Pilot phase 2, the casting rule: a voice must match the character's gender. Per
 * language, the candidates are the voices of that gender; if the language has none, the voices
 * with no recorded gender; only if it has neither, every voice (the wizard then labels the
 * mismatch). The casting prompt only ever sees this narrowed list, so it cannot pick across.
 */
export function voicesMatchingGender<L extends { voices?: object[] | null }>(
  catalog: L[],
  gender?: string | null,
): L[] {
  const wanted = String(gender ?? '')
    .trim()
    .toLowerCase();
  if (!wanted) return catalog;
  // The catalog's voices carry gender from their config (not in the voice type).
  const genderOf = (voice: object) =>
    String((voice as { gender?: string | null }).gender ?? '')
      .trim()
      .toLowerCase();
  return catalog.map((lang) => {
    const voices = lang.voices ?? [];
    const same = voices.filter((voice) => genderOf(voice) === wanted);
    const unknown = voices.filter((voice) => !genderOf(voice));
    const narrowed = same.length ? same : unknown.length ? unknown : voices;
    return { ...lang, voices: narrowed };
  });
}

/**
 * RX1 C1: what must never reach an owner's screen from the copilot. Machine forms each writer used
 * to pass straight through: JSON on change cards, ids, the validator's regular expression, the
 * model's transcript of an answer, and tool names. Tests run every visible string through this; a
 * mirror lives in the web app (`utils/ownerLeak.ts`).
 */
const LEAKS: readonly [string, RegExp][] = [
  ['json', /[[{]\s*"/],
  ['id', /\bea_[0-9a-f]{8}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-/],
  ['validator', /\/\^.*\$\/|regular expression/],
  ['transcript', /selected ids:|answers question|typed while question/],
];

/** The kind of machine text `text` holds, or null when it reads as plain words. */
export function visibleLeak(
  text: string | null | undefined,
  toolNames: readonly string[] = [],
): string | null {
  if (!text) return null;
  for (const [kind, pattern] of LEAKS) {
    if (pattern.test(text)) return kind;
  }
  const tool = toolNames.find(
    (name) => name.includes('_') && new RegExp(`\\b${name}\\b`).test(text),
  );
  return tool ? `tool:${tool}` : null;
}

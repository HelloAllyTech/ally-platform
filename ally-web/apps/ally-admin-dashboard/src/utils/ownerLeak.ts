/**
 * RX1 C1: machine text that must never reach an owner's screen from the copilot: JSON, ids, the
 * validator's regular expression, the model's transcript of an answer, and tool names. Mirrors
 * ally-be `assistant-copilot/util/owner-leak.ts`; tests run visible text through it.
 */
const LEAKS: readonly [string, RegExp][] = [
  ["json", /[[{]\s*"/],
  ["id", /\bea_[0-9a-f]{8}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-/],
  ["validator", /\/\^.*\$\/|regular expression/],
  ["transcript", /selected ids:|answers question/],
  ["tool", /\b[a-z]+_[a-z]+(?:_[a-z]+)*\b/],
];

/** The kind of machine text `text` holds, or null when it reads as plain words. */
export const visibleLeak = (text: string | null | undefined): string | null => {
  if (!text) return null;
  for (const [kind, pattern] of LEAKS) {
    if (pattern.test(text)) return kind;
  }
  return null;
};

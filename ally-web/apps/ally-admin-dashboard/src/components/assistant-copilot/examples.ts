import { createContext } from "react";

/**
 * FIX-14DEC (UI16): the copilot's example asks were the same four for every bot ("Add our
 * opening hours" on a bot that has them, or on a workshops bot). The screen around the copilot
 * can give its own, built from what the bot still needs; without one the panel keeps the four.
 */
export const CopilotExamplesContext = createContext<readonly string[] | null>(null);

/** Checklist steps the copilot can do from a sentence; the others are done on their screens. */
const COPILOT_STEPS = new Set(["name", "answers", "sources", "learned", "lists", "safety"]);

/**
 * The example asks for a bot: "What should I do next?", the next step it still needs when the
 * copilot can do it (its checklist action, e.g. "Replace the samples"), else the greeting, and
 * "Why did it answer that?". `base` is the panel's four, in their order.
 */
export function copilotExamples(
  next: string | null | undefined,
  actions: Readonly<Record<string, string>>,
  base: readonly string[],
): string[] {
  const [whatNext, greeting, , why] = base;
  const step = next && COPILOT_STEPS.has(next) ? actions[next] : undefined;
  return [whatNext, step ?? greeting, why].filter((t): t is string => Boolean(t));
}

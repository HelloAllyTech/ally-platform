/**
 * The good bot copilot's prompts whose dashboard edits go live only after the copilot evaluation
 * set passes (Good Bots plan, phase 2), following Builder's `prompt_gate` rule.
 *
 * - `assistant_copilot_system`: the copilot's own instructions, and the row its model comes from,
 *   so a model change is gated too.
 * - `assistant_copilot_interview`: the first-time interview, appended to the system prompt while
 *   it runs.
 * - `assistant_copilot_researcher`: reads a bot's knowledge for the copilot. A document's hidden
 *   instructions reach the copilot through its answer, so it shapes the injection cases.
 *
 * Not gated: the history summary (it runs past 40 messages, which no case reaches) and the
 * catch-up card (it writes a card and changes no setting).
 *
 * Plain strings, no imports: the prompts module reads this file. A spec keeps the codes in step
 * with the contracts.
 */
export const COPILOT_EVAL_GATED_PROMPT_CODES: readonly string[] = [
  'assistant_copilot_system',
  'assistant_copilot_interview',
  'assistant_copilot_researcher',
];

export const isCopilotEvalGatedPrompt = (promptCode: string): boolean =>
  COPILOT_EVAL_GATED_PROMPT_CODES.includes(String(promptCode ?? ''));

/** Why a gated edit was refused, and where it goes instead. */
export const COPILOT_EVAL_GATE_REFUSAL =
  "This is one of the good bot copilot's prompts: changes to its text or model go live only " +
  'after the copilot evaluation set passes. Submit the change with POST ' +
  '/v1/assistant-copilot/eval/prompt-candidates; it is published automatically if the eval ' +
  'passes.';

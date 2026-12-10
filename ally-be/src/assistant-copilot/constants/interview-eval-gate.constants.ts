/**
 * The interview prompt's edits are eval-gated (book plan P5), following the Builder rule: a
 * dashboard edit that changes every live interview the moment it autosaves, with nothing checking
 * it, is refused with a 409.
 *
 * Since Good Bots phase 2 the copilot evaluation set is that eval: it has interview cases, and an
 * approved candidate is published through `evalApproved` the way Builder's is. The interview is
 * one of the copilot's gated prompts (`copilot-eval-gate.constants.ts`); these exports stay for
 * the callers that name the interview on its own.
 *
 * Plain strings, no imports: the prompts module reads this file.
 */
export const INTERVIEW_EVAL_GATED_PROMPT_CODES: readonly string[] = [
  'assistant_copilot_interview',
];

export const isInterviewEvalGatedPrompt = (promptCode: string): boolean =>
  INTERVIEW_EVAL_GATED_PROMPT_CODES.includes(String(promptCode ?? ''));

export const INTERVIEW_EVAL_GATE_REFUSAL =
  'This is the good bot interview prompt: its text and model go live only after the copilot ' +
  'evaluation set passes. Submit the change with POST /v1/assistant-copilot/eval/prompt-candidates; ' +
  'it is published automatically if the eval passes.';

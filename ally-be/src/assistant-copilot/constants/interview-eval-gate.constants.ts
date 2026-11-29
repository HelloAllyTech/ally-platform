/**
 * The interview prompt's edits are eval-gated (book plan P5), following the Builder rule: a
 * dashboard edit that changes every live interview the moment it autosaves, with nothing checking
 * it, is refused with a 409.
 *
 * The interview has no replay eval yet, so nothing can approve an edit here: until one exists, its
 * text changes only through the repo default (sync) or an import, which go through review. When
 * the eval lands, route an approved candidate through `evalApproved` as Builder's does.
 *
 * Plain strings, no imports: the prompts module reads this file.
 */
export const INTERVIEW_EVAL_GATED_PROMPT_CODES: readonly string[] = [
  'assistant_copilot_interview',
];

export const isInterviewEvalGatedPrompt = (promptCode: string): boolean =>
  INTERVIEW_EVAL_GATED_PROMPT_CODES.includes(String(promptCode ?? ''));

export const INTERVIEW_EVAL_GATE_REFUSAL =
  'This is the assistant interview prompt: its text goes live only after an eval passes, and the ' +
  'interview has no eval yet. Change the default in ally-be src/prompts/assistant_copilot/' +
  'interview.txt through a reviewed change; it reaches the Skills Store by sync.';

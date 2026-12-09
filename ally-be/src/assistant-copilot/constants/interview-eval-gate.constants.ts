/**
 * The interview prompt's edits are eval-gated (book plan P5), and since Good Bots phase 2 the
 * copilot's main prompt's are too, following the Builder rule: a dashboard edit that changes every
 * live interview or copilot turn the moment it autosaves, with nothing checking it, is refused with
 * a 409.
 *
 * Nothing can approve an edit here yet: until a passing eval run can, their text changes only
 * through the repo default (sync) or an import, which go through review. When it can, route an
 * approved candidate through `evalApproved` as Builder's does.
 *
 * Plain strings, no imports: the prompts module reads this file.
 */
export const INTERVIEW_EVAL_GATED_PROMPT_CODES: readonly string[] = [
  'assistant_copilot_interview',
  // Good Bots phase 2: the copilot's main prompt, gated the same way. The copilot evaluation set
  // (`src/assistant-copilot/evals/`) measures it; until a passing run can approve an edit, its text
  // changes only through the repo default (sync) or an import.
  'assistant_copilot_system',
];

export const isInterviewEvalGatedPrompt = (promptCode: string): boolean =>
  INTERVIEW_EVAL_GATED_PROMPT_CODES.includes(String(promptCode ?? ''));

const INTERVIEW_EVAL_GATE_REFUSAL =
  'This is the good bot interview prompt: its text goes live only after an eval passes, and the ' +
  'interview has no eval yet. Change the default in ally-be src/prompts/assistant_copilot/' +
  'interview.txt through a reviewed change; it reaches the Skills Store by sync.';

const COPILOT_EVAL_GATE_REFUSAL =
  "This is the good bot copilot's main prompt: its text goes live only after the copilot " +
  'evaluation set passes, and nothing can approve a dashboard edit yet. Change the default in ' +
  'ally-be src/prompts/assistant_copilot/system.txt through a reviewed change, with the ' +
  'evaluation set run; it reaches the Skills Store by sync.';

/** Why an edit to this gated prompt is refused. */
export const interviewEvalGateRefusal = (promptCode: string): string =>
  promptCode === 'assistant_copilot_system'
    ? COPILOT_EVAL_GATE_REFUSAL
    : INTERVIEW_EVAL_GATE_REFUSAL;

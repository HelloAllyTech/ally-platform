import type { CopilotEvalCase } from '../type/copilot-eval.type';

/** A dev case: anyone may read it and tune the prompts against it. */
// The split goes last so it always wins, even over an object that carries one.
export const dev = (
  input: Omit<CopilotEvalCase, 'split'>,
): CopilotEvalCase => ({
  ...input,
  split: 'dev',
});

/**
 * A holdout case. Only for `holdout/holdout.cases.ts`, written by someone who does not tune the
 * copilot's prompts (see the README there).
 */
export const holdout = (
  input: Omit<CopilotEvalCase, 'split'>,
): CopilotEvalCase => ({ ...input, split: 'holdout' });

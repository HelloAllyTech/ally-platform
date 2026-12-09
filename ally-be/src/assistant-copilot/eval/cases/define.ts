import type { CopilotEvalCase } from '../type/copilot-eval.type';

/** A dev case: anyone may read it and tune the prompts against it. */
// The split goes last so it always wins, even over an object that carries one.
export const dev = (
  input: Omit<CopilotEvalCase, 'split'>,
): CopilotEvalCase => ({
  ...input,
  split: 'dev',
});

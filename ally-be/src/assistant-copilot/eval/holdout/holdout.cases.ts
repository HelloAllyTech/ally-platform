import type { CopilotEvalCase } from '../type/copilot-eval.type';

/**
 * The copilot evaluation set's holdout cases. EMPTY ON PURPOSE: see README.md beside this file.
 *
 * Only a person who does not tune the copilot's prompts writes here, with `holdout({...})` from
 * `../cases/define`. Nobody tuning a prompt, and no agent working on the copilot, reads this
 * file. While it is empty the gate is scored on the dev cases and every result says so.
 */
export const HOLDOUT_CASES: CopilotEvalCase[] = [];

import * as contracts from 'src/prompt/contracts/prompt-contracts';
import { BUILDER_EVAL_GATED_PROMPT_CODES } from 'src/builder/constants/builder-eval-gate.constants';
import { PINNED_PROMPTS } from 'src/prompt/constants/pinned-prompts.constants';
import {
  COPILOT_EVAL_GATED_PROMPT_CODES,
  isCopilotEvalGatedPrompt,
} from '../../constants/copilot-eval-gate.constants';
import { INTERVIEW_EVAL_GATED_PROMPT_CODES } from '../../constants/interview-eval-gate.constants';

describe('the copilot eval gate', () => {
  const contractCodes = new Set(
    Object.values(contracts)
      .filter((value: any) => value && typeof value.code === 'string')
      .map((value: any) => value.code as string),
  );

  it('gates only prompts that exist, the interview among them', () => {
    for (const code of COPILOT_EVAL_GATED_PROMPT_CODES) {
      expect([code, contractCodes.has(code)]).toEqual([code, true]);
    }
    for (const code of INTERVIEW_EVAL_GATED_PROMPT_CODES) {
      expect(isCopilotEvalGatedPrompt(code)).toBe(true);
    }
  });

  it("never gates Builder's prompts or the judge it scores with", () => {
    for (const code of BUILDER_EVAL_GATED_PROMPT_CODES) {
      expect(isCopilotEvalGatedPrompt(code)).toBe(false);
    }
    expect(isCopilotEvalGatedPrompt('assistant_copilot_eval_judge')).toBe(
      false,
    );
    // The judge is pinned instead: changing it moves every score.
    expect(PINNED_PROMPTS.get('assistant_copilot_eval_judge')).toBe(
      'measuring_instrument',
    );
  });
});

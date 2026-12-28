import { changeWords, valueWords } from '../history/change-sentence';
import { approvedValue } from '../service/assistant-copilot-confirm.service';
import { patchRecipe } from '../../llm/router/recipe/recipe-patch';

// FX17 F3 (T16-1): a recipe card shows the real before and after, and Approve writes only what
// the card changed onto what is staged now.

describe('FX17 F3 recipe card', () => {
  const before = {
    parts: {
      knowledge: { model: 'openai/gpt-5.4-mini' },
      'procedures:session': { steps: 3 },
    },
  };
  const after = {
    parts: {
      knowledge: { model: 'anthropic/claude-sonnet-5.5', when: 'hard' },
      'procedures:session': { steps: 3 },
    },
  };

  it('says only the part that changed, never "Details in History"', () => {
    expect(changeWords('recipe', before, after)).toEqual({
      before: 'Knowledge: openai/gpt-5.4-mini',
      after: 'Knowledge: anthropic/claude-sonnet-5.5, only for hard questions',
    });
    expect(valueWords('recipe', before)).not.toContain('Details in History');
    expect(valueWords('recipe', before)).toContain(
      "The session: the bot's default model, up to 3 steps",
    );
  });

  it('Approve keeps a change staged after the card was shown', () => {
    const stagedSince = {
      parts: { ...before.parts, memory: { steps: 2 } },
    };
    expect(
      patchRecipe(stagedSince, approvedValue('recipe', before, after)).parts,
    ).toEqual({ ...after.parts, memory: { steps: 2 } });
    expect(approvedValue('name', 'a', 'b')).toBe('b');
  });
});

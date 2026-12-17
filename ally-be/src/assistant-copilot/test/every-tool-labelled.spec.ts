import { AssistantCopilotActionsService } from '../service/assistant-copilot-actions.service';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ASSISTANT_COPILOT_TURN_VOCABULARY } from '../util/assistant-copilot-turn.util';
import {
  describeAssistantCopilotAttempt,
  isModelMistake,
} from '../util/assistant-copilot-turn.util';

/**
 * FX15 B-C3: "Failed · A step — That question isn't in this example": answer_template_question
 * had no plain label, so the owner's receipt called it "A step". Every tool the copilot can be
 * offered, in or out of the interview, has one.
 */
const present = new Proxy({}, { get: () => () => [] });

const offered = (): string[] => {
  const actions = new (AssistantCopilotActionsService as unknown as new (
    ...args: unknown[]
  ) => AssistantCopilotActionsService)(
    ...Array.from({ length: 20 }, () => present),
  );
  const deps = Array.from({ length: 20 }, () => present);
  const tools = new (AssistantCopilotToolsService as unknown as new (
    ...args: unknown[]
  ) => AssistantCopilotToolsService)(...deps);
  Object.assign(tools as object, { actions });
  const names = new Set<string>();
  for (const interview of [false, true]) {
    for (const book of [false, true]) {
      tools.definitions({ interview, book }).forEach((d) => names.add(d.name));
    }
  }
  // The turn's ending is never a step on the receipt.
  names.delete(ASSISTANT_COPILOT_TURN_VOCABULARY.closingTool);
  return [...names];
};

describe('every copilot tool has a plain label (FX15 B-C3)', () => {
  const names = offered();

  it('sees the interview and list tools', () => {
    expect(names).toEqual(
      expect.arrayContaining(['answer_template_question', 'set_list']),
    );
  });

  it.each(names)('%s', (name) => {
    expect(describeAssistantCopilotAttempt(name, {})).not.toBe('A step');
  });
});

describe('a model naming something that is not there is never a failure line (FX15 B-C3)', () => {
  it.each([
    'unknown_question',
    'unknown_list',
    'unknown_tool',
    'not_a_name',
    'nothing_to_change',
  ])('%s', (code) => expect(isModelMistake(code)).toBe(true));
  it('a real failure stays', () => {
    expect(isModelMistake('invalid_value')).toBe(false);
    expect(isModelMistake('locked')).toBe(false);
  });
});

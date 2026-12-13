import { buildAgentTurnReceipt } from '../../llm-agent/runtime/agent-turn-receipt.util';
import {
  ASSISTANT_COPILOT_RECEIPT_VOCABULARY,
  describeAssistantCopilotAttempt,
} from '../util/assistant-copilot-turn.util';
import { visibleLeak } from '../util/owner-leak';

/** RX1 C1 (path B): a failed step on the receipt is said for the owner, never the model's text. */
const receiptOf = (
  calls: {
    name: string;
    input?: Record<string, any>;
    result: Record<string, any>;
  }[],
) =>
  buildAgentTurnReceipt({
    calls: calls.map((c) => ({ input: {}, ...c })),
    vocabulary: ASSISTANT_COPILOT_RECEIPT_VOCABULARY,
    changed: [],
  });

describe('the receipt says failures for the owner (RX1 C1)', () => {
  it('leaves off a step the model got wrong and was sent back for', () => {
    const receipt = receiptOf([
      {
        name: 'mark_answered',
        input: { topic: 'knowledge' },
        result: {
          ok: false,
          error: 'not_answered',
          message:
            '"Something it knows" has no saved value yet. Save the author\'s answer with change_setting first.',
        },
      },
    ]);
    expect(receipt.failed).toEqual([]);
  });

  it('never shows the validator text or a tool name', () => {
    const receipt = receiptOf([
      {
        name: 'change_setting',
        input: { field: 'languages', value: ['en', 'hinglish'] },
        result: {
          ok: false,
          error: 'invalid_draft',
          message:
            'each value in languages must match /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/ regular expression',
        },
      },
      {
        name: 'set_exact_answer',
        input: { action: 'change' },
        result: {
          ok: false,
          error: 'by_hand',
          message:
            'Deleting an exact answer is done by hand, in Knowledge → Exact answers. Offer open_screen.',
        },
      },
    ]);
    expect(receipt.failed).toHaveLength(2);
    for (const line of receipt.failed) {
      expect(visibleLeak(line)).toBeNull();
      expect(line).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
    }
    expect(receipt.failed[0]).toBe(
      'Change languages — It couldn’t use that value.',
    );
  });

  it('keeps a reason that was written for the owner', () => {
    const receipt = receiptOf([
      {
        name: 'change_setting',
        input: { field: 'model' },
        result: { ok: false, error: 'set_by_ally', message: 'Set by Ally.' },
      },
    ]);
    expect(receipt.failed).toEqual(['Change ai model — Set by Ally.']);
  });

  it('names every step in words, never by its tool name', () => {
    expect(describeAssistantCopilotAttempt('mark_answered', {})).toBe(
      'Mark a question answered',
    );
    expect(describeAssistantCopilotAttempt('some_new_tool', {})).toBe('A step');
  });
});

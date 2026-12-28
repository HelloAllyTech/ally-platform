import { copilotToolCalls } from '../copilot-relay.service';

// SV3-36 (E-36): a Copilot reply keeps what its run did.
describe('SV3-36 copilotToolCalls', () => {
  it('lists looks, changes and cards by name, never values', () => {
    const calls = copilotToolCalls({
      outward: [
        { text_id: 'a', source: 'unanswered_questions' },
        { text_id: 'b', source: 'unanswered_questions' },
        { text_id: 'c' },
      ],
      receipts: [
        {
          receipt_id: 'r1',
          step_id: 's1',
          state: 'waiting',
          diff: [{ field: 'name', label: 'Name', before: 'A', after: 'B' }],
        },
      ],
      cards: [{ confirmation_id: 'c1', step_id: 's2' }],
    });
    expect(calls).toEqual([
      { kind: 'look', source: 'unanswered_questions' },
      { kind: 'change', step_id: 's1', state: 'waiting', fields: ['name'] },
      { kind: 'card', step_id: 's2', confirmation_id: 'c1' },
    ]);
    expect(JSON.stringify(calls)).not.toContain('"B"');
  });

  it('is empty for a run that only spoke', () => {
    expect(
      copilotToolCalls({
        outward: [{ text_id: 'x' }],
        receipts: [],
        cards: [],
      }),
    ).toEqual([]);
  });
});

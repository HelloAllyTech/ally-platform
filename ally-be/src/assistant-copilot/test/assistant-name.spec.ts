import { assistantNameOf } from '../service/assistant-copilot-orchestrator.service';

describe('assistantNameOf (OX1 P1, {{assistant_name}})', () => {
  it('uses the assistant name, then the good bot name, then a plain fallback', () => {
    expect(
      assistantNameOf({
        name: 'Sunrise Mind',
        persona: { displayName: 'Asha' },
      }),
    ).toBe('Asha');
    expect(assistantNameOf({ name: 'Sunrise Mind', persona: {} })).toBe(
      'Sunrise Mind',
    );
    expect(assistantNameOf(null)).toBe('this good bot');
  });
});

import type { CopilotCoreDeps } from '../copilot-deps';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import { SAFETY_SCREEN_TOOLS } from '../screen-tools/safety-tools';

/** S-169: the safety pack card names the pack once ("safety safety pack" before). */
describe('set_safety_pack card label (S-169)', () => {
  const PACKS = [
    { id: 'standard', name: 'Facts only', strength: 0 },
    { id: 'mental_health', name: 'Mental health safety', strength: 2 },
  ];
  const deps = {
    safety: {
      packs: () => PACKS,
      pack: async () => ({ id: 'standard', name: 'Facts only', strength: 0 }),
    },
  } as unknown as CopilotCoreDeps;
  const claims = { chatbotId: 'b1', userId: 1 } as unknown as CopilotRunClaims;
  const tool = SAFETY_SCREEN_TOOLS.find((t) => t.name === 'set_safety_pack')!;

  it('says the pack name once, with no doubled "safety"', async () => {
    const card = (await tool.propose(deps, claims, {
      value: 'mental_health',
    })) as { label: string; after: string[] };
    expect(card.label).toBe('Use Mental health safety, a stricter safety pack');
    expect(card.label).not.toMatch(/safety safety/i);
    expect(card.after).toEqual(['Mental health safety']);
  });
});

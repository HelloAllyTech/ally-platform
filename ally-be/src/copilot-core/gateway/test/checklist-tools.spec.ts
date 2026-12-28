import { CopilotEvalChecklist } from 'src/assistant-copilot/eval/sandbox/copilot-eval-checklist';
import type { CopilotCoreDeps } from '../copilot-deps';
import { SCREEN_TOOLS } from '../screen-tools/screen-cards';

/** AF2 step 4: mark_checklist ticks one of the owner's two items, on a card; a tick stays. */
describe('AF2 mark_checklist', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const deps = (seed = {}) =>
    ({
      checklist: new CopilotEvalChecklist(seed, () => undefined),
    }) as unknown as CopilotCoreDeps;
  const tool = SCREEN_TOOLS.mark_checklist;

  it('proposes the tick, writes it and reads it back', async () => {
    const d = deps();
    const card = (await tool.propose(d, claims, { value: 'shared' })) as any;
    expect(card).toMatchObject({ before: false, after: true });
    await tool.write(d, claims, card.plan);
    expect((await tool.read(d, claims, card.plan)).shown).toBe(true);
  });

  it('refuses anything else, and a tick already there', async () => {
    expect(
      await tool.propose(deps(), claims, { value: 'tested' }),
    ).toHaveProperty('refused');
    expect(
      await tool.propose(deps({ learnedChecked: true }), claims, {
        value: 'learned',
      }),
    ).toMatchObject({ code: 'unchanged' });
  });
});

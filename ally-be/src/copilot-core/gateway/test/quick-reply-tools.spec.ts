import { CopilotEvalQuickReplies } from 'src/assistant-copilot/eval/sandbox/copilot-eval-quick-replies';
import type { CopilotCoreDeps, CopilotQuickReply } from '../copilot-deps';
import { SCREEN_TOOLS } from '../screen-tools/screen-cards';

/** AF2 step 4: set_quick_replies changes the bot's own replies only, on a card with an Undo. */
describe('AF2 set_quick_replies', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const reply = (over: Partial<CopilotQuickReply>): CopilotQuickReply => ({
    id: 'r1',
    name: 'Fees',
    patterns: ['fees'],
    responseText: 'Sessions are free.',
    active: true,
    required: false,
    state: 'own',
    locked: false,
    ...over,
  });
  const seed = [
    reply({}),
    reply({
      id: 'crisis',
      name: 'Crisis',
      responseText: 'Call the helpline.',
      state: 'default',
      locked: true,
      required: true,
    }),
  ];
  const deps = () =>
    ({
      quickReplies: new CopilotEvalQuickReplies(seed, () => undefined),
    }) as unknown as CopilotCoreDeps;
  const tool = SCREEN_TOOLS.set_quick_replies;

  it('adds a reply, reads it back, and its Undo removes it', async () => {
    const d = deps();
    const card = (await tool.propose(d, claims, {
      op: 'add',
      name: 'Hours',
      text: 'We answer 9 to 5.',
      value: 'hours, timing',
    })) as any;
    expect(card.after).toContain('Hours: We answer 9 to 5.');
    expect(card.inverse).toEqual({
      tool: 'set_quick_replies',
      args: { op: 'remove', name: 'Hours' },
    });
    await tool.write(d, claims, card.plan);
    expect((await tool.read(d, claims, card.plan)).shown).toEqual(card.after);
  });

  it('switches its own reply off, and never touches one of Ally’s', async () => {
    const d = deps();
    const off = (await tool.propose(d, claims, {
      op: 'off',
      name: 'fees',
    })) as any;
    expect(off.after).toEqual(['Fees: Sessions are free. (off)']);
    for (const op of ['edit', 'off', 'remove'])
      expect(
        await tool.propose(d, claims, { op, name: 'Crisis', text: 'x' }),
      ).toMatchObject({ code: 'refused' });
  });
});

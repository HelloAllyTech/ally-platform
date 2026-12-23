import { CopilotEvalSources } from 'src/assistant-copilot/eval/sandbox/copilot-eval-sources';
import type { CopilotEvalBot } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import type { CopilotCoreDeps } from '../copilot-deps';
import { SCREEN_TOOLS } from '../screen-tools/screen-cards';

/** AF2 step 4: add_source, remove_source and reread_source, on a made-up bot's sources. */
describe('AF2 source tools', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const deps = () => {
    const bot = {
      knowledge: [
        {
          id: 'fees',
          title: 'Fees and timings',
          kind: 'document',
          passages: [],
        },
        { id: 'home', title: 'Our home page', kind: 'website', passages: [] },
        { id: 'typed-by-hand', title: 'Typed by hand', passages: [] },
      ],
    } as unknown as CopilotEvalBot;
    return {
      sources: new CopilotEvalSources(bot, () => undefined),
    } as unknown as CopilotCoreDeps;
  };

  it('adds pasted text, reads it back, and its Undo removes it', async () => {
    const d = deps();
    const add = SCREEN_TOOLS.add_source;
    const card = (await add.propose(d, claims, {
      op: 'text',
      title: 'Holidays',
      text: 'We close on 26 January.',
    })) as any;
    expect(card.after).toContain('Holidays');
    const wrote = await add.write(d, claims, card.plan);
    expect(wrote.inverse).toMatchObject({ tool: 'remove_source' });
    expect((await add.read(d, claims, card.plan)).shown).toEqual(card.after);
  });

  it('removes a page with an Undo, and never what was typed by hand', async () => {
    const d = deps();
    const remove = SCREEN_TOOLS.remove_source;
    const card = (await remove.propose(d, claims, {
      source: 'our home page',
    })) as any;
    expect(card.after).not.toContain('Our home page');
    const wrote = await remove.write(d, claims, card.plan);
    expect(wrote.inverse).toMatchObject({
      tool: 'add_source',
      args: { op: 'restore' },
    });
    expect(
      await remove.propose(d, claims, { source: 'Typed by hand' }),
    ).toMatchObject({ code: 'refused' });
  });

  it('reads a page again, and refuses a page given without its address', async () => {
    const d = deps();
    const reread = SCREEN_TOOLS.reread_source;
    const card = (await reread.propose(d, claims, { source: 'home' })) as any;
    await reread.write(d, claims, card.plan);
    expect((await reread.read(d, claims, card.plan)).shown).toEqual(card.after);
    expect(
      await SCREEN_TOOLS.add_source.propose(d, claims, {
        op: 'page',
        url: 'our website',
      }),
    ).toHaveProperty('refused');
  });
});

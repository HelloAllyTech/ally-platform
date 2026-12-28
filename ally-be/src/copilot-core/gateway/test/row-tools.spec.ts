import { CopilotEvalListRows } from 'src/assistant-copilot/eval/sandbox/copilot-eval-list-rows';
import { CopilotEvalLists } from 'src/assistant-copilot/eval/sandbox/copilot-eval-lists';
import type { CopilotEvalList } from 'src/assistant-copilot/eval/type/copilot-eval.type';
import type { CopilotCoreDeps } from '../copilot-deps';
import { SCREEN_TOOLS } from '../screen-tools/screen-cards';

/** AF2 step 4: edit_list_rows changes the owner's entries only, each checked before the card. */
describe('AF2 edit_list_rows', () => {
  const claims = { chatbotId: 'bot', userId: 1 } as never;
  const LISTS: CopilotEvalList[] = [
    {
      key: 'workshops',
      name: 'Workshops',
      fields: [
        { key: 'name', label: 'Name', type: 'text', required: true },
        { key: 'starts', label: 'Starts', type: 'datetime' },
      ],
    },
  ];
  const deps = () =>
    ({
      lists: new CopilotEvalLists(LISTS, () => undefined),
      listRows: new CopilotEvalListRows(
        LISTS,
        {
          workshops: [
            { data: { name: 'Sample workshop' }, example: true },
            { data: { name: 'Exam stress' } },
            { data: { name: 'Asha booked a call' }, people: true },
          ],
        },
        () => undefined,
      ),
    }) as unknown as CopilotCoreDeps;
  const tool = SCREEN_TOOLS.edit_list_rows;

  it('adds entries by their labels, reads them back, and never shows a person’s entry', async () => {
    const d = deps();
    const card = (await tool.propose(d, claims, {
      op: 'add',
      list: 'workshops',
      rows: [{ Name: 'Sleep and study' }, { name: 'Peer support' }],
    })) as any;
    expect(card.before).toEqual(['Exam stress', 'Sample workshop']);
    expect(card.after).toEqual([
      'Exam stress',
      'Peer support',
      'Sample workshop',
      'Sleep and study',
    ]);
    const wrote = await tool.write(d, claims, card.plan);
    expect(wrote.inverse).toMatchObject({ args: { op: 'remove' } });
    expect((await tool.read(d, claims, card.plan)).shown).toEqual(card.after);
  });

  it('clears the examples with an Undo, and refuses what the list would refuse', async () => {
    const d = deps();
    const clear = (await tool.propose(d, claims, {
      op: 'clear_examples',
      list: 'Workshops',
    })) as any;
    expect(clear.after).toEqual(['Exam stress']);
    expect(clear.inverse.args).toMatchObject({ op: 'restore' });
    expect(
      await tool.propose(d, claims, {
        op: 'add',
        list: 'workshops',
        rows: [{ Starts: '2027-01-04 10:00' }],
      }),
    ).toMatchObject({ refused: 'Name is required.' });
    expect(
      await tool.propose(d, claims, {
        op: 'remove',
        list: 'workshops',
        rows: ['Asha booked a call'],
      }),
    ).toMatchObject({ code: 'gone' });
  });
});

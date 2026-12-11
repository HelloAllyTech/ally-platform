import {
  TEMPLATES,
  installedInstructions,
} from '../../../chatbot/templates/templates';
import { fieldVersion } from '../../working-copy/staged-fields';
import { PlanService } from '../plan.service';

const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;

function make({
  installed = true,
  served = true,
  instructions = installedInstructions(helpline, 'Asha Trust'),
  line = helpline.lists[0].line,
  live = false,
}: Partial<{
  installed: boolean;
  served: boolean;
  instructions: string;
  line: string;
  live: boolean;
}> = {}) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('chatbot_template_installs'))
      return installed
        ? [
            {
              template_id: 'helpline',
              template_version: null,
              setup_answers: { helpline: '+91 20 4860 2525' },
            },
          ]
        : [];
    if (sql.includes('FROM collections'))
      return [
        {
          key: 'callback_requests',
          name: 'Callback requests',
          settings: { instruction: line, from: { template: 'helpline' } },
        },
      ];
    return [];
  });
  const chatbot = { id: 'bot1', safetyPack: 'mental_health', settings: {} };
  const editField = jest.fn().mockResolvedValue(undefined);
  const setAbilities = jest.fn().mockResolvedValue(undefined);
  const svc = new PlanService(
    { query } as never,
    { assert: jest.fn().mockResolvedValue({ chatbot }) } as never,
    {
      byId: jest
        .fn()
        .mockResolvedValue(
          served ? { template: helpline, version: null } : undefined,
        ),
    } as never,
    {
      list: jest.fn().mockResolvedValue([
        {
          key: 'one_q',
          scope: { bot: true },
          def: {
            when: { id: 'when.every_reply' },
            then: [{ id: 'then.limit_questions', settings: { n: 1 } }],
          },
          hard: true,
          on: true,
          position: 0,
          mode: 'live',
        },
      ]),
    } as never,
    {
      abilitiesOf: () => ({ find: 'do_it', create: 'do_it', update: 'do_it' }),
      setAbilities,
    } as never,
    {
      forChatbot: jest.fn().mockResolvedValue({
        chatbot,
        live,
        draft: { draftConfig: { instructions, name: 'Asha Trust' } },
      }),
      editField,
    } as never,
    { get: () => undefined } as never,
  );
  return { svc, editField, setAbilities };
}

describe("TE1 Here's what I'll do", () => {
  it('reads the bot back: template, lists, answers, rules, fixed lines, aims', async () => {
    const plan = await make().svc.plan('bot1');
    expect(plan.template).toEqual({ id: 'helpline', name: helpline.name });
    expect(plan.added.lists.map((l) => l.name)).toEqual(['Callback requests']);
    expect(plan.added.answers.n).toBe(1);
    expect(plan.added.pack).toBe('Mental health safety');
    expect(plan.behaves[0]).toEqual({
      text: 'It asks one question at a time.',
      chip: 'rule',
    });
    expect(plan.behaves.filter((b) => b.chip === 'fixed')).toHaveLength(2);
    expect(plan.aims.map((a) => a.outcome)).toEqual(['callback']);
    expect(plan.not_on).toBe(true);
  });

  it('a template no longer served: gone, nothing to put back', async () => {
    const { svc } = make({ served: false });
    expect((await svc.plan('bot1')).gone).toBe(true);
    expect(await svc.putBackOptions('bot1')).toEqual({ gone: true, items: [] });
  });
});

describe('TE1 Put back to the template', () => {
  it('offers only what differs', async () => {
    expect(
      (await make().svc.putBackOptions('bot1')).items.map((i) => i.block),
    ).toEqual(['skill:callback_requests']);
    const changed = await make({
      instructions: 'Be brief.',
    }).svc.putBackOptions('bot1');
    expect(changed.items.map((i) => i.block)).toContain('instructions');
  });

  it('puts back the exact block, and Undo restores what it replaced', async () => {
    const { svc, editField, setAbilities } = make({
      instructions: 'Be brief.',
      line: 'My own line',
    });
    const out = await svc.putBack('bot1', [
      'instructions',
      'skill:callback_requests',
    ]);
    expect(editField).toHaveBeenCalledWith(
      expect.anything(),
      'instructions',
      installedInstructions(helpline, 'Asha Trust'),
      fieldVersion('Be brief.'),
    );
    expect(setAbilities).toHaveBeenCalledWith(
      'bot1',
      'callback_requests',
      {
        find: helpline.lists[0].find,
        create: helpline.lists[0].create,
        update: helpline.lists[0].update,
      },
      helpline.lists[0].line,
    );
    expect(out.done).toEqual(['Your instructions', 'Callback requests']);
    expect(out.undo).toMatchObject({
      instructions: { instructions: 'Be brief.' },
      'skill:callback_requests': { line: 'My own line' },
    });

    editField.mockClear();
    await svc.putBack('bot1', ['instructions'], out.undo as never);
    expect(editField.mock.calls[0][2]).toBe('Be brief.');
  });
});

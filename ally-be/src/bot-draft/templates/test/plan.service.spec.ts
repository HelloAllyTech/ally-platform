import {
  TEMPLATES,
  installedInstructions,
} from '../../../chatbot/templates/templates';
import { fieldVersion } from '../../working-copy/staged-fields';
import { laterLine, PlanService } from '../plan.service';

const helpline = TEMPLATES.find((t) => t.id === 'helpline')!;

function make({
  installed = true,
  served = true,
  instructions = installedInstructions(helpline, 'Asha Trust'),
  line = helpline.lists[0].line,
  live = false,
  name = 'Asha Trust',
}: Partial<{
  installed: boolean;
  served: boolean;
  instructions: string;
  line: string;
  live: boolean;
  name: string;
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
      byId: jest.fn(async (id: string) =>
        served
          ? {
              template:
                TEMPLATES.find((t) => t.id === id && id !== 'gone') ?? helpline,
              version: null,
            }
          : undefined,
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
        draft: { draftConfig: { instructions, name } },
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

  it('RX1 H6: says when a template has no rules of its own yet', () => {
    expect(laterLine('helpline')).toBe(
      "Nothing is sent on its own yet. Reminders and follow-ups come with a later update, and you'll choose them.",
    );
    expect(laterLine('workshops')).toMatch(
      /^This template has no rules of its own yet/,
    );
    // RX1 HX: Services now installs its no-eligibility-verdict check.
    expect(laterLine('services')).not.toMatch(/no rules of its own/);
    expect(laterLine('waitlist')).not.toMatch(/no rules of its own/);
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

  it('RX1 H2: no false difference after the bot is renamed', async () => {
    for (const instructions of [
      installedInstructions(helpline, '{name}'),
      // Installed before RX1, with the name it had then.
      installedInstructions(helpline, 'Asha Trust'),
    ]) {
      const { items } = await make({
        instructions,
        name: 'Umeed',
      }).svc.putBackOptions('bot1');
      expect(items.map((i) => i.block)).not.toContain('instructions');
    }
    const edited = await make({
      instructions:
        installedInstructions(helpline, 'Asha Trust') + ' Be brief.',
      name: 'Umeed',
    }).svc.putBackOptions('bot1');
    const item = edited.items.find((i) => i.block === 'instructions')!;
    // Shown with the name it has now.
    expect(item.template).toBe(installedInstructions(helpline, 'Umeed'));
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
      // RX1 H2: put back with the name left to be read when the bot replies.
      installedInstructions(helpline, '{name}'),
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

/** FIX-14DEC (UI4): a template card's "What you get", before any bot exists. */
describe('What you get, from the template alone', () => {
  it('reads the template: lists, its rules, fixed lines, checkups, pack, aims, setup questions', async () => {
    const plan = await make().svc.planForTemplate('helpline');
    expect(plan.template).toEqual({ id: 'helpline', name: helpline.name });
    // Free times and Booked sessions come only with a yes to "books": not yet.
    expect(plan.added.lists.map((l) => l.key)).toEqual(
      helpline.lists.filter((l) => !l.only_if).map((l) => l.key),
    );
    expect(plan.added.lists.map((l) => l.key)).toEqual(['callback_requests']);
    expect(plan.added.lists.every((l) => l.name && l.line)).toBe(true);
    expect(plan.added.answers).toEqual({ n: 0, names: [] });
    expect(plan.added.checkups.n).toBe(helpline.checkups.length);
    expect(plan.added.pack).toBe('Mental health safety');
    expect(plan.behaves[0]).toEqual({
      text: 'It asks one question at a time.',
      chip: 'rule',
    });
    expect(plan.behaves.filter((b) => b.chip === 'fixed')).toHaveLength(2);
    expect(plan.aims.map((a) => a.outcome)).toEqual(['callback']);
    expect(plan.asks).toEqual(helpline.setup.map((q) => q.ask));
  });

  // FX15 N10: "What it aims for: enquiry_left" on the Donors template's card.
  it.each(TEMPLATES.map((t) => [t.id]))(
    '%s: every aim is in words, never its key',
    async (id) => {
      const plan = await make().svc.planForTemplate(id);
      for (const aim of plan.aims) {
        expect(aim.text).not.toBe(aim.outcome);
        expect(aim.text).not.toMatch(/\b[a-z]+_[a-z_]+\b/);
        expect(aim.text).toContain('**Gentle:**');
      }
    },
  );

  it('a template that is not offered is not found', async () => {
    await expect(
      make({ served: false }).svc.planForTemplate('gone'),
    ).rejects.toThrow('No template');
  });

  it("a bot's own plan carries no setup questions", async () => {
    expect((await make().svc.plan('bot1')).asks).toBeUndefined();
  });
});

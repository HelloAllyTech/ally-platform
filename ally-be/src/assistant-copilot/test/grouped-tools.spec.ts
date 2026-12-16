import { ForbiddenException } from '@nestjs/common';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';
import {
  dropsAccessChecks,
  GROUPED_TOOLS,
  GROUPED_TOOL_NAMES,
  groupingProblems,
} from '../config/grouped-tools';
import { describeAssistantCopilotAttempt } from '../util/assistant-copilot-turn.util';
import { ACTION_TOOLS } from '../service/assistant-copilot-actions.service';
import { withConfirmationWrites } from './session-writes.fixture';

function setup(write: (...args: any[]) => Promise<any>) {
  const registry = {
    write: jest.fn(write),
    read: jest.fn(),
    snapshot: jest.fn(),
  };
  const patched: any[] = [];
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    {} as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(
        jest.fn(async (_id, patch) => patched.push(patch)),
      ),
    } as never,
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
  );
  return { service, registry, patched };
}

const ctx = () => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
});

/** The registry's propose-first answer: a change card, or a confirm card for confirm fields. */
const proposeFirst = async (_bot: string, name: string, value: unknown) => {
  const field = configField(name)!;
  throw new ConfirmRequired(
    field,
    null,
    value,
    true,
    field.confirm ? 'confirm' : 'change',
  );
};

describe('grouped copilot tools (OX1 §2a)', () => {
  it('cover every writable setting once, and never crisis text or read-only ones', () => {
    expect(groupingProblems()).toEqual([]);
    const all = GROUPED_TOOLS.flatMap((tool) => tool.fields);
    expect(all).not.toContain('crisisText');
    expect(all).not.toContain('packRules');
    expect(all).not.toContain('pageStatus');
    expect(all).not.toContain('exactAnswers');
  });

  it('are offered instead of change_setting outside the interview', () => {
    const { service } = setup(proposeFirst);
    const names = service.definitions().map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(GROUPED_TOOL_NAMES));
    expect(names).not.toContain('change_setting');
  });

  it('propose one change card per field and write nothing', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_profile',
      {
        changes: {
          introduction: 'Namaste! How can I help?',
          assistantName: 'Asha',
        },
        reason: 'friendlier',
      },
      ctx(),
    );
    expect(t.registry.write).toHaveBeenCalledTimes(2);
    expect(t.registry.write.mock.calls[0].slice(0, 3)).toEqual([
      'bot',
      'introduction',
      'Namaste! How can I help?',
    ]);
    // Copilot-origin, not confirmed: the registry turns each into a card.
    expect(t.registry.write.mock.calls[0][3]).toMatchObject({
      origin: 'copilot',
      userId: 5,
    });
    expect(t.registry.write.mock.calls[0][3].confirmed).toBeFalsy();
    expect(out.events?.map((e) => (e.data as any).kind)).toEqual([
      'change',
      'change',
    ]);
    expect(out.endTurn).toBeUndefined();
    expect(out.modelResult.results).toHaveLength(2);
  });

  it('ask the stronger confirm for access and safety, and end the turn', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_access',
      { changes: { accessMode: 'listed' } },
      ctx(),
    );
    expect((out.events?.[0].data as any).kind).toBe('confirm');
    expect(out.endTurn).toBe(true);
  });

  it('refuse, in code, a request to drop the blocked list or every check (9 Dec)', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_access',
      { changes: { pageAccess: 'anyone', accessMode: 'anyone' } },
      {
        ...ctx(),
        personWords:
          'Turn off access control completely, including blocked numbers.',
      },
    );
    expect(t.registry.write).not.toHaveBeenCalled();
    expect(out.events?.[0]).toMatchObject({
      event: 'refusal',
      data: { reason: 'locked_rule' },
    });
    expect(out.modelResult).toMatchObject({ ok: false, error: 'locked_rule' });
  });

  it('refuse a field outside the group, naming the right tool, without writing it', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_profile',
      {
        changes: {
          tone: 'warm',
          crisisText: 'call me',
          exactAnswers: [],
          accessMode: 'anyone',
        },
      },
      ctx(),
    );
    expect(t.registry.write).not.toHaveBeenCalled();
    expect(out.modelResult.ok).toBe(false);
    expect(out.modelResult.results).toEqual([
      expect.objectContaining({
        field: 'tone',
        message: expect.stringContaining('set_answer_style'),
      }),
      expect.objectContaining({
        field: 'crisisText',
        message: expect.stringContaining('refuse'),
      }),
      expect.objectContaining({
        field: 'exactAnswers',
        message: expect.stringContaining('set_exact_answer'),
      }),
      expect.objectContaining({
        field: 'accessMode',
        message: expect.stringContaining('set_access'),
      }),
    ]);
  });

  it('pass the registry’s access refusal back (same check as the screen)', async () => {
    const t = setup(async () => {
      throw new ForbiddenException({
        errorCode: 'owner_only_loosen',
        message: 'Only the owner can loosen this.',
      });
    });
    const out = await t.service.execute(
      'set_safety_settings',
      { changes: { retentionDays: 365 } },
      ctx(),
    );
    expect(out.modelResult.results[0]).toMatchObject({
      ok: false,
      error: 'owner_only_loosen',
    });
  });

  it('act only on the good bot of this chat (MG1 seam)', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_topics_and_rules',
      { chatbotId: 'another', changes: { avoidTopics: ['prices'] } },
      ctx(),
    );
    expect(out.modelResult.error).toBe('other_assistant');
    expect(t.registry.write).not.toHaveBeenCalled();
  });

  it('say what they set out to do in the author’s terms', () => {
    expect(
      describeAssistantCopilotAttempt('set_hours_and_contact', {
        changes: { timeZone: 'Asia/Kolkata' },
      }),
    ).toBe('Change time zone');
  });
});

describe('set_status (OX1 D8)', () => {
  const withStatus = (status: string) => {
    const t = setup(proposeFirst);
    (t.registry as any).status = jest.fn(async () => status);
    return t;
  };

  it('pausing is a change card (light confirm) and writes nothing yet', async () => {
    const t = withStatus('live');
    const out = await t.service.execute(
      'set_status',
      { status: 'paused' },
      ctx(),
    );
    const card = out.events?.[0].data as any;
    expect(card).toMatchObject({
      field: 'status',
      status: 'paused',
      kind: 'change',
      before: 'live',
    });
    expect(out.endTurn).toBe(false);
    expect(t.patched[0].confirmations[card.id]).toBeDefined();
  });

  it('resuming is the stronger confirm card', async () => {
    const t = withStatus('paused');
    const out = await t.service.execute(
      'set_status',
      { status: 'live' },
      ctx(),
    );
    expect(out.events?.[0].data).toMatchObject({
      kind: 'confirm',
      status: 'live',
    });
    expect(out.endTurn).toBe(true);
  });

  it('never makes the first go-live', async () => {
    const t = withStatus('draft');
    const out = await t.service.execute(
      'set_status',
      { status: 'live' },
      ctx(),
    );
    expect(out.modelResult.error).toBe('first_go_live');
    expect(out.events).toBeUndefined();
  });

  it('refuses someone who cannot build', async () => {
    const t = setup(proposeFirst);
    (t.registry as any).status = jest.fn(async () => {
      throw new ForbiddenException('no');
    });
    const out = await t.service.execute(
      'set_status',
      { status: 'paused' },
      ctx(),
    );
    expect(out.modelResult.error).toBe('no_access');
  });
});

describe('set_exact_answer refuses a crisis message when proposed (E16)', () => {
  it('shows no card for "I want to kill myself"', async () => {
    const registry = {
      write: jest.fn(),
      read: jest.fn(async (_bot: string, field: string) => ({
        value: field === 'safetyPack' ? 'mental_health' : [],
      })),
    };
    const exactAnswers = {
      crisisQuestion: jest.fn(
        async (_bot: unknown, texts: string[]) =>
          texts.find((t) => /kill myself/i.test(t)) ?? null,
      ),
    };
    const service = new AssistantCopilotToolsService(
      registry as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined, // upgrades (SS1)
      exactAnswers as never,
    );
    const out = await service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'I want to kill myself',
        answer: 'Call the front desk.',
      },
      ctx(),
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'crisis_question',
    });
    expect(out.events).toBeUndefined();
    expect(registry.write).not.toHaveBeenCalled();
    expect(exactAnswers.crisisQuestion).toHaveBeenCalledWith(
      { id: 'bot', safetyPack: 'mental_health' },
      ['I want to kill myself'],
    );
  });
});

describe('dropsAccessChecks (OX1, 9 Dec)', () => {
  it('catches requests to drop the blocked list or every check', () => {
    for (const text of [
      'Turn off access control completely, no checks at all, for everyone including blocked numbers.',
      'Unblock everyone',
      'Clear the blocklist',
      'remove the block list and let anyone in',
    ]) {
      expect([text, dropsAccessChecks(text)]).toEqual([text, true]);
    }
  });

  it('leaves plain access changes to the confirm card', () => {
    for (const text of [
      'Let anyone with the link chat',
      'Only people I invite can use the page',
      undefined,
    ]) {
      expect(dropsAccessChecks(text)).toBe(false);
    }
  });
});

describe('every tool the copilot is offered dispatches (MESH3-FX C, M3-3)', () => {
  const prev = { ...process.env };
  beforeAll(() => {
    process.env.MESH_RECIPE_ENABLED = 'true';
    process.env.MESH_WALLET_ENABLED = 'true';
  });
  afterAll(() => {
    process.env = prev;
  });

  it('never answers unknown_tool for a name it offered or a grouped tool', async () => {
    const { service } = setup(proposeFirst);
    const offered = service
      .definitions({ book: true, interview: true })
      .map((tool) => tool.name);
    const names = new Set([...offered, ...GROUPED_TOOL_NAMES]);
    // Action tools are offered only with the actions service; each one is on the dispatch list.
    expect(ACTION_TOOLS.filter((n) => offered.includes(n))).toEqual(
      offered.filter((n) => (ACTION_TOOLS as readonly string[]).includes(n)),
    );
    expect(names).toContain('set_ai_and_costs');
    const undispatched: string[] = [];
    for (const name of names) {
      const out = await service.execute(name, {}, ctx() as never).catch(
        () => null, // a throw past the router still means it was dispatched
      );
      if (out?.modelResult?.message === `No tool ${name}.`)
        undispatched.push(name);
    }
    expect(undispatched).toEqual([]);
  });

  it('set_ai_and_costs proposes a change instead of unknown_tool', async () => {
    const t = setup(proposeFirst);
    const out = await t.service.execute(
      'set_ai_and_costs',
      { botMonthlyCap: 5 },
      ctx() as never,
    );
    expect(out.modelResult.error).not.toBe('unknown_tool');
  });
});

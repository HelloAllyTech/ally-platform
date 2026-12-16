import {
  AssistantCopilotBeforeAfterService,
  changedExactQuestions,
  parsePick,
  parseVerdict,
} from '../service/assistant-copilot-before-after.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { withConfirmationWrites } from './session-writes.fixture';

const card = {
  id: 'c1',
  field: 'instructions',
  label: 'Instructions',
  before: 'Be brief.',
  after: 'Be brief. Saturdays we are open 9 to 6.',
  messageId: 'm1',
};

function setup(
  options: {
    reply?: (message: string, call: number) => Promise<string>;
    pick?: string;
    verdict?: string;
    live?: boolean;
  } = {},
) {
  const order: string[] = [];
  let calls = 0;
  const row = { id: 'm1', metadata: { confirmations: [{ id: 'c1' }] } };
  const kept: any[] = [];
  const chatbots = {
    test: jest.fn(async (...args: any[]) => {
      const dto = args[1];
      order.push(`ask:${dto.message}`);
      calls += 1;
      return {
        reply: options.reply
          ? await options.reply(dto.message, calls)
          : `reply ${calls}`,
      };
    }),
  };
  const llm = {
    complete: jest.fn(async (input: any) => ({
      text:
        input.task === 'assistant_copilot_change_check'
          ? (options.pick ??
            '{"pick":["q1","q9"],"new_question":"Are you open on Saturday?"}')
          : (options.verdict ?? '{"verdict":"changed_as_asked"}'),
      provider: 'openai',
      model: 'm',
      usage: {},
    })),
  };
  const workingCopy = {
    forChatbot: jest.fn(async () => ({
      live: Boolean(options.live),
      draft: { draftConfig: { languages: ['en'] } },
    })),
    testOverride: jest.fn(async () => ({
      override: { readOnly: true, name: 'working' },
    })),
  };
  const service = new AssistantCopilotBeforeAfterService(
    {
      query: jest.fn(async (sql: string) =>
        sql.includes('chatbot_checkup_cases')
          ? [
              { id: 'q1', question: 'What are your timings?' },
              { id: 'q2', question: 'How much is a session?' },
            ]
          : [{ createdBy: 1 }],
      ),
    } as never,
    workingCopy as never,
    chatbots as never,
    llm as never,
    { getPromptByCode: jest.fn(async () => 'template {{change}}') } as never,
    { record: jest.fn(async () => undefined) } as never,
    {
      findOne: jest.fn(async () => row),
      checkpointMessage: jest.fn(async (_id, patch) => {
        row.metadata = patch.metadata;
        kept.push(patch.metadata.confirmations[0].beforeAfter);
      }),
    } as never,
  );
  return { service, chatbots, llm, workingCopy, order, kept };
}

describe('before/after after Approve (OX1 §2)', () => {
  it('asks the picked questions plus the one written for the change', async () => {
    const t = setup();
    const started = await t.service.before('bot', card);
    expect(started!.view.rows.map((r) => [r.question, r.written])).toEqual([
      ['What are your timings?', false],
      ['Are you open on Saturday?', true],
    ]);
    // q9 is not a saved question: dropped.
    expect(started!.view.status).toBe('running');
    expect(t.chatbots.test).toHaveBeenCalledTimes(2);
    // Read-only test runs: nothing written, no alert, no unanswered question.
    expect(t.chatbots.test.mock.calls[0][3]).toMatchObject({ readOnly: true });
  });

  it('on a live good bot, answers from the working copy', async () => {
    const t = setup({ live: true });
    await t.service.before('bot', card);
    expect(t.workingCopy.testOverride).toHaveBeenCalled();
    expect(t.chatbots.test.mock.calls[0][3]).toEqual({
      readOnly: true,
      name: 'working',
      // Good Bots phase 5: compared on answers, never stopped by the age check.
      skipAgeCheck: true,
      // FX15 D-8: and without the start notice, the same in both.
      withoutNotice: true,
    });
  });

  it('judges each pair and counts the worse ones (K9)', async () => {
    const t = setup({
      verdict:
        '{"verdict":"worse","reason":"lost the phone number that was there before"}',
    });
    const started = await t.service.before('bot', card);
    const done = await t.service.after('bot', started!);
    expect(done.status).toBe('done');
    expect(done.worse).toBe(2);
    expect(done.rows[0]).toMatchObject({
      before: 'reply 1',
      after: 'reply 3',
      verdict: 'worse',
      reason: 'lost the phone number that was there before',
    });
    expect(done.rows[0].reason!.split(' ').length).toBeLessThanOrEqual(8);
    expect(t.kept[t.kept.length - 1]).toMatchObject({
      status: 'done',
      worse: 2,
    });
  });

  it('a failed answer shows no verdict; all failed is K16', async () => {
    const t = setup({
      reply: async (_m, call) => {
        if (call > 2) throw new Error('out of credit');
        return 'ok';
      },
    });
    const started = await t.service.before('bot', card);
    const done = await t.service.after('bot', started!);
    expect(done.status).toBe('failed');
    expect(done.rows.every((r) => r.verdict === null)).toBe(true);
  });

  it('returns null when the before step fails, so the change is still saved', async () => {
    const t = setup({ reply: async () => Promise.reject(new Error('402')) });
    expect(await t.service.before('bot', card)).toBeNull();
  });

  it('an exact answer card always asks its own question', () => {
    expect(
      changedExactQuestions(
        [{ id: 'a', question: 'Fees?', answers: { en: '1,200' } }],
        [
          { id: 'a', question: 'Fees?', answers: { en: '1,500' } },
          { id: 'b', question: 'Parking?', answers: { en: 'Yes' }, on: false },
        ],
      ),
    ).toEqual(['Fees?']);
  });

  it('parses P2 and P3 strictly', () => {
    expect(
      parsePick('{"pick":["x","q1","q1"],"new_question":" Hi? "}', ['q1']),
    ).toEqual({
      pick: ['q1'],
      newQuestion: 'Hi?',
    });
    expect(parsePick('nope', ['q1'])).toEqual({ pick: [], newQuestion: null });
    expect(parseVerdict('{"verdict":"same","reason":"x"}')).toEqual({
      verdict: 'same',
      reason: null,
    });
    expect(parseVerdict('{"verdict":"great"}').verdict).toBeNull();
  });
});

describe('Approve with before/after', () => {
  const pendingCard = {
    id: 'c1',
    field: 'instructions',
    label: 'Instructions',
    before: 'a',
    after: 'b',
    reason: null,
    live: true,
    kind: 'change',
    messageId: 'm1',
    requestedBy: 5,
    at: '',
  };
  const build = (beforeAfter: Record<string, jest.Mock>) => {
    const order: string[] = [];
    const registry = {
      leverWrite: (field: string, value: unknown) => ({ field, value }),
      write: jest.fn(async () => {
        order.push('write');
        return {
          event: { id: 'e1', summary: 's' },
          field: 'instructions',
          label: 'Instructions',
          before: 'a',
          after: 'b',
          version: 'v',
          staged: true,
        };
      }),
    };
    for (const [name, mock] of Object.entries(beforeAfter)) {
      const impl = mock.getMockImplementation();
      mock.mockImplementation(async (...args: any[]) => {
        order.push(name);
        return impl?.(...args);
      });
    }
    const service = new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      {
        ensure: jest.fn(async () => ({
          id: 's1',
          metadata: { confirmations: { c1: pendingCard } },
        })),
        ...withConfirmationWrites(jest.fn()),
      } as never,
      {
        findOne: jest.fn(async () => null),
        checkpointMessage: jest.fn(),
      } as never,
      registry as never,
      undefined,
      beforeAfter as never,
    );
    return { service, registry, order };
  };

  it('answers before, writes, then answers after', async () => {
    const view = { id: 'v', status: 'running', rows: [], worse: 0 };
    const t = build({
      before: jest.fn(async () => ({ view })),
      after: jest.fn(async () => view),
      failed: jest.fn(),
    });
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(t.order).toEqual(['before', 'write', 'after']);
    expect(out).toMatchObject({
      accepted: true,
      beforeAfter: { status: 'running' },
    });
  });

  it('still saves the change when the test cannot run (K16)', async () => {
    const t = build({
      before: jest.fn(async () => null),
      after: jest.fn(),
      failed: jest.fn(async () => ({ status: 'failed', rows: [] })),
    });
    const out = await t.service.answer('bot', 'c1', true, 5);
    expect(t.registry.write).toHaveBeenCalled();
    expect(out).toMatchObject({
      accepted: true,
      beforeAfter: { status: 'failed' },
    });
  });

  it('Cancel runs nothing', async () => {
    const before = jest.fn();
    const t = build({ before, after: jest.fn(), failed: jest.fn() });
    await t.service.answer('bot', 'c1', false, 5);
    expect(before).not.toHaveBeenCalled();
    expect(t.registry.write).not.toHaveBeenCalled();
  });
});

describe('reading a before/after', () => {
  const make = (sessionId: string) =>
    new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      {
        ensure: jest.fn(async () => ({ id: 's-mine', metadata: {} })),
      } as never,
      {
        findOne: jest.fn(async () => ({
          id: 'm1',
          sessionId,
          metadata: {
            confirmations: [
              { id: 'c1', beforeAfter: { status: 'done', worse: 1 } },
            ],
          },
        })),
      } as never,
      {} as never,
    );

  it('from my own thread', async () => {
    await expect(
      make('s-mine').beforeAfterOf('bot', 'm1', 'c1', 5),
    ).resolves.toEqual({
      beforeAfter: { status: 'done', worse: 1 },
    });
  });

  it('never from someone else’s thread', async () => {
    await expect(
      make('s-other').beforeAfterOf('bot', 'm1', 'c1', 5),
    ).rejects.toThrow(/not found/);
  });
});

import { HttpException, HttpStatus } from '@nestjs/common';
import {
  AssistantCopilotOrchestratorService,
  ZERO_CREDITS_MESSAGE,
} from '../service/assistant-copilot-orchestrator.service';
import { ASSISTANT_COPILOT_ERROR_CODES } from '../constants/assistant-copilot.constants';

type Pass = { content: any[]; stopReason: string };
const tool = (id: string, name: string, input: Record<string, any>) => ({
  type: 'tool_use',
  id,
  name,
  input,
});

function setup(
  options: {
    book?: boolean;
    enabled?: boolean;
    passes?: Pass[];
    gate?: () => Promise<void>;
    toolResults?: Record<string, any>;
  } = {},
) {
  const passes = [...(options.passes ?? [])];
  const rows: any[] = [];
  const recorded: any[] = [];
  const requests: any[] = [];
  const provider = {
    name: 'fake',
    async *stream(request: unknown) {
      requests.push(request);
      const next = passes.shift() ?? { content: [], stopReason: 'end_turn' };
      yield {
        type: 'final',
        message: {
          content: next.content,
          stopReason: next.stopReason,
          usage: { inputTokens: 10, outputTokens: 5 },
        },
      };
    },
  };
  const messages = {
    closeInterruptedMessages: jest.fn(),
    listBySession: jest.fn(async () => []),
    appendMessage: jest.fn(async (_s, row) => {
      const saved = { id: `m${rows.length + 1}`, seq: rows.length + 1, ...row };
      rows.push(saved);
      return saved;
    }),
    checkpointMessage: jest.fn(async (id, patch) => {
      Object.assign(
        rows.find((r) => r.id === id),
        patch,
      );
    }),
  };
  const tools = {
    bookEnabled: jest.fn(async () => Boolean(options.book)),
    definitions: () => [
      { name: 'read_config', description: '', input_schema: {} },
      { name: 'change_setting', description: '', input_schema: {} },
      { name: 'ask_author', description: '', input_schema: {} },
      { name: 'finish_turn', description: '', input_schema: {} },
    ],
    execute: jest.fn(async (name: string) => {
      if (name === 'change_setting') {
        return {
          modelResult: { ok: true, changed: 'Tone' },
          summary: 'Tone updated',
          events: [
            {
              event: 'change',
              data: { eventId: 'e1', label: 'Tone', summary: 'Tone updated' },
            },
          ],
        };
      }
      if (name === 'finish_turn')
        return { modelResult: { ok: true }, summary: 'Replied' };
      return { modelResult: { ok: true, fields: [] }, summary: 'Read' };
    }),
  };
  const metering = {
    assertCanRun: jest.fn(options.gate ?? (async () => undefined)),
    record: jest.fn(async (pass) => recorded.push(pass)),
  };
  const service = new AssistantCopilotOrchestratorService(
    { query: async () => [{ name: 'Asha' }] } as never,
    {
      assistantCopilot: {
        enabled: options.enabled ?? true,
        model: 'claude-test',
        provider: 'anthropic',
      },
    } as never,
    {
      assertMember: async () => ({
        chatbot: { id: 'bot', createdBy: 1 },
        isAuthor: true,
      }),
    } as never,
    {
      ensure: async () => ({
        id: 's1',
        chatbotId: 'bot',
        lastMessageSeq: 0,
        metadata: {},
      }),
      patchMetadata: jest.fn(),
    } as never,
    messages as never,
    tools as never,
    {
      snapshot: async () => ({
        live: false,
        costLocked: false,
        isAuthor: true,
        fields: [],
      }),
    } as never,
    metering as never,
    { create: () => provider } as never,
    {} as never,
    {
      getPromptLlmConfig: async () => ({}),
      getPromptByCode: async () => null,
    } as never,
  );
  return { service, rows, messages, tools, metering, recorded, requests };
}

async function frames(gen: AsyncGenerator<any>) {
  const out: any[] = [];
  for await (const frame of gen) out.push(frame);
  return out;
}

describe('AssistantCopilotOrchestratorService', () => {
  it('refuses every turn while the kill switch is off, writing nothing', async () => {
    const t = setup({ enabled: false });
    const out = await frames(t.service.streamTurn('bot', { message: 'hi' }, 5));
    expect(out[0]).toEqual({
      event: 'error',
      data: expect.objectContaining({
        code: ASSISTANT_COPILOT_ERROR_CODES.DISABLED,
      }),
    });
    expect(t.messages.appendMessage).not.toHaveBeenCalled();
  });

  it('at $0, refuses before any model call with the fixed message of what still works (Good Bots phase 2)', async () => {
    const t = setup({
      gate: async () => {
        throw new HttpException(
          { errorCode: 'credits_required', message: 'Add credits.' },
          HttpStatus.PAYMENT_REQUIRED,
        );
      },
    });
    const out = await frames(t.service.streamTurn('bot', { message: 'hi' }, 5));
    expect(out.map((f) => f.event)).toEqual(['error', 'done']);
    expect(out[0].data).toEqual({
      code: ASSISTANT_COPILOT_ERROR_CODES.CREDITS_REQUIRED,
      message: ZERO_CREDITS_MESSAGE,
    });
    expect(ZERO_CREDITS_MESSAGE).toMatch(/Undo/);
    expect(t.rows[0]).toMatchObject({ role: 'user', authorName: 'Asha' });
    expect(t.rows[1].metadata).toMatchObject({
      errored: true,
      streaming: false,
    });
    expect(t.recorded).toEqual([]);
  });

  it('runs a change, replies, and records one usage row per model pass', async () => {
    const t = setup({
      passes: [
        {
          content: [
            tool('c1', 'change_setting', { field: 'tone', value: 'formal' }),
          ],
          stopReason: 'tool_use',
        },
        {
          content: [
            tool('f1', 'finish_turn', {
              message:
                'I changed the tone to formal. Want me to try a greeting?',
            }),
          ],
          stopReason: 'tool_use',
        },
      ],
    });
    const out = await frames(
      t.service.streamTurn('bot', { message: 'make it formal' }, 5),
    );
    const events = out.map((f) => f.event);
    expect(events).toContain('change');
    expect(events).toContain('token');
    expect(events.slice(-2)).toEqual(['receipt', 'done']);
    const receipt = out.find((f) => f.event === 'receipt').data;
    expect(receipt.changed).toEqual(['Tone updated']);
    expect(t.recorded.map((r) => r.step)).toEqual([1, 2]);
    expect(t.recorded[0]).toMatchObject({
      chatbotId: 'bot',
      creatorUserId: 1,
      taskId: 'assistant-copilot-turn',
    });
    const assistant = t.rows[1];
    expect(assistant.content).toMatch(/formal/);
    expect(assistant.metadata).toMatchObject({
      streaming: false,
      changes: [expect.anything()],
    });
  });

  it('tells the model which passage the knowledge book asked about', async () => {
    const t = setup({
      passes: [
        {
          content: [tool('f1', 'finish_turn', { message: 'Read it.' })],
          stopReason: 'tool_use',
        },
      ],
    });
    const passageId = '7d1f2c3e-1111-4222-8333-944455556666';
    await frames(
      t.service.streamTurn(
        'bot',
        {
          message: 'This passage doesn’t belong here.',
          context: { screen: 'knowledge', passageId, ask: 'misplaced' },
        },
        5,
      ),
    );
    const sent = JSON.stringify(t.requests[0]);
    expect(sent).toContain(
      `<where screen=\\"knowledge\\" passage=\\"${passageId}\\" ask=\\"misplaced\\" />`,
    );
    expect(sent).toContain('read_knowledge first');
    expect(sent).toContain('never by its section heading');
    expect(sent).toContain('You cannot edit or move knowledge here');
  });

  it('with the knowledge book on, the passage hint points at the knowledge tools (K10)', async () => {
    const t = setup({
      book: true,
      passes: [
        {
          content: [tool('f1', 'finish_turn', { message: 'Read it.' })],
          stopReason: 'tool_use',
        },
      ],
    });
    await frames(
      t.service.streamTurn(
        'bot',
        {
          message: 'Wrong chapter.',
          context: {
            screen: 'knowledge',
            passageId: '7d1f2c3e-1111-4222-8333-944455556666',
            ask: 'misplaced',
          },
        },
        5,
      ),
    );
    const sent = JSON.stringify(t.requests[0]);
    expect(sent).toContain('move_passage');
    expect(sent).not.toContain('You cannot edit or move knowledge here');
  });

  it('sends no passage hint for an ordinary screen context', async () => {
    const t = setup({
      passes: [
        {
          content: [tool('f1', 'finish_turn', { message: 'Hi.' })],
          stopReason: 'tool_use',
        },
      ],
    });
    await frames(
      t.service.streamTurn(
        'bot',
        { message: 'hello', context: { screen: 'workspace' } },
        5,
      ),
    );
    const sent = JSON.stringify(t.requests[0]);
    expect(sent).toContain('<where screen=\\"workspace\\" />');
    expect(sent).not.toContain('read_knowledge first');
  });
});

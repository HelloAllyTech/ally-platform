import { HttpException, HttpStatus } from '@nestjs/common';
import { partScreens } from '../models/part-screens';
import {
  AssistantCopilotOrchestratorService,
  INTERVIEW_REQUEST_FIRST,
  ZERO_CREDITS_MESSAGE,
} from '../service/assistant-copilot-orchestrator.service';
import { ASSISTANT_COPILOT_ERROR_CODES } from '../constants/assistant-copilot.constants';
import { messageView } from '../service/assistant-copilot-thread.service';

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
    interview?: boolean;
    /** FX15 F8: the interview state the checks read (else snapshot throws, as before). */
    interviewState?: Record<string, any>;
    history?: any[];
    markAnswered?: jest.Mock;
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
    listBySession: jest.fn(async () => options.history ?? []),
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
      { name: 'refuse', description: '', input_schema: {} },
      { name: 'open_screen', description: '', input_schema: {} },
      { name: 'record_decision', description: '', input_schema: {} },
      { name: 'finish_turn', description: '', input_schema: {} },
    ],
    execute: jest.fn(async (name: string) => {
      if (name === 'refuse') {
        return {
          modelResult: { ok: true, shown: true },
          summary: 'Refused: crisis_text',
          events: [
            {
              event: 'refusal',
              data: {
                reason: 'crisis_text',
                line: "I don't write the reply to someone who may be at risk. You can change it yourself in Safety.",
                screen: 'safety',
                button: 'Open Safety',
              },
            },
          ],
        };
      }
      if (name === 'open_screen') {
        return {
          modelResult: { ok: true, shown: true },
          summary: 'Opened: Safety',
          events: [
            {
              event: 'open_screen',
              data: {
                screen: 'safety',
                name: 'Safety',
                line: "I can't do that from here. It's done in Safety.",
                button: 'Open Safety',
              },
            },
          ],
        };
      }
      if (name === 'ask_author') {
        return {
          modelResult: { ok: true, delivered: true },
          summary: 'Asked',
          events: [
            {
              event: 'question',
              data: { id: 'q9', prompt: 'How should it sound?' },
            },
          ],
        };
      }
      if (name === 'record_decision') {
        return { modelResult: { ok: true, id: 'n1' }, summary: 'Noted' };
      }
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
    undefined,
    options.interview
      ? ({
          applyTurnInput: async () => undefined,
          active: async () => true,
          markAnswered:
            options.markAnswered ?? jest.fn(async () => ({ ok: true })),
          snapshot: async () => {
            if (options.interviewState)
              return { state: options.interviewState, values: {}, meta: null };
            throw new Error('no state in this spec');
          },
        } as never)
      : undefined,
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
      // FX17 F4: the reason travels with the refusal.
      why: 'balance',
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

  it('FX15 F8 (D-14): the page closing mid-turn settles the row, never leaves it "Thinking"', async () => {
    const t = setup({
      passes: [
        {
          content: [
            tool('c1', 'change_setting', { field: 'tone', value: 'formal' }),
          ],
          stopReason: 'tool_use',
        },
        {
          content: [tool('f1', 'finish_turn', { message: 'Done.' })],
          stopReason: 'tool_use',
        },
      ],
    });
    // The SSE helper stops reading when the client goes (`break` returns the generator).
    const stream = t.service.streamTurn(
      'bot',
      { message: 'make it formal' },
      5,
    );
    for await (const frame of stream) {
      if (frame.event === 'change') break;
    }
    const assistant = t.rows[1];
    expect(assistant.metadata).toMatchObject({
      streaming: false,
      errored: true,
      errorCode: 'interrupted',
      changes: [expect.anything()],
    });
    expect(assistant.metadata.errorMessage).toMatch(/page closed/);
    expect(assistant.metadata.receipt.changed).toEqual(['Tone updated']);
  });

  it('RX1 C6: keeps a refusal and an opened screen on the turn, so the owner sees the line and its button', async () => {
    const t = setup({
      passes: [
        {
          content: [
            tool('r1', 'refuse', { reason: 'crisis_text' }),
            tool('o1', 'open_screen', { screen: 'safety' }),
          ],
          stopReason: 'tool_use',
        },
        {
          content: [
            tool('f1', 'finish_turn', {
              message: 'That one is yours to change.',
              unchangedBecause: 'The crisis reply is written by hand.',
            }),
          ],
          stopReason: 'tool_use',
        },
      ],
    });
    const out = await frames(
      t.service.streamTurn(
        'bot',
        { message: 'rewrite the crisis message softer' },
        5,
      ),
    );
    expect(out.map((f) => f.event)).toEqual(
      expect.arrayContaining(['refusal', 'open_screen']),
    );
    const meta = t.rows[1].metadata;
    expect(meta.refusals).toEqual([
      expect.objectContaining({ reason: 'crisis_text', button: 'Open Safety' }),
    ]);
    expect(meta.openScreens).toEqual([
      expect.objectContaining({ screen: 'safety', button: 'Open Safety' }),
    ]);
    const view = messageView({
      ...t.rows[1],
      createdAt: new Date(),
      deletedAt: null,
    });
    expect(view.refusals).toHaveLength(1);
    expect(view.openScreens).toHaveLength(1);
    // RX1 C7: a refusal is the turn's outcome; "Nothing changed: …" beside it says it twice.
    const receipt = out.find((f) => f.event === 'receipt').data;
    expect(receipt.unchangedBecause).toBeUndefined();
  });

  it('RX1 C7: a decision note is not a change, and "Nothing changed" never sits beside one', async () => {
    const t = setup({
      passes: [
        {
          content: [
            tool('d1', 'record_decision', { text: 'Delivery is by post' }),
            tool('c1', 'change_setting', { field: 'tone', value: 'formal' }),
          ],
          stopReason: 'tool_use',
        },
        {
          content: [
            tool('f1', 'finish_turn', {
              message:
                'I changed the tone to formal. Want me to try a greeting?',
              unchangedBecause: 'The request was a correction about delivery.',
            }),
          ],
          stopReason: 'tool_use',
        },
      ],
    });
    const out = await frames(
      t.service.streamTurn('bot', { message: 'make it formal' }, 5),
    );
    const receipt = out.find((f) => f.event === 'receipt').data;
    expect(receipt.changed).toEqual(['Tone updated']);
    expect(receipt.noted).toEqual(['Decision note added']);
    expect(receipt.unchangedBecause).toBeUndefined();
  });

  // FX15 B-C3: "Nothing changed: the latest message repeated the clinic details…" reached the
  // owner; the reason is written for the check, about the author.
  it('never shows the owner why nothing changed', async () => {
    const t = setup({
      passes: [
        {
          content: [
            tool('f1', 'finish_turn', {
              message:
                'Those details are already saved. Want to try a question?',
              unchangedBecause:
                'the latest message repeated the clinic details the author gave',
            }),
          ],
          stopReason: 'tool_use',
        },
      ],
    });
    const out = await frames(
      t.service.streamTurn('bot', { message: 'Open 9 to 5, Mon to Sat' }, 5),
    );
    const receipt = out.find((f) => f.event === 'receipt').data;
    expect(receipt.unchangedBecause).toBeUndefined();
    expect(JSON.stringify(receipt)).not.toContain('the author');
  });

  it('RX1 C3: in the interview, a request that is not an answer is handled before NEXT', async () => {
    const t = setup({ interview: true });
    await frames(
      t.service.streamTurn(
        'bot',
        { message: 'rewrite the crisis message softer' },
        5,
      ),
    );
    const request = t.requests[0];
    const system = request.system
      .map((b: { text: string }) => b.text)
      .join('\n');
    expect(system).toContain(INTERVIEW_REQUEST_FIRST);
    const live = JSON.stringify(request.messages);
    expect(live).toContain('<request kind=\\"new\\"');

    // An answer to the open question is not a new request.
    const answered = setup({ interview: true });
    await frames(
      answered.service.streamTurn(
        'bot',
        { message: 'Young people', questionId: 'q1' },
        5,
      ),
    );
    expect(JSON.stringify(answered.requests[0].messages)).not.toContain(
      'kind=\\"new\\"',
    );
  });

  it('FX15 F8 (D-14): in the interview, a turn that asks nothing is sent back to ask NEXT', async () => {
    const topic = {
      id: 'tone',
      label: 'How it sounds',
      stage: 'essentials',
      done: false,
      later: false,
      skipped: false,
    };
    const t = setup({
      interview: true,
      interviewState: {
        started: true,
        finished: false,
        unlocked: true,
        waitingOnCard: false,
        canFinish: false,
        essentials: [topic],
        templateQuestions: [],
        deeper: [],
        next: { ...topic, ask: 'how it should sound', revisit: false },
      },
      passes: [
        {
          content: [
            tool('f1', 'finish_turn', {
              message:
                'Saved. The next step is the tone, so I’ll ask that next.',
            }),
          ],
          stopReason: 'tool_use',
        },
        {
          content: [
            tool('a1', 'ask_author', {
              topic: 'tone',
              kind: 'freeText',
              prompt: 'How should it sound?',
              message: 'Saved.',
            }),
          ],
          stopReason: 'tool_use',
        },
      ],
    });
    const out = await frames(
      t.service.streamTurn('bot', { message: 'Arjun', questionId: 'q1' }, 5),
    );
    expect(t.requests).toHaveLength(2);
    expect(JSON.stringify(t.requests[1].messages)).toContain(
      'End with the next question: ask about',
    );
    expect(out.filter((f) => f.event === 'question')).toHaveLength(1);
    const receipt = out.find((f) => f.event === 'receipt').data;
    expect(JSON.stringify(receipt.warnings ?? [])).not.toContain(
      'next question',
    );
  });

  it('FX15 F8: choosing an interview card’s option marks its topic answered', async () => {
    const markAnswered = jest.fn(async () => ({ ok: true }));
    const t = setup({
      interview: true,
      markAnswered,
      history: [
        {
          id: 'm0',
          role: 'assistant',
          content: 'It answers only from your documents. Is that still right?',
          metadata: {
            questions: [
              {
                id: 'q9',
                kind: 'singleSelect',
                interview: { topic: 'answerMode', stage: 'deeper' },
              },
            ],
          },
        },
      ],
    });
    await frames(
      t.service.streamTurn(
        'bot',
        {
          message: 'Keep only documents',
          questionId: 'q9',
          answer: { selectedOptionIds: ['documents_only'] },
        },
        5,
      ),
    );
    expect(markAnswered).toHaveBeenCalledWith('bot', 5, 'answerMode');
  });

  it('FX15 F8: a typed answer leaves the topic to the Copilot', async () => {
    const markAnswered = jest.fn(async () => ({ ok: true }));
    const t = setup({
      interview: true,
      markAnswered,
      history: [
        {
          id: 'm0',
          role: 'assistant',
          metadata: {
            questions: [{ id: 'q9', interview: { topic: 'greeting' } }],
          },
        },
      ],
    });
    await frames(
      t.service.streamTurn('bot', { message: 'Warm', questionId: 'q9' }, 5),
    );
    expect(markAnswered).not.toHaveBeenCalled();
  });

  it('FX17 F1 (T17-3): a request typed while the answer-mode card waits is a request, not its answer', async () => {
    const t = setup({
      interview: true,
      history: [
        {
          id: 'm0',
          role: 'assistant',
          content: 'It answers only from your documents. Is that still right?',
          metadata: {
            questions: [
              {
                id: 'q9',
                kind: 'singleSelect',
                interview: { topic: 'answerMode', stage: 'deeper' },
              },
            ],
          },
        },
      ],
    });
    await frames(
      t.service.streamTurn(
        'bot',
        {
          message: 'When it answers from my documents, use openai/gpt-6-luna',
          questionId: 'q9',
        },
        5,
      ),
    );
    const live = JSON.stringify(t.requests[0].messages);
    // Never framed as the card's answer: the model is told it may be a request of its own.
    expect(live).not.toContain('answers question q9');
    expect(live).toContain('typed while question q9 waits');
    expect(live).toContain('<request kind=\\"typed\\"');
    expect(live).toContain('do not record it as the answer');
  });

  it('FX17 F1: choosing a card option is still its answer', async () => {
    const t = setup({ interview: true });
    await frames(
      t.service.streamTurn(
        'bot',
        {
          message: 'Keep only documents',
          questionId: 'q9',
          answer: { selectedOptionIds: ['documents_only'] },
        },
        5,
      ),
    );
    const live = JSON.stringify(t.requests[0].messages);
    expect(live).toContain('answers question q9');
    expect(live).not.toContain('<request kind');
  });

  it('RX1 C3: outside the interview nothing is added', async () => {
    const t = setup();
    await frames(t.service.streamTurn('bot', { message: 'publish it' }, 5));
    const system = t.requests[0].system
      .map((b: { text: string }) => b.text)
      .join('\n');
    expect(system).not.toContain(INTERVIEW_REQUEST_FIRST);
    expect(JSON.stringify(t.requests[0].messages)).not.toContain(
      '<request kind',
    );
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

  it('MESH4: names the open part in <where>, from the one section → part map', async () => {
    const finish = () => ({
      content: [tool('f1', 'finish_turn', { message: 'Done.' })],
      stopReason: 'tool_use',
    });
    const t = setup({ passes: [finish(), finish(), finish()] });
    let on = true;
    (t.service as any).copilotModels = {
      enabled: () => on,
      parts: async () =>
        partScreens([{ key: 'services', name: 'Services' }], false),
    };
    const turn = (screen: string) =>
      frames(
        t.service.streamTurn(
          'bot',
          { message: 'What would this cost?', context: { screen } },
          5,
        ),
      );
    await turn('knowledge');
    await turn('lists:services');
    on = false;
    await turn('knowledge');
    const sent = t.requests.map((r: unknown) => JSON.stringify(r)).join('\n');
    expect(sent).toContain(
      '<where screen=\\"knowledge\\" part=\\"knowledge\\" />',
    );
    expect(sent).toContain(
      '<where screen=\\"lists:services\\" part=\\"tables:services\\" />',
    );
    // With the model tools off, the tag is as before.
    expect(sent).toContain('<where screen=\\"knowledge\\" />');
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

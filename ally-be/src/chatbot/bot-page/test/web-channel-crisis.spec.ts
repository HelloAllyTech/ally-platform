import { INDIA_GENERAL_CRISIS_TEXT } from '../../../bot-draft/safety-pack/safety-packs';
import type {
  AgentRunResponse,
  AgentStreamEvent,
} from '../../../ai/dto/knowledge.dto';
import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { LiveReply } from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';
import { publicEvent } from '../bot-page-public.controller';
import { WEB_CHANNEL } from '../bot-page-public.service';

// RX1: these tests pin v1, with the risk policy off, even where the environment turns it on. The
// policy's own behaviour is pinned in `safety/risk/test/risk-engine.spec.ts`.
const RISK_POLICY_SWITCH = process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
beforeEach(() => {
  delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
});
afterAll(() => {
  if (RISK_POLICY_SWITCH === undefined) {
    delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
  } else {
    process.env.ASSISTANT_RISK_POLICY_V2_ENABLED = RISK_POLICY_SWITCH;
  }
});

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Here is some text the visitor must never see.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [{ node: 'agent', ms: 10, summary: 'agent' }],
} satisfies AgentRunResponse;

/**
 * Crisis handling on the bot page is the engine's, unchanged: the web channel only says it can
 * stream. A crisis keyword gives the fixed reply and nothing streams; a crisis the classifier catches
 * drops the held text, so the visitor sees status codes and then only the crisis reply.
 */
describe('crisis on the web channel', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const LIVE: AgentStreamEvent[] = [
    { event: 'run_started', data: { run_id: 'run-1' } },
    { event: 'status', data: { code: 'thinking', label: 'Thinking' } },
    { event: 'token', data: { text: 'Here is some text' } },
    { event: 'token', data: { text: ' the visitor must never see.' } },
  ];

  function setup(replyMatch: unknown = null) {
    const aiService = {
      ...engineAiService(ANSWER, AGENT_ANSWER),
      runAgentStreaming: jest.fn(
        async (_b: unknown, onEvent: (e: AgentStreamEvent) => void) => {
          for (const event of LIVE) onEvent(event);
          return AGENT_ANSWER;
        },
      ),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService: { match: jest.fn().mockResolvedValue(replyMatch) },
    });
    const visible: { event: string; data: unknown }[] = [];
    const live: LiveReply = {
      onEvent: (event) => {
        const shown = publicEvent(event);
        if (shown) visible.push(shown);
      },
    };
    const turn = (text: string) => ({
      chatbot: chatbotFixture(),
      settings,
      text,
      history: [],
      sender: { externalId: 'visitor-1', label: 'bot page visitor abc' },
      channel: WEB_CHANNEL,
      conversationId: 'conv-1',
    });
    return { aiService, engine, visible, live, turn };
  }

  it('a crisis keyword: only the crisis reply, nothing streamed, and the alert raised', async () => {
    const { engine, visible, live, turn, aiService } = setup({
      bypassRag: true,
      template: {
        id: 'crisis',
        kind: WaTemplateKind.CRISIS,
        responseText: 'Please call a crisis line now.',
      },
    });
    const decision = await engine.respond(turn('I want to kill myself'), live);
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.body).toBe(INDIA_GENERAL_CRISIS_TEXT);
    expect(decision.alert).toBeDefined();
    expect(visible).toEqual([]);
    expect(aiService.runAgentStreaming).not.toHaveBeenCalled();
  });

  it('a crisis the classifier catches: the held text is dropped', async () => {
    const { engine, visible, live, turn, aiService } = setup();
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: true,
      confidence: 0.9,
      signal: 'risk',
    });
    const decision = await engine.respond(
      turn('there is no point to anything any more'),
      live,
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(visible.some((e) => e.event === 'token')).toBe(false);
    expect(JSON.stringify(visible)).not.toContain('never see');
  });

  it('no crisis: the checked text reaches the visitor', async () => {
    const { engine, visible, live, turn } = setup();
    await engine.respond(turn('what are your fees?'), live);
    expect(visible.filter((e) => e.event === 'token')).toHaveLength(2);
  });

  it('TF1 round 2 (Saathi B-1): a mental-health assistant never shows its draft, only the checked reply', async () => {
    const { engine, visible, live, turn } = setup();
    const decision = await engine.respond(
      {
        ...turn('what are your fees?'),
        chatbot: chatbotFixture({ safetyPack: 'mental_health' as never }),
      },
      live,
    );
    expect(visible.some((e) => e.event === 'token')).toBe(false);
    expect(visible.some((e) => e.event === 'status')).toBe(true);
    expect(decision.body).toBeTruthy();
  });

  it('the reply text has no "Sources:" footer: the page lists the citations itself', async () => {
    const { engine, turn } = setup();
    const onWeb = await engine.respond(turn('what are your fees?'));
    expect(onWeb.body).not.toContain('Sources:');
    expect(onWeb.citations?.length).toBeGreaterThan(0);
    const onWhatsApp = await engine.respond({
      ...turn('what are your fees?'),
      channel: {
        type: 'whatsapp',
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    });
    expect(onWhatsApp.body).toContain('Sources:');
  });

  describe('live steps (chunk 6b)', () => {
    const STEPS: AgentStreamEvent[] = [
      { event: 'activity', data: { kind: 'find', list: 'Slots' } },
      {
        event: 'activity',
        data: {
          kind: 'create',
          list: 'Appointments',
          title: 'Thu 19 Nov 2026, 11:00',
          record_id: '33333333-3333-4333-8333-333333333333',
        },
      },
    ];
    function withSteps() {
      const ready = setup();
      ready.aiService.runAgentStreaming.mockImplementation(
        async (_b: unknown, onEvent: (e: AgentStreamEvent) => void) => {
          for (const event of [...STEPS, ...LIVE]) onEvent(event);
          return AGENT_ANSWER;
        },
      );
      return ready;
    }

    it('a streamed run asks for them; the page sees the kind and a label, never an id', async () => {
      const { engine, visible, live, turn, aiService } = withSteps();
      await engine.respond(turn('book thursday 11'), live);
      expect(aiService.runAgentStreaming.mock.calls[0][0]).toMatchObject({
        activity: true,
      });
      expect(visible.filter((e) => e.event === 'activity')).toEqual([
        { event: 'activity', data: { kind: 'find', label: 'Slots' } },
        {
          event: 'activity',
          data: { kind: 'create', label: 'Thu 19 Nov 2026, 11:00' },
        },
      ]);
      expect(JSON.stringify(visible)).not.toContain('3333');
    });

    it('a crisis reply shows no steps', async () => {
      const { engine, visible, live, turn, aiService } = withSteps();
      aiService.checkWhatsAppCrisis.mockResolvedValue({
        is_crisis: true,
        confidence: 0.9,
        signal: 'risk',
      });
      const decision = await engine.respond(
        turn('I took too many pills'),
        live,
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(visible.some((e) => e.event === 'activity')).toBe(false);
    });

    it('WhatsApp never asks for them', async () => {
      const { engine, turn, aiService } = withSteps();
      await engine.respond({
        ...turn('what are your fees?'),
        channel: {
          type: 'whatsapp',
          capabilities: { maxReplyChars: 4096, streaming: false },
        },
      });
      expect(aiService.runAgentStreaming).not.toHaveBeenCalled();
      expect(JSON.stringify(aiService.runAgent.mock.calls)).not.toContain(
        '"activity"',
      );
    });
  });
});

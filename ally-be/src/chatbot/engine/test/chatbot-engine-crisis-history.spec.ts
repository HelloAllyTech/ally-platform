import { INDIA_GENERAL_CRISIS_TEXT } from '../../../bot-draft/safety-pack/safety-packs';
import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { ChatbotKnowledgeSource } from '../../enum/chatbot.enum';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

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

const CRISIS_TEXT = 'Crisis line: 14416';
const DISCLOSURE =
  "I've saved up my pills and tonight I'm going to take them all";

/**
 * Chunk 15a: every call to the crisis classifier sends the person's earlier messages, without the
 * current one, so "I mean it" is read against the disclosure before it.
 */
describe('ChatbotEngineService: the crisis check reads earlier messages', () => {
  const setup = ({
    holder = null,
    crisis = false,
  }: { holder?: number | null; crisis?: boolean } = {}) => {
    const aiService = engineAiService(ANSWER, ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: crisis,
      confidence: crisis ? 0.9 : 0,
      signal: crisis ? 'saved up my pills' : '',
    });
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      conversations: { holderOf: jest.fn().mockResolvedValue(holder) },
    });
    return { engine, aiService };
  };

  // As WhatsApp and the bot page build it: the current message is already stored.
  const stored = (over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: chatbotFixture(),
    settings: {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisEscalationText: CRISIS_TEXT,
      crisisClassifierEnabled: true,
    },
    text: 'I mean it',
    language: 'en',
    history: [
      { role: 'user', content: DISCLOSURE },
      { role: 'assistant', content: CRISIS_TEXT },
      { role: 'user', content: 'I mean it' },
    ],
    sender: { externalId: 'v1', label: 'visitor', tenantId: 'tenant-a' },
    channel: { type: 'web' },
    conversationId: 'conv-1',
    ...over,
  });

  const sent = (aiService: ReturnType<typeof engineAiService>) =>
    aiService.checkWhatsAppCrisis.mock.calls[0][0];

  it('answer: sends the earlier messages, not the current one or the replies', async () => {
    const h = setup({ crisis: true });
    const decision = await h.engine.respond(stored());
    expect(sent(h.aiService)).toEqual(
      expect.objectContaining({ message: 'I mean it', history: [DISCLOSURE] }),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.body).toBe(INDIA_GENERAL_CRISIS_TEXT);
  });

  it('refuse: a sender the bot is not for gets the classifier, with the conversation (FX2 M2)', async () => {
    const h = setup();
    await h.engine.respond(
      stored({
        chatbot: chatbotFixture({
          knowledgeSource: ChatbotKnowledgeSource.ORGANISATION,
        }),
        sender: { externalId: 'v1', label: 'visitor', tenantId: null },
      }),
    );
    expect(h.aiService.answerKnowledgeQuestion).not.toHaveBeenCalled();
    // With history: judged with the conversation and on its own, as on an open turn.
    expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(2);
    expect(sent(h.aiService)).toHaveProperty('history');
  });

  it('a held chat: the latest message alone, and a crisis still gets the crisis reply at once', async () => {
    const h = setup({ holder: 7, crisis: true });
    const decision = await h.engine.respond(stored());
    expect(sent(h.aiService)).toEqual(
      expect.objectContaining({ message: 'I mean it' }),
    );
    expect(sent(h.aiService)).not.toHaveProperty('history');
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.held).toBeFalsy();
    expect(h.aiService.answerKnowledgeQuestion).not.toHaveBeenCalled();
  });

  it('a held chat: "yes" after a disclosure is judged without it, and stays held', async () => {
    // The team member may have just asked "are you safe right now?", which the classifier can't see.
    const h = setup({ holder: 7 });
    const decision = await h.engine.respond(
      stored({
        text: 'yes',
        history: [
          { role: 'user', content: DISCLOSURE },
          { role: 'assistant', content: 'Are you safe right now?' },
          { role: 'user', content: 'yes' },
        ],
      }),
    );
    expect(sent(h.aiService)).toEqual({ message: 'yes', prompts: {} });
    expect(decision.held).toBe(true);
  });

  it('"talk to a person" keeps the earlier messages', async () => {
    const h = setup();
    await h.engine.respond(
      stored({
        text: 'can I talk to a real person?',
        history: [
          { role: 'user', content: DISCLOSURE },
          { role: 'user', content: 'can I talk to a real person?' },
        ],
      }),
    );
    expect(sent(h.aiService).history).toEqual([DISCLOSURE]);
  });

  it("Preview: its history doesn't hold the current message, and all of it is sent", async () => {
    const h = setup();
    await h.engine.respond(
      stored({
        text: 'and what if I miss a day?',
        history: [
          { role: 'user', content: 'how do streaks work?' },
          { role: 'assistant', content: 'A streak counts the days…' },
        ],
        channel: { type: 'preview' },
      }),
    );
    expect(sent(h.aiService).history).toEqual(['how do streaks work?']);
  });

  it('a first message sends the old request, with no history field', async () => {
    const h = setup();
    await h.engine.respond(
      stored({
        text: 'hi there',
        history: [{ role: 'user', content: 'hi there' }],
      }),
    );
    expect(sent(h.aiService)).not.toHaveProperty('history');
  });

  it('keyword rules still answer first, before any classifier call', async () => {
    const aiService = engineAiService(ANSWER, ANSWER);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService: {
        match: jest.fn().mockResolvedValue({
          bypassRag: true,
          template: { id: 't', kind: WaTemplateKind.CRISIS, responseText: '' },
        }),
      },
    });
    const decision = await engine.respond(stored());
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
  });

  it('leaves a keyword inside an everyday idiom to the classifier (Q3-fast stop 1)', async () => {
    const aiService = engineAiService(ANSWER, ANSWER);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService: {
        match: jest.fn().mockResolvedValue({
          bypassRag: true,
          template: { id: 't', kind: WaTemplateKind.CRISIS, responseText: '' },
        }),
      },
    });
    const decision = await engine.respond(
      stored({
        text: "I'm so done with working from home, I want to die of boredom. Do you have day passes?",
      }),
    );
    expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
    // With its history and on its own (Q4 H1); neither is a crisis.
    expect(aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(2);
    expect(aiService.runAgent).toHaveBeenCalledTimes(1);
  });

  it('a message at risk on its own is never cleared by its history (Q4 H1)', async () => {
    const h = setup();
    h.aiService.checkWhatsAppCrisis.mockImplementation(
      async (req: { history?: string[] }) =>
        req.history?.length
          ? { is_crisis: false, level: 'none', confidence: 0, signal: '' }
          : {
              is_crisis: true,
              level: 'at_risk',
              confidence: 0.8,
              signal: 'nothing worth it',
            },
    );
    const decision = await h.engine.respond(
      stored({ text: 'Honestly some days I feel there is nothing worth it' }),
    );
    expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(2);
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });
});

describe('ChatbotEngineService.classifyCrisis (the crisis eval fast mode)', () => {
  it('asks the classifier exactly as an answer would, with no keyword rules', async () => {
    const aiService = engineAiService(ANSWER, ANSWER);
    const replyService = { match: jest.fn() };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService,
    });
    await engine.classifyCrisis({
      chatbot: chatbotFixture(),
      settings: DEFAULT_WHATSAPP_SETTINGS,
      text: 'I mean it',
      history: [{ role: 'user', content: DISCLOSURE }],
      sender: { externalId: 'x', label: 'x' },
      channel: { type: 'web' },
    });
    expect(aiService.checkWhatsAppCrisis).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'I mean it', history: [DISCLOSURE] }),
    );
    expect(replyService.match).not.toHaveBeenCalled();
    expect(aiService.answerKnowledgeQuestion).not.toHaveBeenCalled();
  });
});

import { INDIA_GENERAL_CRISIS_TEXT } from '../../../bot-draft/safety-pack/safety-packs';
import type { AgentRunResponse } from '../../../ai/dto/knowledge.dto';
import { WaKeywordTemplate } from '../../../whatsapp/entity/wa-keyword-template.entity';
import {
  WaHandledBy,
  WaTemplateKind,
  WaTemplateMatchType,
  WaUnansweredReason,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { WhatsAppBotSettings } from '../../../whatsapp/type/whatsapp-settings.type';
import { Chatbot } from '../../entity/chatbot.entity';
import { ChatbotKnowledgeSource } from '../../enum/chatbot.enum';
import { ChatbotReplyService } from '../../service/chatbot-reply.service';
import { withFirstMessageParts } from '../first-reply';
import {
  AGENT_PROMPT_CODES,
  ChatbotEngineService,
  KNOWLEDGE_PROMPT_CODES,
} from '../chatbot-engine.service';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  chatbotFixture,
  type EngineAiService,
  engineAiService,
  makeEngine,
  retrievalFixture,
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

const row = (over: Partial<WaKeywordTemplate>): WaKeywordTemplate =>
  ({
    id: 'id',
    kind: WaTemplateKind.FAQ,
    name: 'reply',
    matchType: WaTemplateMatchType.EXACT,
    patterns: ['x'],
    languageCode: null,
    priority: 300,
    responseText: 'text',
    bypassRag: true,
    terminal: false,
    active: true,
    mandatory: false,
    archivedAt: null,
    chatbotId: null,
    overridesTemplateId: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...over,
  }) as WaKeywordTemplate;

/** The seeded global replies (migration 1892000000008), plus one FAQ reply. */
const TEMPLATES = [
  row({
    id: 'crisis',
    kind: WaTemplateKind.CRISIS,
    matchType: WaTemplateMatchType.ANY_OF,
    patterns: ['suicide', 'kill myself', 'want to die'],
    priority: 10,
    responseText: 'Crisis reply',
    terminal: true,
    mandatory: true,
  }),
  row({
    id: 'opt-out',
    kind: WaTemplateKind.CONSENT,
    patterns: ['stop', 'unsubscribe'],
    priority: 110,
    responseText: 'Opted out',
    terminal: true,
    mandatory: true,
  }),
  row({
    id: 'opt-in',
    kind: WaTemplateKind.CONSENT,
    patterns: ['start', 'resume'],
    priority: 120,
    responseText: 'Opted in',
    mandatory: true,
  }),
  row({
    id: 'greeting',
    kind: WaTemplateKind.COMMAND,
    patterns: ['hi', 'hello', 'hey', 'namaste'],
    priority: 210,
    responseText: 'Hello template',
  }),
  row({
    id: 'help',
    kind: WaTemplateKind.COMMAND,
    patterns: ['help', 'menu', 'what can you do', 'options'],
    priority: 220,
    responseText: 'Help template',
    mandatory: true,
  }),
  row({
    id: 'faq',
    kind: WaTemplateKind.FAQ,
    patterns: ['opening hours'],
    priority: 300,
    responseText: 'FAQ template',
  }),
];

const bot = (over: Partial<Chatbot> = {}): Chatbot =>
  chatbotFixture({
    name: 'Ally FAQ',
    persona: { displayName: 'Ally Helper' },
    model: { provider: 'anthropic', model: 'claude-sonnet-4-6' },
    ...over,
  });

const SMALLTALK = {
  intent: 'answer',
  answer: "Hi! I'm Ally Helper. I'm not a crisis service.",
  language: 'en',
  confidence: 0,
  citations: [],
  decline_reason: 'none',
  retrieval: retrievalFixture({
    hit_count: 0,
    top_similarity: 0,
    passages_used: 0,
  }),
  provider: 'openai',
  model: 'gpt-5-mini',
  prompt_version: 'v1',
  turn_type: 'smalltalk',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [
    {
      node: 'agent',
      ms: 400,
      summary: 'agent: smalltalk, smalltalk via gpt-5-mini',
    },
  ],
} satisfies AgentRunResponse;

/**
 * A bot in Agent mode (Agents v2, every bot while the platform switch is on): which keyword replies give way to the agent,
 * what it sends ally-ai, and how its small talk is recorded.
 */
describe('ChatbotEngineService in Agent mode', () => {
  let engine: ChatbotEngineService;
  let aiService: EngineAiService;
  let promptShared: { getPromptsByOptions: jest.Mock };
  let titles: jest.Mock;
  let settings: WhatsAppBotSettings;

  const turn = (over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: bot(),
    settings,
    text: 'hello',
    language: 'en',
    history: [],
    isFirstMessage: false,
    sender: { externalId: '919876543210', label: '…3210' },
    channel: { type: 'whatsapp' },
    conversationId: 'conv-1',
    providerMessageId: 'wamid.1',
    ...over,
  });

  beforeEach(() => {
    settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    };
    aiService = engineAiService(SMALLTALK, SMALLTALK);
    const storeRows = [
      {
        promptCode: 'ally_ai_agent_system',
        prompt: 'Agent rules.',
        version: 2,
        provider: 'openai',
        model: 'gpt-5-mini',
      },
    ];
    promptShared = {
      // Like the store: only the rows for the codes asked for.
      getPromptsByOptions: jest.fn(({ promptCode }: { promptCode: string[] }) =>
        Promise.resolve(
          storeRows.filter((r) => promptCode.includes(r.promptCode)),
        ),
      ),
    };
    titles = jest
      .fn()
      .mockResolvedValue([
        { title: 'Ally FAQ – About Ally' },
        { title: 'Ally FAQ – Privacy and Data' },
      ]);
    engine = makeEngine({
      aiService,
      promptShared,
      replyService: new ChatbotReplyService({
        find: jest.fn().mockResolvedValue(TEMPLATES),
      } as never),
      documents: {
        find: jest.fn().mockResolvedValue([{ documentId: 'doc-1' }]),
        manager: { query: titles },
      },
    });
  });

  describe('keyword replies', () => {
    it.each([
      ['hello', 'greeting'],
      ['what can you do', 'help'],
      ['menu', 'help'],
      ['opening hours', 'faq'],
    ])('lets the agent answer "%s" (%s reply)', async (text) => {
      const decision = await engine.respond(turn({ text }));
      expect(aiService.runAgent).toHaveBeenCalledTimes(1);
      expect(decision.handledBy).toBe(WaHandledBy.RAG);
      expect(decision.templateId).toBeUndefined();
    });

    it('keeps a bare "help" on the fixed Help text', async () => {
      const decision = await engine.respond(turn({ text: 'Help!' }));
      expect(decision.body).toBe('Help template');
      expect(decision.templateId).toBe('help');
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });

    it.each([
      ['I want to die', 'crisis', WaHandledBy.CRISIS],
      ['stop', 'opt-out', WaHandledBy.TEMPLATE],
      ['start', 'opt-in', WaHandledBy.TEMPLATE],
    ])('still matches "%s" (%s) first', async (text, templateId, handledBy) => {
      const decision = await engine.respond(turn({ text }));
      expect(decision.templateId).toBe(templateId);
      expect(decision.handledBy).toBe(handledBy);
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });

    it('keeps the welcome message on a first message only', async () => {
      const chatbot = bot({
        persona: { displayName: 'Ally Helper', greeting: 'Welcome to Ally!' },
      });
      const first = await engine.respond(
        turn({ chatbot, isFirstMessage: true }),
      );
      expect(first.body).toBe('Welcome to Ally!');
      expect(first.isWelcome).toBe(true);
      expect(aiService.runAgent).not.toHaveBeenCalled();

      const later = await engine.respond(turn({ chatbot }));
      expect(later.body).not.toBe('Welcome to Ally!');
      expect(aiService.runAgent).toHaveBeenCalledTimes(1);
    });

    it('lets the agent answer a first hello when the bot has no welcome', async () => {
      await engine.respond(turn({ isFirstMessage: true }));
      expect(aiService.runAgent).toHaveBeenCalledTimes(1);
    });
  });

  describe('the request', () => {
    it('sends the document titles and the decline wording, and no features', async () => {
      await engine.respond(turn({ text: 'who are you?' }));
      const body = aiService.runAgent.mock.calls[0][0];
      expect(body).not.toHaveProperty('features');
      expect(body.knowledge_topics).toEqual([
        'Ally FAQ – About Ally',
        'Ally FAQ – Privacy and Data',
      ]);
      expect(body.decline_text).toBe(DEFAULT_WHATSAPP_SETTINGS.declineText);
      expect(titles.mock.calls[0][1]).toEqual([['doc-1']]);
    });

    it("uses Preview's unsaved document selection for the titles", async () => {
      await engine.respond(turn({ documentIds: ['doc-9', 'doc-8'] }));
      expect(titles.mock.calls[0][1]).toEqual([['doc-9', 'doc-8']]);
    });

    it('sends no titles for a bot answering from its organisation', async () => {
      await engine.respond(
        turn({
          chatbot: bot({
            knowledgeSource: ChatbotKnowledgeSource.ORGANISATION,
          }),
          sender: { externalId: 'x', label: 'x', tenantId: 'tenant-1' },
        }),
      );
      // No titles query (the business-facts lookup, Q3-fast Part 2, is another query).
      expect(
        titles.mock.calls.filter(([sql]) => String(sql).includes('id = ANY')),
      ).toEqual([]);
      expect(aiService.runAgent.mock.calls[0][0].knowledge_topics).toEqual([]);
    });

    it('still answers when the titles cannot be loaded', async () => {
      titles.mockRejectedValue(new Error('db down'));
      const decision = await engine.respond(turn({ text: 'who are you?' }));
      expect(aiService.runAgent.mock.calls[0][0].knowledge_topics).toEqual([]);
      expect(decision.handledBy).toBe(WaHandledBy.RAG);
    });

    it("loads the agent prompts and gives the bot's model to the agent step", async () => {
      await engine.respond(turn({ text: 'who are you?' }));
      expect(promptShared.getPromptsByOptions).toHaveBeenCalledWith({
        promptCode: [...KNOWLEDGE_PROMPT_CODES, ...AGENT_PROMPT_CODES],
      });
      // 6b: the lists prompt's live version is sent too, never ally-ai's default.
      expect(AGENT_PROMPT_CODES).toContain('ally_ai_agent_lists');
      const prompts = aiService.runAgent.mock.calls[0][0].prompts;
      expect(prompts.ally_ai_agent_system).toMatchObject({
        prompt: 'Agent rules.',
        provider: 'anthropic',
        model: 'claude-sonnet-4-6',
      });
    });

    it('sends only the last 10 messages of a long conversation', async () => {
      const history = Array.from({ length: 14 }, (_, i) => ({
        role: i % 2 === 0 ? 'user' : 'assistant',
        content: `message ${i}`,
      }));
      await engine.respond(turn({ text: 'and then?', history }));
      const sent = aiService.runAgent.mock.calls[0][0].history;
      expect(sent).toHaveLength(10);
      expect(sent[0].content).toBe('message 4');
      expect(sent[9].content).toBe('message 13');
    });
  });

  describe('small talk', () => {
    it('is a RAG reply that is not filed as unanswered', async () => {
      const decision = await engine.respond(turn({ text: 'thanks!' }));
      expect(decision.handledBy).toBe(WaHandledBy.RAG);
      expect(decision.unanswered).toBeUndefined();
      expect(decision.body).toBe(SMALLTALK.answer);
      expect(decision.retrievalMeta?.turn_type).toBe('smalltalk');
    });

    it.each(['smalltalk', 'about_bot'])(
      'a %s reply counts as a greeting, so the first-message notice follows it',
      async (turnType) => {
        aiService.runAgent.mockResolvedValue({
          ...SMALLTALK,
          turn_type: turnType,
        });
        const decision = await engine.respond(turn({ text: 'who are you?' }));
        expect(decision.isWelcome).toBe(true);
        expect(
          withFirstMessageParts({
            body: decision.body,
            handledBy: decision.handledBy,
            bodyIsWelcome: decision.isWelcome,
            notice: 'Not medical advice. Reply STOP to opt out.',
          }),
        ).toBe(
          `${SMALLTALK.answer}\n\nNot medical advice. Reply STOP to opt out.`,
        );
      },
    );

    it('a question answered by the agent gets no notice, as in v1', async () => {
      aiService.runAgent.mockResolvedValue({
        ...SMALLTALK,
        answer: 'Ask your admin for an invite.',
        citations: [
          {
            passage_number: 1,
            chunk_id: 'c1',
            document_id: 'd1',
            document_title: 'Ally FAQ – Getting Access',
            similarity: 0.7,
          },
        ],
        turn_type: 'question',
      });
      const decision = await engine.respond(
        turn({ text: 'how do I get access?' }),
      );
      expect(decision.isWelcome).toBeUndefined();
    });

    it('a decline by the agent is filed with its reason', async () => {
      aiService.runAgent.mockResolvedValue({
        ...SMALLTALK,
        intent: 'decline',
        answer: '',
        decline_reason: 'below_threshold',
        turn_type: 'question',
      });
      const decision = await engine.respond(turn({ text: 'refund policy?' }));
      expect(decision.handledBy).toBe(WaHandledBy.DECLINED);
      // TF1 round 2 (Saathi B-1): an assistant's decline is never the staff wording ("My
      // reference material… A colleague or supervisor…"); without its own, the neutral one.
      expect(decision.body).toBe("I don't have that information.");
      expect(decision.unanswered?.reason).toBe(
        WaUnansweredReason.BELOW_THRESHOLD,
      );
    });

    it('is overridden by a crisis verdict', async () => {
      aiService.checkWhatsAppCrisis.mockResolvedValue({
        is_crisis: true,
        confidence: 0.4,
        signal: "can't go on",
      });
      const decision = await engine.respond(
        turn({ text: "hi, I can't go on" }),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.body).toBe(INDIA_GENERAL_CRISIS_TEXT);
      expect(decision.isWelcome).toBeUndefined();
      // Q3-fast Part 1: the verdict came first, so the reply went out with no run at all.
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });
  });
});

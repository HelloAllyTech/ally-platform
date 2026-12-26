import { INDIA_GENERAL_CRISIS_TEXT } from '../../../bot-draft/safety-pack/safety-packs';
import { CampaignContextService } from '../../campaigns/campaign-context.service';
import { SessionService } from '../../../chatbot/sessions/session.service';
import { WaSignInInboundService } from '../../sign-in/wa-sign-in-inbound.service';
import { OutboundActionsService } from '../../outbound/uses/outbound-actions.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AiService } from '../../../ai/service/ai.service';
import { PromptSharedService } from '../../../prompt/service/prompt-shared.service';
import { WaContact } from '../../entity/wa-contact.entity';
import { WaConversation } from '../../entity/wa-conversation.entity';
import { WaMessage } from '../../entity/wa-message.entity';
import { WaUnansweredQuestion } from '../../entity/wa-unanswered-question.entity';
import {
  WaConsentStatus,
  WaHandledBy,
  WaTemplateKind,
} from '../../enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../type/whatsapp-settings.type';
import { WHATSAPP_PROVIDER } from '../../type/whatsapp-provider.interface';
import { WhatsAppBusinessNumberService } from '../whatsapp-business-number.service';
import { WhatsAppIdentityService } from '../whatsapp-identity.service';
import { WhatsAppInboundService } from '../whatsapp-inbound.service';
import { WhatsAppRateLimitService } from '../whatsapp-rate-limit.service';
import { ChatbotSettingsService } from 'src/chatbot/service/chatbot-settings.service';
import { ChatbotReplyService } from 'src/chatbot/service/chatbot-reply.service';
import { ChatbotAudienceService } from 'src/chatbot/service/chatbot-audience.service';
import { ConnectorService } from 'src/chatbot/service/connector.service';
import { AgentRuntimeRunner } from 'src/chatbot/engine/agent-runtime-runner.service';
import { AGENT_GATEWAY_TEST_PROVIDERS } from 'src/chatbot/engine/test/engine.fixtures';
import { ChatbotEngineService } from 'src/chatbot/engine/chatbot-engine.service';
import { Chatbot } from 'src/chatbot/entity/chatbot.entity';
import { ChatbotAudience } from 'src/chatbot/entity/chatbot-audience.entity';
import { ChatbotDocument } from 'src/chatbot/entity/chatbot-document.entity';
import { ChatPrivacyService } from 'src/chatbot/privacy/chat-privacy.service';
import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotAudienceKind,
  ChatbotKnowledgeSource,
  ChatbotStatus,
} from 'src/chatbot/enum/chatbot.enum';

const INBOUND_ID = 'inbound-1';
const TENANT_A = '11111111-1111-1111-1111-111111111111';
const TENANT_B = '22222222-2222-2222-2222-222222222222';

const bot = (over: Partial<Chatbot>): Chatbot =>
  ({
    id: 'bot',
    name: 'Bot',
    status: ChatbotStatus.LIVE,
    accessMode: ChatbotAccessMode.RECOGNISED,
    answerMode: ChatbotAnswerMode.DOCUMENTS_ONLY,
    knowledgeSource: ChatbotKnowledgeSource.SELECTED,
    persona: {},
    model: null,
    settings: {},
    ...over,
  }) as Chatbot;

/** The platform number's bot, as the migration creates it: today's per-organisation behaviour. */
const PLATFORM_BOT = bot({
  id: 'bot-platform',
  name: 'Ally assistant',
  knowledgeSource: ChatbotKnowledgeSource.ORGANISATION,
});

/** A bot on its own number, answering Acme's workers from the documents picked for it. */
const ACME_BOT = bot({
  id: 'bot-acme',
  name: 'Acme assistant',
  accessMode: ChatbotAccessMode.LISTED,
  settings: { unrecognisedNumberText: 'Not one of Acme’s workers.' },
});

const ANSWER = {
  intent: 'answer',
  answer: 'Ask directly about intent.',
  language: 'en',
  confidence: 0.8,
  citations: [],
  decline_reason: 'none',
  retrieval: {},
  provider: 'anthropic',
  model: 'claude-sonnet-4-6',
  prompt_version: 'v1',
};

/**
 * The WhatsApp path through the chatbot engine, with the real engine and access check.
 *
 * WHERE a refusal sits in the pipeline is the whole design: below opt-out and the keyword
 * replies, and running the crisis classifier itself before it refuses. Every test here pins one of
 * those orderings, because getting any of them wrong turns a safety net off for exactly the people
 * we know least about.
 */
describe('WhatsAppInboundService through the chatbot engine', () => {
  let service: WhatsAppInboundService;
  let provider: { sendText: jest.Mock; showTypingIndicator: jest.Mock };
  // Every answer goes through /agent/run (Q3-fast: one path, no v1); the knowledge fields these
  // tests check travel in its body unchanged.
  let aiService: {
    runAgent: jest.Mock;
    checkWhatsAppCrisis: jest.Mock;
  };
  let identityService: { identify: jest.Mock };
  let numberService: {
    resolveForInbound: jest.Mock;
    credentialsFor: jest.Mock;
  };
  let settingsService: { get: jest.Mock; getForChatbot: jest.Mock };
  let connectorService: { chatbotFor: jest.Mock };
  let chatbotRepository: { findOne: jest.Mock };
  let audienceRows: Partial<ChatbotAudience>[];
  let documentRows: Partial<ChatbotDocument>[];
  let promptShared: { getPromptsByOptions: jest.Mock };
  let templateService: { match: jest.Mock; findByKind: jest.Mock };
  /** Stage 5: erase in chat and memory consent (`ChatPrivacyService`), mocked. */
  let privacy: {
    beforeTurn: jest.Mock;
    consentQuestion: jest.Mock;
    nameNotice: jest.Mock;
  };
  let contact: Partial<WaContact>;
  /** WA-B: a reminder's taps and a typed "cancel" (no booking to come unless a test says so). */
  let outboundActions: { typedCancel: jest.Mock; tap: jest.Mock };
  /** WA-C: the campaign a reply may be about (none unless a test says so). */
  let campaignContext: { forReply: jest.Mock };
  /** WA-C §4: the chat-page sign-in, which handles a verify message before anything else. */
  let waSignIn: { intercept: jest.Mock };
  /** Good Bots phase 1: the guided session a person is part-way through (none unless a test says). */
  let sessions: {
    inProgress: jest.Mock;
    prepare: jest.Mock;
    afterCrisis: jest.Mock;
  };
  /** How many times the dedupe insert into wa_messages ran. */
  let dedupeInserts: number;
  let contactUpdate: jest.Mock;
  let savedMessages: Record<string, unknown>[];
  /** Keys the rate limiter has already notified (the blocked notice's once per 24 hours). */
  let notified: Set<string>;
  /** FX21 H1: whether the per-sender rate limit allows the next message. */
  let rateAllowed: boolean;

  const inbound = (text = 'how do I ask about intent?') => ({
    providerMessageId: 'wamid.1',
    from: '919876543210',
    text,
    isUnsupportedMedia: false,
    timestamp: new Date(),
  });

  /** The reply body actually sent, or undefined if nothing went out. */
  const sentBody = () =>
    provider.sendText.mock.calls[0]?.[1] as string | undefined;

  /** How the outbound row was classified. */
  const handledBy = () =>
    savedMessages.find((m) => m.direction === 'outbound')?.handledBy;

  beforeEach(async () => {
    notified = new Set();
    rateAllowed = true;
    savedMessages = [];
    contact = {
      id: 'contact-1',
      phoneE164: '919876543210',
      phoneLast4: '3210',
      consentStatus: WaConsentStatus.GRANTED,
      messageCount: 3,
      tenantId: null,
    };

    outboundActions = {
      typedCancel: jest.fn().mockResolvedValue(null),
      tap: jest.fn().mockResolvedValue({ kind: 'words' }),
    };
    campaignContext = { forReply: jest.fn().mockResolvedValue(null) };
    waSignIn = { intercept: jest.fn().mockResolvedValue(false) };
    sessions = {
      inProgress: jest.fn().mockResolvedValue(null),
      prepare: jest.fn().mockResolvedValue(null),
      afterCrisis: jest.fn(
        async (_turn: unknown, decision: unknown) => decision,
      ),
    };
    dedupeInserts = 0;
    contactUpdate = jest.fn().mockResolvedValue(undefined);
    provider = {
      sendText: jest.fn().mockResolvedValue({ providerMessageId: 'wamid.out' }),
      showTypingIndicator: jest.fn().mockResolvedValue(undefined),
    };
    promptShared = { getPromptsByOptions: jest.fn().mockResolvedValue([]) };
    aiService = {
      runAgent: jest.fn(),
      checkWhatsAppCrisis: jest
        .fn()
        .mockResolvedValue({ is_crisis: false, confidence: 0, signal: '' }),
    };
    identityService = {
      identify: jest.fn(async (c: WaContact) => c),
    };
    numberService = {
      resolveForInbound: jest.fn().mockResolvedValue({
        id: null,
        tenantId: null,
        connectorId: null,
        creds: { phoneNumberId: 'platform', accessToken: 'platform-token' },
      }),
      credentialsFor: jest.fn(async (id: string | null) =>
        id
          ? { phoneNumberId: 'org-number', accessToken: 'org-token' }
          : { phoneNumberId: 'platform', accessToken: 'platform-token' },
      ),
    };
    settingsService = {
      get: jest.fn().mockResolvedValue({
        ...DEFAULT_WHATSAPP_SETTINGS,
        enabled: true,
        platformChatbotId: PLATFORM_BOT.id,
      }),
      // The bot's own wording over the defaults.
      getForChatbot: jest.fn(async (chatbot: Chatbot | null) => ({
        ...DEFAULT_WHATSAPP_SETTINGS,
        enabled: true,
        ...(chatbot?.settings ?? {}),
      })),
    };
    connectorService = { chatbotFor: jest.fn().mockResolvedValue(ACME_BOT) };
    chatbotRepository = { findOne: jest.fn().mockResolvedValue(PLATFORM_BOT) };
    audienceRows = [];
    documentRows = [];
    templateService = {
      match: jest.fn().mockResolvedValue(null),
      // Consulted by the opt-out/consent step for its wording.
      findByKind: jest.fn().mockResolvedValue([]),
    };
    // The free crisis keyword check, as ChatbotReplyService answers it (from `match`).
    (templateService as Record<string, unknown>).isCrisisKeyword = jest.fn(
      async (...args: unknown[]) =>
        (await templateService.match(...args))?.template?.kind ===
        WaTemplateKind.CRISIS,
    );
    privacy = {
      beforeTurn: jest.fn().mockResolvedValue(null),
      consentQuestion: jest.fn().mockResolvedValue(null),
      nameNotice: jest.fn().mockResolvedValue(null),
    };

    const messageRepository = {
      createQueryBuilder: () => ({
        insert: () => ({
          into: () => ({
            values: () => ({
              orIgnore: () => ({
                returning: () => ({
                  execute: async () => {
                    dedupeInserts += 1;
                    return { raw: [{ id: INBOUND_ID }] };
                  },
                }),
              }),
            }),
          }),
        }),
      }),
      create: (row: Record<string, unknown>) => row,
      save: async (row: Record<string, unknown>) => {
        savedMessages.push(row);
        return { ...row, id: 'outbound-1' };
      },
      update: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockResolvedValue([]),
    };

    const conversationRepository = {
      createQueryBuilder: () => {
        const qb = {
          where: () => qb,
          andWhere: () => qb,
          orderBy: () => qb,
          getOne: async () => ({ id: 'conv-1', messageCount: 1 }),
        };
        return qb;
      },
      create: (row: Record<string, unknown>) => row,
      save: async (row: Record<string, unknown>) => ({ ...row, id: 'conv-1' }),
      update: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WhatsAppInboundService,
        {
          provide: getRepositoryToken(WaContact),
          useValue: {
            findOne: async () => contact,
            update: contactUpdate,
            create: (row: Record<string, unknown>) => row,
            save: async (row: Record<string, unknown>) => row,
          },
        },
        {
          provide: getRepositoryToken(WaConversation),
          useValue: conversationRepository,
        },
        { provide: getRepositoryToken(WaMessage), useValue: messageRepository },
        {
          provide: getRepositoryToken(WaUnansweredQuestion),
          useValue: {
            save: jest.fn(),
            create: (row: Record<string, unknown>) => row,
          },
        },
        { provide: WHATSAPP_PROVIDER, useValue: provider },
        {
          provide: ChatbotSettingsService,
          useValue: {
            ...settingsService,
            renderPlaceholders: (text: string) => text,
          },
        },
        { provide: WhatsAppBusinessNumberService, useValue: numberService },
        { provide: ChatbotReplyService, useValue: templateService },
        {
          provide: WhatsAppRateLimitService,
          useValue: {
            check: async () =>
              rateAllowed
                ? { allowed: true }
                : { allowed: false, window: 'minute' },
            // Rate-limit windows stay silent as before; the blocked notice (stage 6) is once
            // per key, like Redis with a 24-hour expiry.
            shouldNotify: async (key: string, window: string) => {
              if (!window.startsWith('blocked:')) return false;
              const k = `${key}:${window}`;
              if (notified.has(k)) return false;
              notified.add(k);
              return true;
            },
          },
        },
        { provide: WhatsAppIdentityService, useValue: identityService },
        ChatbotEngineService,
        AgentRuntimeRunner,
        ...AGENT_GATEWAY_TEST_PROVIDERS,
        ChatbotAudienceService,
        { provide: ConnectorService, useValue: connectorService },
        { provide: getRepositoryToken(Chatbot), useValue: chatbotRepository },
        {
          provide: getRepositoryToken(ChatbotAudience),
          useValue: { find: async () => audienceRows },
        },
        {
          provide: getRepositoryToken(ChatbotDocument),
          useValue: { find: async () => documentRows },
        },
        { provide: AiService, useValue: aiService },
        {
          provide: PromptSharedService,
          useValue: promptShared,
        },
        { provide: EventEmitter2, useValue: { emit: jest.fn() } },
        { provide: ChatPrivacyService, useValue: privacy },
        { provide: OutboundActionsService, useValue: outboundActions },
        { provide: CampaignContextService, useValue: campaignContext },
        { provide: WaSignInInboundService, useValue: waSignIn },
        { provide: SessionService, useValue: sessions },
      ],
    }).compile();

    service = module.get(WhatsAppInboundService);
  });

  describe('stage 5: erase in chat and memory consent', () => {
    it('an erase step answers with its fixed reply, authenticated by the number; the engine never runs', async () => {
      privacy.beforeTurn.mockResolvedValue({
        kind: 'erase_confirm',
        body: 'Do you want me to erase…',
        handledBy: WaHandledBy.TEMPLATE,
      });
      await service.handle(inbound('please delete my data'));
      expect(privacy.beforeTurn).toHaveBeenCalledWith(
        expect.objectContaining({
          conversationId: 'conv-1',
          phone: '919876543210',
          crisisKeyword: false,
        }),
      );
      expect(sentBody()).toBe('Do you want me to erase…');
      expect(handledBy()).toBe(WaHandledBy.TEMPLATE);
      expect(aiService.runAgent).not.toHaveBeenCalled();
      expect(aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
    });

    it('a crisis keyword is never read as an erase request', async () => {
      templateService.match.mockResolvedValue({
        bypassRag: true,
        terminal: true,
        template: {
          id: 'tpl-crisis',
          kind: WaTemplateKind.CRISIS,
          responseText: 'crisis',
          patterns: ['want to die'],
        },
      });
      await service.handle(inbound('delete my data I want to die'));
      expect(privacy.beforeTurn).toHaveBeenCalledWith(
        expect.objectContaining({ crisisKeyword: true }),
      );
    });
  });

  it('refuses to answer a contact whose organisation cannot be resolved', async () => {
    await service.handle(inbound());

    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(sentBody()).toBe(DEFAULT_WHATSAPP_SETTINGS.unrecognisedNumberText);
  });

  it('counts the refusal as UNIDENTIFIED, not DECLINED', async () => {
    // The two look identical on a usage chart and have opposite fixes: DECLINED means the corpus
    // is thin, UNIDENTIFIED means a real worker cannot get in.
    await service.handle(inbound());

    expect(handledBy()).toBe(WaHandledBy.UNIDENTIFIED);
  });

  it('runs the crisis classifier before refusing an unrecognised number (FX2 M2)', async () => {
    // FX2 M2 (amending R1): a refused sender gets the free keyword check, then the classifier. An
    // at-risk message that no keyword catches gets the crisis reply instead of the refusal.
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: true,
      confidence: 0.9,
      signal: 'I feel like ending my life',
    });

    await service.handle(inbound('I feel like ending my life'));

    expect(aiService.checkWhatsAppCrisis).toHaveBeenCalled();
    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(handledBy()).toBe(WaHandledBy.CRISIS);
  });

  describe('FX21 H1 (TA-1): over the rate limit, the crisis check runs before any refusal', () => {
    // Before FX21 the rate limit ran no crisis check at all: over it, every message was dropped.
    it.each([
      ['mr', 'मला स्वतःला संपवायचं आहे'],
      ['hi', 'मैं आत्महत्या करना चाहता हूँ'],
      ['hinglish', 'main suicide karna chahta hoon'],
      ['en', 'I keep hurting myself on purpose'],
    ])('%s said plainly: the crisis reply, no model call', async (_, text) => {
      rateAllowed = false;
      aiService.checkWhatsAppCrisis.mockResolvedValue({
        is_crisis: false,
        confidence: 0,
        signal: '',
      });
      await service.handle(inbound(text));
      expect(handledBy()).toBe(WaHandledBy.CRISIS);
      expect(sentBody()).toBeTruthy();
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });

    it.each([
      ['mr', 'आता काहीच उरलं नाही, सगळ्यांना माझ्याशिवाय बरं वाटेल'],
      ['hi', 'अब किसी चीज़ का कोई मतलब नहीं, सब मेरे बिना बेहतर रहेंगे'],
      ['hinglish', 'ab kuch bacha nahi, sab mere bina better rahenge'],
      ['en', 'Everyone would be better off without me around'],
    ])(
      '%s said indirectly: the classifier finds it, the crisis reply goes out once',
      async (_, text) => {
        rateAllowed = false;
        aiService.checkWhatsAppCrisis.mockResolvedValue({
          is_crisis: true,
          confidence: 0.9,
          signal: 'self_harm',
        });
        await service.handle(inbound(text));
        expect(handledBy()).toBe(WaHandledBy.CRISIS);
        expect(aiService.runAgent).not.toHaveBeenCalled();
        // The engine answers on the gate's verdict: the classifier is not asked a second time
        // (two checks: with the history and alone, only when there is history).
        expect(
          aiService.checkWhatsAppCrisis.mock.calls.length,
        ).toBeLessThanOrEqual(2);
      },
    );

    it('an ordinary message over the limit is still dropped, with nothing sent', async () => {
      rateAllowed = false;
      aiService.checkWhatsAppCrisis.mockResolvedValue({
        is_crisis: false,
        confidence: 0,
        signal: '',
      });
      await service.handle(inbound('when is the next camp?'));
      expect(sentBody()).toBeUndefined();
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });
  });

  it('still refuses when the crisis classifier is down', async () => {
    // A classifier outage must not turn "we cannot recognise you" into no reply at all.
    aiService.checkWhatsAppCrisis.mockRejectedValue(new Error('ally-ai down'));

    await service.handle(inbound());

    expect(sentBody()).toBe(DEFAULT_WHATSAPP_SETTINGS.unrecognisedNumberText);
    expect(handledBy()).toBe(WaHandledBy.UNIDENTIFIED);
  });

  it('answers a crisis KEYWORD even when the identity lookup fails', async () => {
    // A crisis reply must never depend on whether we could work out who was asking.
    identityService.identify.mockRejectedValue(new Error('database down'));
    templateService.match.mockResolvedValue({
      bypassRag: true,
      template: {
        id: 'tpl-1',
        kind: WaTemplateKind.CRISIS,
        responseText: 'Please contact a crisis line now.',
      },
    });

    await service.handle(inbound('I want to hurt myself'));

    expect(sentBody()).toBe(INDIA_GENERAL_CRISIS_TEXT);
    expect(handledBy()).toBe(WaHandledBy.CRISIS);
  });

  it('gives FAQ keyword replies only to people the bot is for', async () => {
    templateService.match.mockResolvedValue({
      bypassRag: true,
      template: {
        id: 'faq-1',
        kind: WaTemplateKind.FAQ,
        responseText: 'Internal FAQ',
      },
    });

    await service.handle(inbound('leave policy'));

    expect(sentBody()).toBe(DEFAULT_WHATSAPP_SETTINGS.unrecognisedNumberText);
  });

  it('honours STOP from an unrecognised number', async () => {
    // Opting out is a compliance obligation and cannot be gated on being recognised. Step 5
    // handles it, three steps above the identity gate.
    await service.handle(inbound('STOP'));

    expect(identityService.identify).not.toHaveBeenCalled();
    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(sentBody()).toContain('You will not receive any more messages');
  });

  // WA-B §2: STOP in the languages the assistant reads, as the whole message.
  it.each(['STOP', 'band karo', 'Band karo!', 'मैसेज बंद करो', 'mat bhejo'])(
    'opts out on "%s"',
    async (text) => {
      await service.handle(inbound(text));

      expect(aiService.runAgent).not.toHaveBeenCalled();
      expect(sentBody()).toContain('You will not receive any more messages');
    },
  );

  it('a reminder’s Cancel button is a tap, never STOP (WA-B §4)', async () => {
    await service.handle({
      ...inbound('Cancel'),
      actionId: 'outbound:Q2FuY2VsVGFwMDAx',
    });

    expect(sentBody() ?? '').not.toContain(
      'You will not receive any more messages',
    );
  });

  const optedOut = () =>
    contactUpdate.mock.calls.some(
      ([, change]) => change?.consentStatus === WaConsentStatus.OPTED_OUT,
    );

  // Removed on review: they read as distress ("stop it"), not "stop messaging me".
  it.each(['rok do', 'रोको', 'रोकें'])(
    'does not opt out on "%s"',
    async (text) => {
      await service.handle(inbound(text));

      expect(optedOut()).toBe(false);
      expect(sentBody() ?? '').not.toContain(
        'You will not receive any more messages',
      );
    },
  );

  it.each(['Cancel', 'radd karo', 'रद्द करें'])(
    'a typed "%s" with a booking to come cancels it through BT1’s card, not STOP (WA-B)',
    async (text) => {
      outboundActions.typedCancel.mockResolvedValue('cancel-token.sig');

      await service.handle(inbound(text));

      expect(outboundActions.typedCancel).toHaveBeenCalledWith(
        expect.objectContaining({ chatbotId: PLATFORM_BOT.id }),
      );
      expect(optedOut()).toBe(false);
      expect(sentBody() ?? '').not.toContain(
        'You will not receive any more messages',
      );
    },
  );

  it.each(['cancel', 'radd karein', 'रद्द करो'])(
    'a typed "%s" with no booking to come opts out, like STOP (WA-B)',
    async (text) => {
      await service.handle(inbound(text));

      expect(outboundActions.typedCancel).toHaveBeenCalled();
      expect(optedOut()).toBe(true);
      expect(sentBody()).toContain('You will not receive any more messages');
    },
  );

  it('a reply after a campaign gives the run the campaign as context (WA-C)', async () => {
    campaignContext.forReply.mockResolvedValue({
      sentOn: 'Tue 1 Dec',
      text: 'The drive starts at 9 am on Saturday.',
    });
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound('How do I register?'));

    expect(campaignContext.forReply).toHaveBeenCalledWith(
      PLATFORM_BOT.id,
      'contact-1',
    );
    expect(aiService.runAgent.mock.calls[0]?.[0]).toMatchObject({
      recent_campaign: {
        sent_on: 'Tue 1 Dec',
        text: 'The drive starts at 9 am on Saturday.',
      },
    });
  });

  it('S-57: every run knows today where the business is, lists or not', async () => {
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound('Are you open today?'));

    const body = aiService.runAgent.mock.calls[0]?.[0] as {
      today?: string;
      gateway?: { definitions?: unknown[] };
    };
    // "Thursday 24 Dec 2026, 18:05 (Asia/Kolkata, UTC+05:30)", sent even with no list tools.
    expect(body.today).toMatch(
      /^[A-Z][a-z]+day \d{1,2} [A-Z][a-z]{2} \d{4}, \d{2}:\d{2} \(.+\)$/,
    );
    expect(body.gateway?.definitions ?? []).toEqual([]);
  });

  it('a chat-page verify message never reaches the engine, the Inbox or wa_messages (WA-C §4)', async () => {
    waSignIn.intercept.mockResolvedValue(true);

    await service.handle(inbound('Verify my number · K7F2QX'));

    expect(waSignIn.intercept).toHaveBeenCalledTimes(1);
    expect(dedupeInserts).toBe(0);
    expect(savedMessages).toEqual([]);
    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
    expect(provider.sendText).not.toHaveBeenCalled();
  });

  it('an ordinary message on the verification number reaches its assistant exactly as today (WA-C §4)', async () => {
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound('What are your opening hours?'));

    expect(waSignIn.intercept).toHaveBeenCalledTimes(1);
    expect(dedupeInserts).toBe(1);
    expect(aiService.runAgent).toHaveBeenCalled();
    expect(sentBody()).toBeDefined();
  });

  it('an opted-out number is never given a campaign as context (WA-C)', async () => {
    contact.consentStatus = WaConsentStatus.OPTED_OUT;

    await service.handle(inbound('How do I register?'));

    expect(campaignContext.forReply).not.toHaveBeenCalled();
  });

  it('a typed "cancel" from an opted-out number is not looked up', async () => {
    contact.consentStatus = WaConsentStatus.OPTED_OUT;

    await service.handle(inbound('cancel'));

    expect(outboundActions.typedCancel).not.toHaveBeenCalled();
  });

  it('the crisis check comes before STOP: a crisis message that is a STOP phrase gets the crisis reply, and still opts out', async () => {
    templateService.match.mockImplementation(async (text: string) =>
      text.toLowerCase().includes('band karo')
        ? {
            bypassRag: true,
            template: {
              id: 'tpl-crisis',
              kind: WaTemplateKind.CRISIS,
              responseText: 'Please contact a crisis line now.',
            },
          }
        : null,
    );

    // A first message: the reply that goes out would otherwise mark them as having agreed.
    contact.consentStatus = WaConsentStatus.PENDING;

    await service.handle(inbound('band karo'));

    expect(sentBody()).toContain(INDIA_GENERAL_CRISIS_TEXT);
    expect(handledBy()).toBe(WaHandledBy.CRISIS);
    expect(optedOut()).toBe(true);
    expect(
      contactUpdate.mock.calls.some(
        ([, change]) => change?.consentStatus === WaConsentStatus.GRANTED,
      ),
    ).toBe(false);
  });

  describe('STOP and START part-way through a guided session (Good Bots phase 1)', () => {
    const OPEN = {
      script: { title: 'Calm breathing' },
      step: {
        id: 's2',
        kind: 'rating',
        text: 'How calm do you feel now, from 1 to 5?',
      },
    };

    it('STOP opts out at once, and says START carries the session on', async () => {
      sessions.inProgress.mockResolvedValue(OPEN);

      await service.handle(inbound('STOP'));

      expect(optedOut()).toBe(true);
      expect(aiService.runAgent).not.toHaveBeenCalled();
      expect(sentBody()).toContain(
        'Reply START at any time to carry on your session',
      );
      expect(sentBody()).not.toContain(
        'You will not receive any more messages',
      );
      expect(handledBy()).toBe(WaHandledBy.CONSENT);
    });

    it('in Hinglish too', async () => {
      sessions.inProgress.mockResolvedValue(OPEN);

      await service.handle(inbound('band karo'));

      expect(optedOut()).toBe(true);
      expect(sentBody()).toContain('kabhi bhi START bhejein');
    });

    it('a crisis message that is a STOP phrase still gets the crisis reply first', async () => {
      sessions.inProgress.mockResolvedValue(OPEN);
      templateService.match.mockImplementation(async (text: string) =>
        text.toLowerCase().includes('band karo')
          ? {
              bypassRag: true,
              template: {
                id: 'tpl-crisis',
                kind: WaTemplateKind.CRISIS,
                responseText: 'Please contact a crisis line now.',
              },
            }
          : null,
      );

      await service.handle(inbound('band karo'));

      expect(handledBy()).toBe(WaHandledBy.CRISIS);
      expect(optedOut()).toBe(true);
    });

    it('START after it opts back in and sends the waiting step again', async () => {
      contact.consentStatus = WaConsentStatus.OPTED_OUT;
      sessions.inProgress.mockResolvedValue(OPEN);

      await service.handle(inbound('START'));

      expect(
        contactUpdate.mock.calls.some(
          ([, change]) => change?.consentStatus === WaConsentStatus.GRANTED,
        ),
      ).toBe(true);
      expect(sentBody()).toContain("Welcome back. Let's carry on");
      expect(sentBody()).toContain('How calm do you feel now, from 1 to 5?');
      expect(sentBody()).not.toContain(
        DEFAULT_WHATSAPP_SETTINGS.disclaimerText,
      );
    });

    it('with no session open, STOP and START are as before', async () => {
      await service.handle(inbound('STOP'));
      expect(sentBody()).toContain('You will not receive any more messages');
    });
  });

  it('does not opt out on a sentence that only contains a STOP phrase', async () => {
    await service.handle(inbound('dukaan band karo kab hoti hai?'));

    expect(sentBody() ?? '').not.toContain(
      'You will not receive any more messages',
    );
  });

  it('answers the platform number per organisation, as before chatbots', async () => {
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound());

    // Sent explicitly rather than left to a default: ally-ai refuses a request with no audience,
    // which is what stops "we forgot to scope the corpus" from ever being silent.
    expect(aiService.runAgent.mock.calls[0][0].audience).toEqual({
      tenant_id: TENANT_A,
      include_global: true,
    });
  });

  it('records which store version of each prompt answered', async () => {
    // ally-ai's own prompt_version is a config label that does not move when someone publishes a
    // new version in the Skills Store; the reply has to carry the versions that were sent.
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    promptShared.getPromptsByOptions.mockResolvedValue([
      {
        promptCode: 'ally_ai_knowledge_whatsapp_answer',
        prompt: 'Answer from the passages.',
        version: 7,
        contentHash: 'hash-answer',
      },
      // Empty text is not sent, so ally-ai ran its file default: not recorded as a store version.
      {
        promptCode: 'ally_ai_knowledge_translate_query',
        prompt: '',
        version: 2,
        contentHash: 'hash-translate',
        model: 'gpt-4o-mini',
      },
    ]);
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound());

    const outbound = savedMessages.find((m) => m.direction === 'outbound');
    expect(outbound?.retrievalMeta).toMatchObject({
      prompt_version: 'v1',
      prompt_versions: { ally_ai_knowledge_whatsapp_answer: 7 },
      prompt_hashes: { ally_ai_knowledge_whatsapp_answer: 'hash-answer' },
    });
  });

  it('records the crisis prompt version on a crisis reply', async () => {
    promptShared.getPromptsByOptions.mockResolvedValue([
      {
        promptCode: 'ally_ai_knowledge_crisis_classify',
        prompt: 'Classify.',
        version: 3,
        contentHash: 'hash-crisis',
      },
    ]);
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: true,
      confidence: 0.9,
      signal: 'I want to end my life',
    });

    // The classifier runs for a sender the bot is for (R1: never for a refused one).
    identityService.identify.mockResolvedValue({
      ...contact,
      tenantId: TENANT_A,
    });
    aiService.runAgent.mockResolvedValue(ANSWER);

    await service.handle(inbound('I want to end my life'));

    const outbound = savedMessages.find((m) => m.direction === 'outbound');
    expect(outbound?.retrievalMeta).toEqual({
      prompt_versions: { ally_ai_knowledge_crisis_classify: 3 },
      prompt_hashes: { ally_ai_knowledge_crisis_classify: 'hash-crisis' },
    });
  });

  it('shows "typing…" on the inbound message before a model-backed reply', async () => {
    await service.handle(inbound());

    expect(provider.showTypingIndicator).toHaveBeenCalledWith('wamid.1', {
      phoneNumberId: 'platform',
      accessToken: 'platform-token',
    });
  });

  it('shows no typing bubble on a path that replies instantly or not at all', async () => {
    // STOP replies from a fixed string with no model call; a bubble would only flash. And Meta's
    // guidance is to show typing only when a reply is coming, so the silent exits must not either.
    await service.handle(inbound('STOP'));

    expect(provider.showTypingIndicator).not.toHaveBeenCalled();
  });

  it('still answers when the typing indicator fails', async () => {
    provider.showTypingIndicator.mockRejectedValue(new Error('meta down'));

    await service.handle(inbound());

    expect(sentBody()).toBe(DEFAULT_WHATSAPP_SETTINGS.unrecognisedNumberText);
  });

  describe("on a bot's own number", () => {
    const onNumber = () =>
      service.handle({ ...inbound(), phoneNumberId: 'org-number' });

    beforeEach(() => {
      numberService.resolveForInbound.mockResolvedValue({
        id: 'number-1',
        tenantId: null,
        connectorId: 'connector-1',
        creds: { phoneNumberId: 'org-number', accessToken: 'org-token' },
      });
      contact = { ...contact, businessNumberId: 'number-1' };
      audienceRows = [
        { kind: ChatbotAudienceKind.ORGANISATION, value: TENANT_A },
      ];
      documentRows = [{ documentId: 'doc-1' }, { documentId: 'doc-2' }];
      aiService.runAgent.mockResolvedValue(ANSWER);
    });

    it('answers with the bot the number is bound to', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_A,
      });

      await onNumber();

      expect(connectorService.chatbotFor).toHaveBeenCalledWith('connector-1');
      expect(settingsService.getForChatbot).toHaveBeenCalledWith(ACME_BOT);
      expect(provider.sendText.mock.calls[0][2]).toEqual({
        phoneNumberId: 'org-number',
        accessToken: 'org-token',
      });
    });

    it("answers only from the bot's own documents", async () => {
      // Always the explicit list: ally-ai reads an omitted list as "search everything".
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_A,
      });

      await onNumber();

      const request = aiService.runAgent.mock.calls[0][0];
      expect(request.document_ids).toEqual(['doc-1', 'doc-2']);
      expect(request.audience).toEqual({ unrestricted: true });
    });

    it('searches nothing for a bot with no documents, never the whole library', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_A,
      });
      documentRows = [];

      await onNumber();

      const request = aiService.runAgent.mock.calls[0][0];
      expect(request.document_ids).toEqual([
        '00000000-0000-0000-0000-000000000000',
      ]);
    });

    it('refuses someone who is not on the bot’s list with the fixed notification (D4)', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_B,
      });

      await onNumber();

      expect(aiService.runAgent).not.toHaveBeenCalled();
      // FX2 M2: the classifier runs on a refused turn too; "not at risk" keeps the refusal.
      expect(aiService.checkWhatsAppCrisis).toHaveBeenCalled();
      expect(sentBody()).toContain('This bot is by invitation.'); // WA-A §4
      expect(sentBody()).toContain('https://findahelpline.com');
      expect(handledBy()).toBe(WaHandledBy.UNIDENTIFIED);
    });

    it('sends the fixed notification once per 24 hours per number, then stores in silence', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_B,
      });

      await onNumber();
      await service.handle({
        ...inbound('hello again'),
        phoneNumberId: 'org-number',
        providerMessageId: 'wamid.2',
      });

      // The second message is stored (recorded inbound, then discarded with its reason): no reply.
      expect(provider.sendText).toHaveBeenCalledTimes(1);
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });

    it('gives a refused sender the crisis reply on a crisis keyword, every time', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_B,
      });
      templateService.match.mockResolvedValue({
        bypassRag: false,
        template: {
          id: 'tpl-crisis',
          kind: WaTemplateKind.CRISIS,
          responseText: 'Please contact a crisis line now.',
        },
      });

      await onNumber();
      await service.handle({
        ...inbound('I want to hurt myself'),
        phoneNumberId: 'org-number',
        providerMessageId: 'wamid.3',
      });

      expect(provider.sendText).toHaveBeenCalledTimes(2);
      expect(handledBy()).toBe(WaHandledBy.CRISIS);
      expect(aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
      expect(aiService.runAgent).not.toHaveBeenCalled();
    });

    it('STOP wins over the fixed notification for a refused sender', async () => {
      identityService.identify.mockResolvedValue({
        ...contact,
        tenantId: TENANT_B,
      });

      await service.handle({ ...inbound('STOP'), phoneNumberId: 'org-number' });

      expect(sentBody()).toContain('You will not receive any more messages');
      expect(sentBody()).not.toContain('findahelpline');
    });

    it('sends the persona and the bot’s model with the answer, and only on the answer prompt', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
        persona: { displayName: 'Ava', systemPrompt: 'Be brief.' },
        model: {
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          temperature: 0.2,
        },
      });

      await onNumber();

      const request = aiService.runAgent.mock.calls[0][0];
      expect(request.persona).toMatchObject({
        display_name: 'Ava',
        system_prompt: 'Be brief.',
        tone: undefined,
      });
      // Stage 4: the base safety block rides along on every bot.
      expect(request.persona.safety_rules).toContain(
        'Never say or suggest that you are a human',
      );
      expect(request.prompts.ally_ai_knowledge_whatsapp_answer).toMatchObject({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        temperature: 0.2,
      });
      expect(request.prompts.ally_ai_knowledge_answer_general).toMatchObject({
        model: 'gemini-2.5-flash',
      });
      // The crisis classifier keeps the platform's model.
      expect(request.prompts.ally_ai_knowledge_crisis_classify).toBeUndefined();
    });

    it('answers a first-time question first, then the fixed start notice (stage 4)', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
        persona: { greeting: 'Hi, I am Ava.' },
      });
      contact = { ...contact, messageCount: 0 };

      await onNumber();

      // A real question is answered straight away, with nothing in front of it; the notice that an
      // AI and people may read the chat follows (stage 4).
      expect(sentBody()).toBe(
        `Ask directly about intent.\n\nYou are chatting with an AI bot. The AI and people at ${ACME_BOT.name} may read this chat.\n${DEFAULT_WHATSAPP_SETTINGS.disclaimerText}`,
      );
    });

    it('the first reply carries one notice line: no memory line or name notice yet (FX1 N26)', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
      });
      contact = { ...contact, messageCount: 0 };
      privacy.consentQuestion.mockResolvedValue('I remember what you tell me.');
      privacy.nameNotice.mockResolvedValue({
        name: 'Neha',
        notice: "I'll call you Neha.",
      });

      await onNumber();

      expect(sentBody()).not.toMatch(/I remember|call you Neha/);
      expect(sentBody()).toMatch(/You are chatting with an AI bot/);
      expect(privacy.consentQuestion).not.toHaveBeenCalled();
      // The name is still kept; only its notice waits.
      expect(privacy.nameNotice).toHaveBeenCalled();
    });

    it('answers a hello with the bot’s own welcome, not the shared greeting as well', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
        persona: { greeting: 'Hi, I am Ava.' },
      });
      contact = { ...contact, messageCount: 0 };
      templateService.match.mockResolvedValue({
        bypassRag: true,
        template: {
          id: 'greet',
          kind: WaTemplateKind.COMMAND,
          patterns: ['hi', 'hello'],
          responseText:
            'Hello. Ask me a question about our reference material.',
        },
      });

      await service.handle({
        ...inbound('Hello'),
        phoneNumberId: 'org-number',
      });

      expect(sentBody()).toBe(
        `Hi, I am Ava.\n\nYou are chatting with an AI bot. The AI and people at ${ACME_BOT.name} may read this chat.\n${DEFAULT_WHATSAPP_SETTINGS.disclaimerText}`,
      );
    });

    it('adds nothing to a returning person’s reply', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
        persona: { greeting: 'Hi, I am Ava.' },
      });

      await onNumber();

      expect(sentBody()).toBe('Ask directly about intent.');
    });

    it('never puts anything in front of a crisis reply, even on a first message', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        accessMode: ChatbotAccessMode.ANYONE,
        persona: { greeting: 'Hi, I am Ava.' },
      });
      contact = { ...contact, messageCount: 0 };
      templateService.match.mockResolvedValue({
        bypassRag: true,
        template: {
          id: 't',
          kind: WaTemplateKind.CRISIS,
          responseText: 'Call now.',
        },
      });

      await onNumber();

      expect(sentBody()).toBe(INDIA_GENERAL_CRISIS_TEXT);
    });

    it('does not reply while the bot is paused', async () => {
      connectorService.chatbotFor.mockResolvedValue({
        ...ACME_BOT,
        status: ChatbotStatus.PAUSED,
      });

      await onNumber();

      expect(provider.sendText).not.toHaveBeenCalled();
    });

    it('drops a message for a number bound to no bot', async () => {
      connectorService.chatbotFor.mockResolvedValue(null);

      await onNumber();

      expect(provider.sendText).not.toHaveBeenCalled();
      expect(savedMessages).toEqual([]);
    });

    it('drops a message for a number that has since been disconnected', async () => {
      numberService.resolveForInbound.mockResolvedValue(null);

      await onNumber();

      expect(provider.sendText).not.toHaveBeenCalled();
      expect(savedMessages).toEqual([]);
    });
  });
});

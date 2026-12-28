import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { FIND_A_HELPLINE_URL, OWNER_CREDITS_TEXT } from '../blocked-notice';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const CONVERSATION = '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60';

/**
 * Stage 6 in the engine (R1, D3, D4): a blocked turn (out of credits, or a sender not on the list)
 * makes NO model call — neither the agent nor the crisis classifier. The free keyword crisis check
 * runs first; a match gets the crisis reply and is recorded with `markBlockedCrisis`. Otherwise the
 * fixed notification: the chatbot's crisis information (its own numbers first, then the
 * findahelpline.com link) and, for an unlisted sender, that access is by invitation.
 */
describe('ChatbotEngineService: credits and blocked states (stage 6)', () => {
  const setup = (
    verdict: string | null,
    opts: {
      keyword?: boolean;
      canChat?: boolean;
      helpline?: string;
      atRisk?: boolean;
    } = {},
  ) => {
    const aiService = engineAiService(ANSWER, ANSWER);
    // FX2 M2: the classifier now runs on blocked turns, so it says "not at risk" unless asked.
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: Boolean(opts.atRisk),
      confidence: opts.atRisk ? 0.95 : 0,
      signal: opts.atRisk ? 'self_harm' : '',
    });
    const replyService = {
      match: jest.fn().mockResolvedValue(
        opts.keyword
          ? {
              bypassRag: false,
              template: {
                id: 't-crisis',
                kind: WaTemplateKind.CRISIS,
                responseText: '',
              },
            }
          : null,
      ),
    };
    const limits = {
      checkTurn: jest.fn().mockResolvedValue(verdict),
      releaseTurn: jest.fn().mockResolvedValue(undefined),
    };
    const blockedCrisis = {
      markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService,
      limits,
      blockedCrisis,
      canChat: opts.canChat ?? true,
    });
    const turn = (
      text = 'What are your hours?',
      language = 'en',
    ): ChatTurn => ({
      chatbot: chatbotFixture({
        name: 'Sunrise Clinic',
        settings: opts.helpline ? { helplineNumbers: opts.helpline } : {},
      }),
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        crisisClassifierEnabled: true,
        helplineNumbers: '+91 99999 99999 (platform default, never shown here)',
      },
      text,
      language,
      history: [],
      sender: {
        externalId: '+919800000001',
        label: 'contact ending 0001',
        phone: '+919800000001',
      },
      channel: { type: 'whatsapp' },
      conversationId: CONVERSATION,
      providerMessageId: 'wamid.1',
    });
    return { engine, aiService, limits, blockedCrisis, replyService, turn };
  };

  // FX2 M2: no agent and no answer on a blocked turn; the crisis classifier runs once.
  const noModel = (ai: ReturnType<typeof engineAiService>) => {
    expect(ai.runAgent).not.toHaveBeenCalled();
    expect(ai.checkWhatsAppCrisis).toHaveBeenCalledTimes(1);
    expect(ai.answerKnowledgeQuestion).not.toHaveBeenCalled();
  };

  it('out of credits: the fixed notification with only the findahelpline link, no model call', async () => {
    const h = setup('out_of_credits');
    const decision = await h.engine.respond(h.turn());
    expect(decision).toMatchObject({
      handledBy: WaHandledBy.RATE_LIMITED,
      limited: 'out_of_credits',
      blocked: 'OUT_OF_CREDITS',
    });
    expect(decision.body).toContain(FIND_A_HELPLINE_URL);
    expect(decision.body).not.toContain('99999');
    noModel(h.aiService);
  });

  // FX2 M10 (TF3): the customer had no way to reach the organisation.
  it('FX2 M10: an empty budget reads like the paused page and names who to contact, then the crisis lines', async () => {
    const h = setup('out_of_credits');
    (h.engine as any).documentRepository.manager = {
      query: jest.fn(async (sql: string) =>
        sql.includes('bot_drafts')
          ? [
              {
                learned: {
                  facts: [
                    { section: 'location', text: 'Call us on +91 98765 43210' },
                  ],
                },
              },
            ]
          : [],
      ),
    };
    const decision = await h.engine.respond(h.turn());
    expect(decision.body).toMatch(
      /^This bot isn't available right now\. Please contact Sunrise Clinic: .*98765.*\. /,
    );
    expect(decision.body).toContain(FIND_A_HELPLINE_URL);
    expect(decision.body).not.toContain('99999');
  });

  it("puts the builder's own numbers first when set", async () => {
    const h = setup('out_of_credits', { helpline: 'Sunrise line 1800 000' });
    const body = (await h.engine.respond(h.turn())).body;
    expect(body.indexOf('Sunrise line 1800 000')).toBeGreaterThan(-1);
    expect(body.indexOf('Sunrise line 1800 000')).toBeLessThan(
      body.indexOf(FIND_A_HELPLINE_URL),
    );
  });

  it('replies in the person’s language', async () => {
    const h = setup('out_of_credits');
    const body = (await h.engine.respond(h.turn('आपका समय क्या है?', 'hi')))
      .body;
    expect(body).toContain('यह बॉट');
    expect(body).toContain(FIND_A_HELPLINE_URL);
  });

  it('a crisis keyword on an out-of-credits chatbot gets the crisis reply and is flagged, with no model call', async () => {
    const h = setup('out_of_credits', { keyword: true });
    const decision = await h.engine.respond(h.turn('I want to kill myself'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.templateId).toBe('t-crisis');
    expect(decision.blocked).toBe('OUT_OF_CREDITS');
    expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalledWith(
      'bot-1',
      CONVERSATION,
      'OUT_OF_CREDITS',
    );
    // FX2 M2: a keyword answers at once, with no classifier wait.
    expect(h.aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
    expect(h.aiService.runAgent).not.toHaveBeenCalled();
  });

  it('FX2 M2: an at-risk message with no keyword gets the crisis reply at $0, and the chat is marked', async () => {
    const h = setup('out_of_credits', { atRisk: true });
    const decision = await h.engine.respond(
      h.turn('I feel like ending my life'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.blocked).toBe('OUT_OF_CREDITS');
    expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalled();
    noModel(h.aiService);
  });

  it('FX2 M2: a sender not on the list who is at risk gets the crisis reply', async () => {
    const h = setup(null, { canChat: false, atRisk: true });
    const decision = await h.engine.respond(
      h.turn('I feel like ending my life'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.blocked).toBe('REMOVED_FROM_LIST');
  });

  it('the owner testing at $0 is told to contact Ally, with no model call', async () => {
    const h = setup('owner_credits');
    const decision = await h.engine.respond(h.turn());
    expect(decision.body).toBe(OWNER_CREDITS_TEXT);
    expect(decision.blocked).toBeUndefined();
    noModel(h.aiService);
  });

  it("WA-A §4: the refusal names the organisation's own contact from its sources", async () => {
    const h = setup(null, { canChat: false });
    (h.engine as any).documentRepository.manager = {
      query: jest.fn(async (sql: string) =>
        sql.includes('bot_drafts')
          ? [
              {
                learned: {
                  facts: [
                    { section: 'location', text: 'Call us on +91 98765 43210' },
                  ],
                },
              },
            ]
          : [],
      ),
    };
    const decision = await h.engine.respond(
      h.turn('मुझे अपॉइंटमेंट चाहिए', 'hi'),
    );
    expect(decision.body).toMatch(
      /^यह बॉट केवल आमंत्रित लोगों के लिए है। कृपया Sunrise Clinic से .*98765.* पर संपर्क करें।/,
    );
    expect(decision.body).toContain('14416');
  });

  it('a sender not on the list: invitation line plus crisis information, no model call (D4, R1)', async () => {
    const h = setup(null, { canChat: false });
    const decision = await h.engine.respond(h.turn());
    expect(decision.handledBy).toBe(WaHandledBy.UNIDENTIFIED);
    expect(decision.blocked).toBe('REMOVED_FROM_LIST');
    // WA-A §4: says who to ask; no contact in its sources, so the organisation alone.
    expect(decision.body).toContain(
      'This bot is by invitation. Please contact Sunrise Clinic.',
    );
    // Never a helpline as "who to contact" (the platform default is in the merged settings).
    expect(decision.body).not.toContain('99999');
    expect(decision.body).toContain(FIND_A_HELPLINE_URL);
    noModel(h.aiService);
  });

  it('a crisis keyword from a sender not on the list gets the crisis reply and is flagged', async () => {
    const h = setup(null, { canChat: false, keyword: true });
    const decision = await h.engine.respond(h.turn('suicide'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.blocked).toBe('REMOVED_FROM_LIST');
    expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalledWith(
      'bot-1',
      CONVERSATION,
      'REMOVED_FROM_LIST',
    );
    // FX2 M2: a keyword answers at once, with no classifier wait.
    expect(h.aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
    expect(h.aiService.runAgent).not.toHaveBeenCalled();
  });

  it('FX2 M15: a run that fails (ally-ai down) gives its hold back at once', async () => {
    const h = setup(null);
    h.aiService.runAgent.mockRejectedValue(new Error('connect ECONNREFUSED'));
    h.aiService.answerKnowledgeQuestion.mockRejectedValue(
      new Error('connect ECONNREFUSED'),
    );
    const decision = await h.engine.respond(h.turn());
    expect(decision.handledBy).toBe(WaHandledBy.ERROR);
    await new Promise((resolve) => setImmediate(resolve));
    expect(h.limits.releaseTurn).toHaveBeenCalled();
  });

  it('SV3-42: a reply that used a model gives back what it did not use once it is sent', async () => {
    const h = setup(null);
    const decision = await h.engine.respond(h.turn());
    expect(decision.handledBy).not.toBe(WaHandledBy.ERROR);
    await new Promise((resolve) => setImmediate(resolve));
    expect(h.limits.releaseTurn).toHaveBeenCalled();
  });

  it('passes the sender, per-user limits and time zone to the gate', async () => {
    const h = setup(null);
    await h.engine.respond(h.turn());
    expect(h.limits.checkTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        chatbotId: 'bot-1',
        sender: expect.objectContaining({ phone: '+919800000001' }),
      }),
    );
    // An unblocked turn keeps its full safety net: the classifier still runs.
    expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalled();
  });
});

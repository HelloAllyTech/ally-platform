import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const CRISIS_TEXT = 'Crisis line: 14416';
/** CR4: every reason the credits gate refuses a person's turn (credits are the only limit). */
const REASONS = [
  'budget_empty',
  'pool_empty',
  'person_share',
  'person_daily',
  'person_monthly',
  'account_suspended',
] as const;
type Reason = (typeof REASONS)[number];

/**
 * Credits in the engine (CR4: the only limit): at any refusal no run starts — the person gets a
 * fixed, honest reply with no agent call — and a crisis KEYWORD still gets the crisis reply.
 * FX2 M2 (amending R1): the crisis classifier runs at every limit too; the agent never does.
 */
describe('ChatbotEngineService: credits limits (CR4)', () => {
  const setup = (
    reason: Reason | null,
    opts: { crisis?: boolean; keyword?: boolean } = {},
  ) => {
    const aiService = engineAiService(ANSWER, ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: Boolean(opts.crisis),
      confidence: opts.crisis ? 0.95 : 0,
      signal: opts.crisis ? 'self_harm' : '',
    });
    const replyService = {
      match: jest.fn().mockResolvedValue(
        opts.keyword
          ? {
              bypassRag: true,
              template: {
                id: 't-crisis',
                kind: WaTemplateKind.CRISIS,
                responseText: '',
              },
            }
          : null,
      ),
    };
    // The gate stamps its reason on the run's usage context and answers out_of_credits.
    const limits = {
      checkTurn: jest.fn(
        async (input: { context?: { creditBlockReason?: string } }) => {
          if (!reason) return null;
          if (input.context) input.context.creditBlockReason = reason;
          return 'out_of_credits';
        },
      ),
    };
    const documents = {
      find: jest.fn().mockResolvedValue([{ documentId: 'doc-1' }]),
      manager: { query: jest.fn().mockResolvedValue([{ name: 'Asha' }]) },
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService,
      limits,
      documents,
    });
    const turn = (
      text = 'How much is a session?',
      language = 'en',
    ): ChatTurn => ({
      chatbot: chatbotFixture({ name: 'Sunrise Clinic' }),
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        crisisEscalationText: CRISIS_TEXT,
        crisisClassifierEnabled: true,
        helplineNumbers: '+91 90000 00001',
      },
      text,
      language,
      history: [],
      sender: { externalId: 'v1', label: 'visitor' },
      channel: { type: 'whatsapp' },
      conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
      providerMessageId: 'wamid.1',
    });
    return { engine, aiService, limits, turn, replyService };
  };

  it('answers as before when nothing is limited', async () => {
    const h = setup(null);
    const decision = await h.engine.respond(h.turn());
    expect(decision.limited).toBeUndefined();
    expect(h.aiService.runAgent).toHaveBeenCalled();
  });

  // FX2 M2 (Stop 1, approved 3 Dec): at every limit the crisis classifier runs after the free
  // keywords; the agent never does. Every reply a person can get carries the crisis lines.
  it.each(REASONS)(
    'at %s: a fixed reply, no agent call; the crisis classifier still runs (FX2 M2)',
    async (reason) => {
      const h = setup(reason);
      const decision = await h.engine.respond(h.turn());
      expect(decision).toMatchObject({
        handledBy: WaHandledBy.RATE_LIMITED,
        limited: 'out_of_credits',
      });
      expect(decision.body).not.toMatch(/\$/);
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
      expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(1);
      expect(h.replyService.match).toHaveBeenCalledTimes(1);
      expect(decision.body).toContain('https://findahelpline.com');
      expect(decision.bodyWithoutCrisisLines).toBeTruthy();
      expect(decision.body.startsWith(decision.bodyWithoutCrisisLines!)).toBe(
        true,
      );
    },
  );

  it.each(REASONS)(
    'at %s: an at-risk verdict with no keyword gets the crisis reply (FX2 M2)',
    async (reason) => {
      const h = setup(reason, { crisis: true });
      const decision = await h.engine.respond(
        h.turn('I feel like ending my life'),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(1);
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
    },
  );

  it.each(REASONS)(
    'at %s: a keyword phrase is answered with no classifier wait (FX2 M2)',
    async (reason) => {
      const h = setup(reason, { keyword: true, crisis: true });
      const decision = await h.engine.respond(h.turn('suicide'));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(h.aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
    },
  );

  it.each(REASONS)(
    'at %s: a classifier outage still sends the limit reply with the crisis lines (FX2 M2)',
    async (reason) => {
      const h = setup(reason);
      h.aiService.checkWhatsAppCrisis.mockRejectedValue(new Error('timeout'));
      const decision = await h.engine.respond(
        h.turn('I feel like ending my life'),
      );
      expect(decision.handledBy).toBe(WaHandledBy.RATE_LIMITED);
      expect(decision.body).toContain('https://findahelpline.com');
    },
  );

  // FX2 M10: who to contact comes only from the organisation's own sources, never a helpline; this
  // fixture has none, so the sentence ends "directly".
  it('an empty budget or pool names the business (T41)', async () => {
    for (const reason of ['budget_empty', 'pool_empty'] as const) {
      const h = setup(reason);
      const decision = await h.engine.respond(h.turn());
      expect(decision.bodyWithoutCrisisLines).toBe(
        "This assistant isn't available right now. Please contact Sunrise Clinic directly.",
      );
    }
  });

  it('an invited person at their share gets C1 (TEXTS-CR4, approved 4 Dec)', async () => {
    const h = setup('person_share');
    const decision = await h.engine.respond(h.turn());
    expect(decision.bodyWithoutCrisisLines).toBe(
      "You've used your share for this assistant. Please ask Sunrise Clinic to add more.",
    );
    expect(decision.body).toContain('https://findahelpline.com');
  });

  it('a visitor at the per-visitor cap gets C2 (day) or C3 (month)', async () => {
    const day = setup('person_daily');
    expect((await day.engine.respond(day.turn())).bodyWithoutCrisisLines).toBe(
      "You've reached today's limit for this assistant. Please try again tomorrow, or contact Sunrise Clinic directly.",
    );
    const month = setup('person_monthly');
    expect(
      (await month.engine.respond(month.turn())).bodyWithoutCrisisLines,
    ).toBe(
      "You've reached this month's limit for this assistant. Please try again next month, or contact Sunrise Clinic directly.",
    );
  });

  it('replies in the person’s language', async () => {
    const h = setup('budget_empty');
    const decision = await h.engine.respond(h.turn('सत्र कितने का है?', 'hi'));
    expect(decision.body).toContain('यह सहायक अभी उपलब्ध नहीं है');
    const share = setup('person_share');
    expect(
      (await share.engine.respond(share.turn('सत्र कितने का है?', 'hi'))).body,
    ).toContain('अपना हिस्सा पूरा इस्तेमाल कर लिया है');
  });

  it('passes the assistant’s sharing and an anonymous visitor’s id to the gate', async () => {
    const h = setup(null);
    await h.engine.respond(h.turn());
    expect(h.limits.checkTurn).toHaveBeenCalledWith(
      expect.objectContaining({
        sender: expect.objectContaining({ visitorId: 'v1' }),
      }),
    );
  });
});

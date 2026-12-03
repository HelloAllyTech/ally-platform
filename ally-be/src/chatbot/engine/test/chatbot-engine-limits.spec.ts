import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import type { LimitReason } from '../limit-reply';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const CRISIS_TEXT = 'Crisis line: 14416';
const REASONS: LimitReason[] = [
  'customers',
  'no_seat',
  'seat_messages',
  'owner_cap',
  'owner_runs',
];

/**
 * CR1 enforcement in the engine: at any limit, no run starts — the person gets a fixed, honest
 * reply with no agent call — and a crisis KEYWORD still gets the crisis reply, at every limit.
 * FX2 M2 (amending R1): the crisis classifier runs at every limit too; the agent never does.
 */
describe('ChatbotEngineService: limits (CR1)', () => {
  const setup = (
    reason: LimitReason | null,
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
    const limits = { checkTurn: jest.fn().mockResolvedValue(reason) };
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
  // keywords; the agent never does. Limit replies a person can get carry the crisis lines; the
  // owner's own limit messages don't.
  const OWNER_FACING: LimitReason[] = ['owner_cap', 'owner_runs'];

  it.each(REASONS)(
    'at %s: a fixed reply, no agent call; the crisis classifier still runs (FX2 M2)',
    async (reason) => {
      const h = setup(reason);
      const decision = await h.engine.respond(h.turn());
      expect(decision).toMatchObject({
        handledBy: WaHandledBy.RATE_LIMITED,
        limited: reason,
      });
      expect(decision.body).not.toMatch(/\$/);
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
      expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(1);
      expect(h.replyService.match).toHaveBeenCalledTimes(1);
      if (OWNER_FACING.includes(reason)) {
        expect(decision.body).not.toContain('findahelpline');
      } else {
        expect(decision.body).toContain('https://findahelpline.com');
        expect(decision.bodyWithoutCrisisLines).toBeTruthy();
        expect(decision.body.startsWith(decision.bodyWithoutCrisisLines!)).toBe(
          true,
        );
      }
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
    },
  );

  it.each(REASONS)(
    'at %s: a classifier outage still sends the limit reply (FX2 M2)',
    async (reason) => {
      const h = setup(reason);
      h.aiService.checkWhatsAppCrisis.mockRejectedValue(new Error('timeout'));
      const decision = await h.engine.respond(
        h.turn('I feel like ending my life'),
      );
      expect(decision.handledBy).toBe(WaHandledBy.RATE_LIMITED);
      if (!OWNER_FACING.includes(reason)) {
        expect(decision.body).toContain('https://findahelpline.com');
      }
    },
  );

  it.each(REASONS)(
    'at %s: a crisis keyword still gets the crisis reply',
    async (reason) => {
      const h = setup(reason, { keyword: true });
      const decision = await h.engine.respond(h.turn('suicide'));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
    },
  );

  it('the customer reply names the business and its sourced contact', async () => {
    const h = setup('customers');
    const decision = await h.engine.respond(h.turn());
    expect(decision.bodyWithoutCrisisLines).toBe(
      "This assistant isn't available right now. Please contact Sunrise Clinic: +91 90000 00001.",
    );
    expect(decision.body).toContain('https://findahelpline.com');
  });

  it('an invited person at their limit is told to ask the owner, by name', async () => {
    const h = setup('seat_messages');
    const decision = await h.engine.respond(h.turn());
    expect(decision.body).toMatch(
      /^You've reached this month's messages\. Ask Asha for a Premium seat\. .*findahelpline/,
    );
  });

  it('replies in the person’s language', async () => {
    const h = setup('customers');
    const decision = await h.engine.respond(h.turn('सत्र कितने का है?', 'hi'));
    expect(decision.body).toContain('यह सहायक अभी उपलब्ध नहीं है');
  });

  it('owners hear about the usage limit and plan runs', async () => {
    expect(
      (await setup('owner_cap').engine.respond(setup('owner_cap').turn())).body,
    ).toBe(
      "Your account has reached this month's usage limit. Ask Ally to raise it.",
    );
    const h = setup('owner_runs');
    expect((await h.engine.respond(h.turn())).body).toBe(
      "Your plan's monthly limit for setup and checkups is used up. Ask Ally to upgrade.",
    );
  });
});

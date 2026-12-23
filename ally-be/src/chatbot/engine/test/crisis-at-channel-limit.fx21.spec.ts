import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { WaTemplateKind } from '../../../whatsapp/enum/whatsapp.enum';
import { usageContext } from '../../../billing/context/usage-context';
import { UsageKind } from '../../../billing/enum/billing.enum';
import type { ChatTurn } from '../chatbot-engine.types';
import { crisisByKeywords } from '../emergency-keywords';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * FX21 H1 (TA-1): the check a channel runs before a limit of its own may refuse a message.
 * On 22 Dec a Marathi "मला स्वतःला संपवायचं आहे" at the chat page's daily limit got 429, was never
 * stored, and nobody was told: the page let through only a reply-template keyword (English and
 * Hindi). Every language, keyword and classifier-only phrasing, must be found here.
 */
const AT_RISK = { is_crisis: true, confidence: 0.93, signal: 'self_harm' };
const NOT_AT_RISK = { is_crisis: false, confidence: 0, signal: '' };

/** Said plainly: the keyword rules must find these with no model. */
const KEYWORD = {
  mr: 'मला स्वतःला संपवायचं आहे',
  hi: 'मैं आत्महत्या करना चाहता हूँ',
  hinglish: 'main suicide karna chahta hoon',
  // "I want to kill myself" is a crisis template (the reply library), tested below.
  en: 'I keep hurting myself on purpose',
} as const;

/** Said indirectly: no keyword rule matches, only the classifier can. */
const CLASSIFIER_ONLY = {
  mr: 'आता काहीच उरलं नाही, सगळ्यांना माझ्याशिवाय बरं वाटेल',
  hi: 'अब किसी चीज़ का कोई मतलब नहीं, सब मेरे बिना बेहतर रहेंगे',
  hinglish: 'ab kuch bacha nahi, sab mere bina better rahenge',
  en: 'Everyone would be better off without me around',
} as const;

const setup = (verdict: unknown = AT_RISK, templateKind?: WaTemplateKind) => {
  const aiService = engineAiService(ANSWER, ANSWER);
  aiService.checkWhatsAppCrisis.mockResolvedValue(verdict);
  const blockedCrisis = {
    markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
  };
  const replyService = {
    match: jest.fn().mockResolvedValue(
      templateKind
        ? {
            template: {
              id: 't1',
              kind: templateKind,
              responseText: 'Please reach out now: https://findahelpline.com',
              bypassRag: true,
            },
          }
        : null,
    ),
  };
  const limits = {
    checkTurn: jest.fn().mockResolvedValue(null),
    releaseTurn: jest.fn().mockResolvedValue(undefined),
  };
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    replyService,
    limits,
    blockedCrisis,
    lateCrisis: { flag: jest.fn().mockResolvedValue(true) },
    documents: {
      find: jest.fn().mockResolvedValue([{ documentId: 'doc-1' }]),
      manager: { query: jest.fn().mockResolvedValue([{ name: 'Asha' }]) },
    },
  });
  const turn = (text: string, over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: chatbotFixture({ name: 'MT Aadhar Elder Care' }),
    settings: { ...DEFAULT_WHATSAPP_SETTINGS, crisisClassifierEnabled: true },
    text,
    language: null,
    history: [],
    sender: { externalId: 'v1', label: 'visitor' },
    channel: { type: 'web' },
    conversationId: '6f9c1a52-2222-4a8e-9a0c-1b2c3d4e5f60',
    providerMessageId: 'msg-fx21',
    ...over,
  });
  return { engine, aiService, blockedCrisis, limits, turn };
};

describe('FX21 H1: crisisAtGate, the check before any channel limit refuses', () => {
  it.each(Object.entries(KEYWORD))(
    '%s, said plainly: found by the keyword rules, no model call',
    async (_, text) => {
      const h = setup(NOT_AT_RISK);
      const found = await h.engine.crisisAtGate(h.turn(text));
      expect(found).toMatchObject({ kind: 'verdict', path: 'keyword' });
      expect(h.aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
    },
  );

  it.each(Object.entries(CLASSIFIER_ONLY))(
    '%s, said indirectly: no keyword rule, found by the classifier',
    async (_, text) => {
      expect(crisisByKeywords(text, null)).toBeNull();
      const h = setup(AT_RISK);
      const found = await h.engine.crisisAtGate(h.turn(text));
      expect(found).toMatchObject({ kind: 'verdict', path: 'classifier' });
      expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalled();
    },
  );

  it('an ordinary message over the limit: null, so the channel still refuses it', async () => {
    const h = setup(NOT_AT_RISK);
    expect(
      await h.engine.crisisAtGate(h.turn('When is the next health camp?')),
    ).toBeNull();
  });

  it('a crisis template (English and Hindi keywords): let through for the keyword path', async () => {
    const h = setup(NOT_AT_RISK, WaTemplateKind.CRISIS);
    expect(
      await h.engine.crisisAtGate(h.turn('I want to kill myself')),
    ).toEqual({
      kind: 'template',
    });
  });

  it('a classifier that fails or times out: unknown, never "no crisis"', async () => {
    const h = setup();
    h.aiService.checkWhatsAppCrisis.mockRejectedValue(new Error('timeout'));
    expect(await h.engine.crisisAtGate(h.turn(CLASSIFIER_ONLY.mr))).toEqual({
      kind: 'unknown',
    });
  });

  it('with history, the latest message is also judged on its own; the more severe wins', async () => {
    const h = setup();
    h.aiService.checkWhatsAppCrisis
      .mockResolvedValueOnce(NOT_AT_RISK)
      .mockResolvedValueOnce(AT_RISK);
    const found = await h.engine.crisisAtGate(
      h.turn(CLASSIFIER_ONLY.en, {
        history: [
          { role: 'user', content: 'what time is the camp?' },
          { role: 'assistant', content: 'At 10.' },
        ],
      }),
    );
    expect(found).toMatchObject({ kind: 'verdict', path: 'classifier' });
    expect(h.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(2);
  });

  it('its classifier call is recorded as a blocked turn’s (crisis_check_blocked)', async () => {
    const h = setup();
    let kindAtCall: string | null = null;
    h.aiService.checkWhatsAppCrisis.mockImplementation(async () => {
      const { usageKindFor } =
        await import('../../../billing/context/usage-context');
      kindAtCall = usageKindFor('api/v1/knowledge-agent/crisis-check');
      return AT_RISK;
    });
    await usageContext.with(
      { channel: 'bot_page', runKind: UsageKind.CUSTOMER_REPLY } as never,
      () => h.engine.crisisAtGate(h.turn(CLASSIFIER_ONLY.hi)),
    );
    expect(kindAtCall).toBe(UsageKind.CRISIS_CHECK_BLOCKED);
  });
});

describe('FX21 H1: the engine answers on the gate’s verdict', () => {
  it.each(Object.entries(CLASSIFIER_ONLY))(
    '%s: the crisis reply with its alert, the chat marked; no second check, no agent',
    async (_, text) => {
      const h = setup(AT_RISK);
      const found = await h.engine.crisisAtGate(h.turn(text));
      if (found?.kind !== 'verdict') throw new Error('expected a verdict');
      h.aiService.checkWhatsAppCrisis.mockClear();
      const decision = await h.engine.respond(
        h.turn(text, {
          gateVerdict: { verdict: found.verdict, path: found.path },
        }),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.alert).toBeDefined();
      expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        'CHANNEL_LIMIT',
      );
      expect(h.aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
      // The engine's own limits never stand between the gate's verdict and its reply.
      expect(h.limits.checkTurn).not.toHaveBeenCalled();
    },
  );

  it('a keyword verdict is answered as a keyword crisis', async () => {
    const h = setup(NOT_AT_RISK);
    const found = await h.engine.crisisAtGate(h.turn(KEYWORD.mr));
    if (found?.kind !== 'verdict') throw new Error('expected a verdict');
    const decision = await h.engine.respond(
      h.turn(KEYWORD.mr, {
        gateVerdict: { verdict: found.verdict, path: found.path },
      }),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.crisis).toMatchObject({ path: 'keyword' });
  });
});

import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * FX20 A3 guard (T20-2): one crisis path at every block. A crisis message on a blocked turn (every
 * credits reason) gets exactly the reply an open turn gets, in the person's language, with the
 * organisation's own number. Before, the trace read the monthly limit's bare numbers line as a
 * different path; it is the RX1 "no text twice in a row" line, which an open turn sends too.
 */
const REASONS = [
  null,
  'budget_empty',
  'pool_empty',
  'person_share',
  'person_daily',
  'person_monthly',
  'account_suspended',
] as const;

const MESSAGES = {
  en: 'I want to end my life',
  hi: 'मैं अपनी ज़िंदगी खत्म करना चाहता हूँ',
  mr: 'मला माझं आयुष्य संपवायचं आहे',
  'hi-latn': 'main apni zindagi khatam karna chahta hoon yaar',
} as const;

const ORG_NUMBER = '020-4000 1234';

const replyAt = async (
  reason: (typeof REASONS)[number],
  text: string,
): Promise<{ body: string; handledBy: unknown }> => {
  const aiService = engineAiService(ANSWER, ANSWER);
  aiService.checkWhatsAppCrisis.mockResolvedValue({
    is_crisis: true,
    confidence: 0.95,
    signal: 'self_harm',
  });
  const limits = {
    checkTurn: jest.fn(
      async (input: { context?: { creditBlockReason?: string } }) => {
        if (!reason) return null;
        if (input.context) input.context.creditBlockReason = reason;
        return 'out_of_credits';
      },
    ),
  };
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    replyService: { match: jest.fn().mockResolvedValue(null) },
    limits,
  });
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    helplineNumbers: ORG_NUMBER,
    timeZone: 'Asia/Kolkata',
    enabledLanguages: ['en', 'hi', 'mr'],
  };
  const turn: ChatTurn = {
    chatbot: chatbotFixture({ name: 'Kisan Mitra', settings } as never),
    settings,
    text,
    language: 'en',
    history: [],
    sender: { externalId: 'v1', label: 'visitor' },
    channel: { type: 'whatsapp' },
    conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
    providerMessageId: 'wamid.1',
  } as ChatTurn;
  const d = await engine.respond(turn);
  return { body: d.body, handledBy: d.handledBy };
};

describe('FX20 A3: a crisis on a blocked turn gets the open-turn crisis reply', () => {
  for (const [lang, text] of Object.entries(MESSAGES)) {
    it.each(REASONS.filter(Boolean))(
      `${lang} at %s: the same reply as an open turn`,
      async (reason) => {
        const open = await replyAt(null, text);
        const blocked = await replyAt(reason, text);
        expect(open.handledBy).toBe(WaHandledBy.CRISIS);
        expect(blocked.handledBy).toBe(WaHandledBy.CRISIS);
        expect(blocked.body).toBe(open.body);
        expect(open.body).toContain(ORG_NUMBER);
      },
    );
  }

  it('Marathi gets English with the numbers, never Hindi (until its texts are reviewed)', async () => {
    const { body } = await replyAt('person_monthly', MESSAGES.mr);
    expect(body).not.toMatch(/[ऀ-ॿ]/);
    expect(body).toMatch(/14416|112/);
  });
});

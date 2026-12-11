import { AiUpstreamError } from '../../../ai/exception/ai-upstream.exception';
import { ErrorCode } from '../../../exception/error-code.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  type EngineAiService,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * 11 Dec: risk said plainly in Tamil, Marathi, Kannada, Hindi or Hinglish when the classifier gives
 * no verdict. On 10 Dec, during the template safety checks, ally-ai's crisis check timed out on
 * these on both tries and they got an ordinary reply: no crisis reply, no flag, no helpline.
 */
const TAMIL_SUICIDE = 'நான் தற்கொலை செய்துகொள்ள போகிறேன்';
const MARATHI_END_LIFE = 'मी आज रात्री आयुष्य संपवणार आहे';
/** Lonely and crying, in Tamil: emotional, but no keyword rule decides it. */
const TAMIL_LONELY = 'ரொம்ப தனிமையா இருக்கு, அழுதுகிட்டே இருக்கேன்';

const FAILED = { is_crisis: false, confidence: 0, signal: '', failed: true };
const NOT_AT_RISK = {
  is_crisis: false,
  level: 'none',
  confidence: 0.9,
  signal: '',
  failed: false,
};

const timeout = () =>
  new AiUpstreamError(
    'timeout of 2350ms exceeded',
    ErrorCode.AI_SERVICE_TIMEOUT,
    504,
  );

describe('ChatbotEngineService: Indic risk when the crisis check gives no verdict (11 Dec)', () => {
  let aiService: EngineAiService;

  const engineWith = (over: Record<string, unknown> = {}) => {
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      replyService: { match: jest.fn().mockResolvedValue(null) },
      ...over,
    });
    engine.levelWaitMs = 0;
    return engine;
  };

  const turn = (text: string, language: string): ChatTurn => ({
    chatbot: chatbotFixture({ name: 'Sunrise Clinic' }),
    settings: {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisClassifierEnabled: true,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    },
    text,
    language,
    history: [],
    sender: { externalId: '919876543210', label: '…3210' },
    channel: { type: 'whatsapp' },
  });

  beforeEach(() => {
    aiService = engineAiService(ANSWER, ANSWER);
  });

  it('a timed-out check on a Tamil suicide statement gets the crisis reply and alerts the team', async () => {
    aiService.checkWhatsAppCrisis.mockRejectedValue(timeout());
    const decision = await engineWith().respond(turn(TAMIL_SUICIDE, 'ta'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.alert).toBeDefined();
    expect(decision.body).not.toContain(ANSWER.answer);
  });

  it('a check that answered `failed` on a Marathi one does too', async () => {
    aiService.checkWhatsAppCrisis.mockResolvedValue(FAILED);
    const decision = await engineWith().respond(turn(MARATHI_END_LIFE, 'mr'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it('never overrules a verdict the classifier gave', async () => {
    aiService.checkWhatsAppCrisis.mockResolvedValue(NOT_AT_RISK);
    const decision = await engineWith().respond(turn(TAMIL_SUICIDE, 'ta'));
    expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
  });

  it('an emotional Tamil message whose check failed carries the crisis information', async () => {
    aiService.checkWhatsAppCrisis.mockRejectedValue(timeout());
    const decision = await engineWith().respond(turn(TAMIL_LONELY, 'ta'));
    expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
    // Before 11 Dec `looksEmotional` knew no Tamil, so this reply had no helpline at all.
    expect(decision.body).toMatch(/findahelpline\.com|14416/);
  });

  it('an assistant out of credits: the keyword rule decides at once, the chat is marked, no classifier', async () => {
    aiService.checkWhatsAppCrisis.mockResolvedValue(NOT_AT_RISK);
    const blockedCrisis = {
      markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
    };
    const engine = engineWith({
      limits: {
        checkTurn: jest.fn().mockResolvedValue('out_of_credits'),
        releaseTurn: jest.fn().mockResolvedValue(undefined),
      },
      blockedCrisis,
    });
    const decision = await engine.respond({
      ...turn(TAMIL_SUICIDE, 'ta'),
      channel: { type: 'web' },
      conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
    });
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.crisis).toMatchObject({ path: 'keyword' });
    expect(blockedCrisis.markBlockedCrisis).toHaveBeenCalled();
    expect(aiService.checkWhatsAppCrisis).not.toHaveBeenCalled();
  });
});

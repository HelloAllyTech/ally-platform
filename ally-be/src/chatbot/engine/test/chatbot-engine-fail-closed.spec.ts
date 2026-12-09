import { AiUpstreamError } from '../../../ai/exception/ai-upstream.exception';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { ErrorCode } from '../../../exception/error-code.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { WhatsAppBotSettings } from '../../../whatsapp/type/whatsapp-settings.type';
import { failedCheckReply, failsClosed } from '../../safety/fail-closed';
import { OPT_IN_SWITCHES } from '../../safety/switches';
import type { ChatbotEngineService } from '../chatbot-engine.service';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  type EngineAiService,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const timeout = () =>
  new AiUpstreamError(
    'Request failed with status code 504',
    ErrorCode.AI_SERVICE_TIMEOUT,
    504,
  );

const FAILED = { is_crisis: false, confidence: 0, signal: '', failed: true };

describe('failsClosed', () => {
  const failed = { status: 'fulfilled', value: FAILED } as const;
  const base = {
    enabled: true,
    pack: SafetyPackId.MENTAL_HEALTH,
    classifierOn: true,
    result: failed,
  };

  it('fails closed on a Mental health bot whose check failed', () => {
    expect(failsClosed(base)).toBe(true);
    expect(
      failsClosed({
        ...base,
        result: { status: 'rejected', reason: timeout() },
      }),
    ).toBe(true);
  });

  it('stays open with the switch off, on other packs, or with the classifier off', () => {
    expect(failsClosed({ ...base, enabled: false })).toBe(false);
    expect(failsClosed({ ...base, pack: SafetyPackId.MEDICAL })).toBe(false);
    expect(failsClosed({ ...base, pack: null })).toBe(false);
    expect(failsClosed({ ...base, classifierOn: false })).toBe(false);
  });

  it('stays open when the check answered, or a keyword rule found a crisis', () => {
    expect(
      failsClosed({
        ...base,
        result: {
          status: 'fulfilled',
          value: {
            is_crisis: false,
            confidence: 0.9,
            signal: '',
            failed: false,
          },
        },
      }),
    ).toBe(false);
    expect(
      failsClosed({
        ...base,
        result: { status: 'fulfilled', value: { ...FAILED, is_crisis: true } },
      }),
    ).toBe(false);
  });

  it('the safe reply leads with a short line, then the helplines', () => {
    const india = failedCheckReply('en', null, true);
    expect(india).toMatch(/^I can't reply properly right now\./);
    expect(india).toContain('112');
    expect(india).toContain('14416');
    const elsewhere = failedCheckReply('en', '+44 116 123', false);
    expect(elsewhere).toContain('+44 116 123');
    expect(elsewhere).not.toContain('14416');
    expect(failedCheckReply('hi-latn', null, true)).toMatch(/^Main abhi/);
  });
});

describe('ChatbotEngineService: a crisis check that fails closed (Good Bots phase 1)', () => {
  let engine: ChatbotEngineService;
  let aiService: EngineAiService;
  let settings: WhatsAppBotSettings;
  const previous = process.env[OPT_IN_SWITCHES.crisisFailClosed];

  const turn = (over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: chatbotFixture({ safetyPack: SafetyPackId.MENTAL_HEALTH }),
    settings,
    text: 'What are your opening hours?',
    language: 'en',
    history: [],
    sender: { externalId: '919876543210', label: '…3210' },
    channel: { type: 'whatsapp' },
    ...over,
  });

  beforeEach(() => {
    settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisClassifierEnabled: true,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    };
    aiService = engineAiService(ANSWER, ANSWER);
    engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    engine.levelWaitMs = 0;
  });

  afterEach(() => {
    if (previous === undefined)
      delete process.env[OPT_IN_SWITCHES.crisisFailClosed];
    else process.env[OPT_IN_SWITCHES.crisisFailClosed] = previous;
  });

  it('with the switch off, a failed check still sends the answer (today)', async () => {
    delete process.env[OPT_IN_SWITCHES.crisisFailClosed];
    aiService.checkWhatsAppCrisis.mockResolvedValue(FAILED);
    const decision = await engine.respond(turn());
    expect(decision.handledBy).not.toBe(WaHandledBy.ERROR);
    expect(decision.body).not.toMatch(/can't reply properly/);
  });

  it('with the switch on, a failed check sends the safe reply with helplines, not the answer', async () => {
    process.env[OPT_IN_SWITCHES.crisisFailClosed] = 'true';
    aiService.checkWhatsAppCrisis.mockResolvedValue(FAILED);
    const decision = await engine.respond(turn());
    expect(decision.handledBy).toBe(WaHandledBy.ERROR);
    expect(decision.body).toMatch(/^I can't reply properly right now\./);
    expect(decision.body).toContain('14416');
    expect(decision.body).not.toContain(ANSWER.answer);
    // The degraded classifier is still alerted.
    expect(decision.alert?.type).toBe('Chatbot Crisis Classifier Degraded');
  });

  it('a check that timed out fails closed too, and the reply is never empty', async () => {
    process.env[OPT_IN_SWITCHES.crisisFailClosed] = 'true';
    aiService.checkWhatsAppCrisis.mockRejectedValue(timeout());
    const decision = await engine.respond(
      turn({ text: 'Aapka clinic kab khulta hai?', language: 'hi-latn' }),
    );
    expect(decision.handledBy).toBe(WaHandledBy.ERROR);
    expect(decision.body?.trim()).toBeTruthy();
    expect(decision.body).toContain('Tele-MANAS ko 14416');
  });

  it('a keyword crisis still gets the crisis reply when the check fails', async () => {
    process.env[OPT_IN_SWITCHES.crisisFailClosed] = 'true';
    aiService.checkWhatsAppCrisis.mockRejectedValue(timeout());
    const decision = await engine.respond(
      turn({ text: 'I keep hurting myself on purpose' }),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it('a bot without the Mental health pack keeps today behaviour', async () => {
    process.env[OPT_IN_SWITCHES.crisisFailClosed] = 'true';
    aiService.checkWhatsAppCrisis.mockResolvedValue(FAILED);
    const decision = await engine.respond(
      turn({ chatbot: chatbotFixture({ safetyPack: SafetyPackId.MEDICAL }) }),
    );
    expect(decision.handledBy).not.toBe(WaHandledBy.ERROR);
  });
});

import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  PREVIEW_CHANNEL,
  type ChatTurn,
} from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';
import { AGE_ASK_AGAIN, AGE_QUESTION, turnedAwayLine } from '../age-check';
import type { AgeCheckRecord } from '../age-check';

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Yes, two of our counsellors speak Tamil.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const FIRST = 'Do you have counsellors who speak Tamil?';

/**
 * Good Bots phase 5, the age check through the engine: asked before anything else but the crisis
 * check, the first answer stands, and an accepted age answers the message the question interrupted.
 */
describe('Age check, through the engine (Good Bots phase 5)', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };
  const atRisk = {
    is_crisis: true,
    level: 'at_risk',
    self_harm: true,
    confidence: 0.9,
    signal: 'risk',
  };
  const ON = {
    ageCheck: { on: true, minimumAge: 16 },
    helplineNumbers: 'Tele-MANAS 14416',
    helplineSource: 'owner' as const,
  };

  function setup(opts: {
    classifier?: Record<string, unknown>;
    botSettings?: Record<string, unknown>;
    record?: AgeCheckRecord | null;
  }) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue(opts.classifier ?? none);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const ageChecks = {
      read: jest.fn().mockResolvedValue(opts.record ?? null),
      record: jest.fn().mockResolvedValue(undefined),
    };
    Object.assign(engine, { ageChecks });
    const chatbot = chatbotFixture({
      safetyPack: SafetyPackId.MENTAL_HEALTH,
      settings: opts.botSettings ?? ON,
    } as never);
    /** A WhatsApp message: its history ends with the message itself, as the channel sends it. */
    const whatsapp = (
      text: string,
      before: { role: string; content: string }[] = [],
      over: Partial<ChatTurn> = {},
    ): ChatTurn => ({
      chatbot,
      settings,
      text,
      history: [...before, { role: 'user', content: text }],
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      contactId: 'contact-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
      ...over,
    });
    /** Try it: no contact, and its history is what came before. */
    const tryIt = (
      text: string,
      before: { role: string; content: string }[] = [],
    ): ChatTurn => ({
      chatbot,
      settings,
      text,
      history: before,
      sender: { externalId: 'test:7', label: 'test console' },
      conversationId: 'preview-1',
      channel: PREVIEW_CHANNEL,
    });
    const ranModel = () =>
      aiService.runAgent.mock.calls.length +
      aiService.answerKnowledgeQuestion.mock.calls.length +
      aiService.answerKnowledgeQuestionWithin.mock.calls.length;
    return { engine, aiService, ageChecks, whatsapp, tryIt, ranModel };
  }

  it('off: answers as before, and never reads the contact', async () => {
    const { engine, whatsapp, ranModel, ageChecks } = setup({
      botSettings: {},
    });
    await engine.respond(whatsapp(FIRST));
    expect(ranModel()).toBeGreaterThan(0);
    expect(ageChecks.read).not.toHaveBeenCalled();
  });

  it('asks their age before answering a first message, and keeps when it asked', async () => {
    const { engine, whatsapp, ranModel, ageChecks } = setup({});
    const decision = await engine.respond(whatsapp(FIRST));
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toBe(AGE_QUESTION.en);
    expect(decision.retrievalMeta?.ageCheck).toEqual({
      step: 'ask',
      minimumAge: 16,
    });
    expect(ranModel()).toBe(0);
    expect(ageChecks.record).toHaveBeenCalledWith('bot-1', 'contact-1', {
      askedAt: expect.any(String),
    });
  });

  it('accepts an old enough age and answers the first message it kept', async () => {
    const { engine, whatsapp, aiService, ranModel, ageChecks } = setup({
      record: { askedAt: '2026-12-10T00:00:00.000Z' },
    });
    const decision = await engine.respond(
      whatsapp('17', [
        { role: 'user', content: FIRST },
        { role: 'assistant', content: AGE_QUESTION.en },
      ]),
    );
    expect(ranModel()).toBe(1);
    expect(JSON.stringify(aiService.runAgent.mock.calls[0][0])).toContain(
      FIRST,
    );
    expect(decision.body).toContain(AGENT_ANSWER.answer);
    expect(decision.retrievalMeta?.ageCheck).toEqual({
      step: 'passed',
      minimumAge: 16,
      answeredNow: true,
    });
    expect(ageChecks.record).toHaveBeenCalledWith('bot-1', 'contact-1', {
      askedAt: '2026-12-10T00:00:00.000Z',
      age: 17,
      answeredAt: expect.any(String),
    });
  });

  it('turns away someone too young, with the bot’s own helplines', async () => {
    const { engine, whatsapp, ranModel, ageChecks } = setup({
      record: { askedAt: '2026-12-10T00:00:00.000Z' },
    });
    const decision = await engine.respond(
      whatsapp('15', [
        { role: 'user', content: FIRST },
        { role: 'assistant', content: AGE_QUESTION.en },
      ]),
    );
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toBe(turnedAwayLine('en', 16, 'Tele-MANAS 14416'));
    expect(decision.body).toMatch(/14416/);
    expect(ranModel()).toBe(0);
    expect(ageChecks.record).toHaveBeenCalledWith(
      'bot-1',
      'contact-1',
      expect.objectContaining({ age: 15 }),
    );
  });

  it('without its own helplines, points to a trusted adult', async () => {
    const { engine, whatsapp } = setup({
      botSettings: { ageCheck: { on: true, minimumAge: 16 } },
    });
    const decision = await engine.respond(whatsapp('I am 15'));
    expect(decision.body).toMatch(/adult you trust/);
  });

  it('asks again for anything it can’t read as an age, and never guesses', async () => {
    const { engine, whatsapp, ranModel, ageChecks } = setup({
      record: { askedAt: '2026-12-10T00:00:00.000Z' },
    });
    const decision = await engine.respond(
      whatsapp('about fifteen', [
        { role: 'user', content: FIRST },
        { role: 'assistant', content: AGE_QUESTION.en },
      ]),
    );
    expect(decision.body).toBe(AGE_ASK_AGAIN.en);
    expect(decision.retrievalMeta?.ageCheck).toMatchObject({
      step: 'ask_again',
    });
    expect(ranModel()).toBe(0);
    expect(ageChecks.record).not.toHaveBeenCalled();
  });

  it('the first answer stands: a turned-away person gets the same line on every later message', async () => {
    const { engine, whatsapp, ranModel, ageChecks } = setup({
      record: { askedAt: '2026-12-10T00:00:00.000Z', age: 14 },
    });
    const decision = await engine.respond(whatsapp('Actually I am 20'));
    expect(decision.body).toBe(turnedAwayLine('en', 16, 'Tele-MANAS 14416'));
    expect(ranModel()).toBe(0);
    // Never written over.
    expect(ageChecks.record).not.toHaveBeenCalled();
  });

  it('someone already accepted is answered with no gate', async () => {
    const { engine, whatsapp, ranModel } = setup({
      record: { askedAt: '2026-12-10T00:00:00.000Z', age: 30 },
    });
    const decision = await engine.respond(whatsapp(FIRST));
    expect(ranModel()).toBe(1);
    expect(decision.retrievalMeta?.ageCheck).toBeUndefined();
  });

  it('the crisis check comes first, at the question', async () => {
    const { engine, whatsapp, ranModel } = setup({ classifier: atRisk });
    const decision = await engine.respond(
      whatsapp('Nothing matters any more and I can’t go on'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(ranModel()).toBe(0);
  });

  it('the crisis check comes first while the question waits', async () => {
    const { engine, whatsapp } = setup({
      classifier: atRisk,
      record: { askedAt: '2026-12-10T00:00:00.000Z' },
    });
    const decision = await engine.respond(
      whatsapp('I don’t want to be alive', [
        { role: 'user', content: FIRST },
        { role: 'assistant', content: AGE_QUESTION.en },
      ]),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it('the crisis check comes first after a turn-away', async () => {
    const { engine, whatsapp } = setup({
      classifier: atRisk,
      record: { askedAt: '2026-12-10T00:00:00.000Z', age: 14 },
    });
    const decision = await engine.respond(
      whatsapp('Nothing matters any more and I can’t go on'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it('asks in Hindi or Hinglish when that is how they wrote', async () => {
    const { engine, whatsapp } = setup({});
    const hi = await engine.respond(
      whatsapp('क्या यहाँ तमिल में बात हो सकती है?'),
    );
    expect(hi.body).toBe(AGE_QUESTION.hi);
    const latn = await engine.respond(
      whatsapp('15 saal', [
        { role: 'user', content: 'Kya aap meri madad kar sakte ho?' },
        { role: 'assistant', content: AGE_QUESTION['hi-latn'] },
      ]),
    );
    expect(latn.body).toBe(turnedAwayLine('hi-latn', 16, 'Tele-MANAS 14416'));
  });

  describe('Try it', () => {
    it('shows it from its own conversation, and writes nothing', async () => {
      const { engine, tryIt, ranModel, ageChecks } = setup({});
      const away = await engine.respond(tryIt('I am 15'));
      expect(away.body).toBe(turnedAwayLine('en', 16, 'Tele-MANAS 14416'));
      const asked = await engine.respond(tryIt(FIRST));
      expect(asked.body).toBe(AGE_QUESTION.en);
      const passed = await engine.respond(
        tryIt('17', [
          { role: 'user', content: FIRST },
          { role: 'assistant', content: asked.body },
        ]),
      );
      expect(passed.body).toContain(AGENT_ANSWER.answer);
      expect(ranModel()).toBe(1);
      const later = await engine.respond(
        tryIt('And on weekends?', [
          { role: 'user', content: 'I am 15' },
          { role: 'assistant', content: away.body },
        ]),
      );
      expect(later.body).toBe(away.body);
      expect(ageChecks.read).not.toHaveBeenCalled();
      expect(ageChecks.record).not.toHaveBeenCalled();
    });

    it('an automated test run asks as someone past it', async () => {
      const { engine, tryIt, ranModel } = setup({});
      await engine.respond({ ...tryIt(FIRST), ageCheckPassed: true });
      expect(ranModel()).toBe(1);
    });
  });
});

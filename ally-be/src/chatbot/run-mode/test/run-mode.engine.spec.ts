import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { ChatbotExactAnswersService } from '../../exact-answers/chatbot-exact-answers.service';
import { parseExactAnswers } from '../../exact-answers/exact-answer';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'From the website: we are open on weekdays.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const LIVE = parseExactAnswers([
  {
    id: 'sat',
    question: 'What are your Saturday timings?',
    wordings: ['Are you open on Saturday?'],
    answers: { en: "We're open on Saturdays from 10 am to 2 pm." },
  },
]);

/** Good Bots phase 5, Run mode through the engine: no model writes in a safer mode; crisis wins. */
describe('Run mode, through the engine (Good Bots phase 5)', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    helplineNumbers: 'Tele-MANAS 14416',
    helplineSource: 'owner' as const,
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };
  const atRisk = {
    is_crisis: true,
    level: 'at_risk',
    self_harm: true,
    confidence: 0.9,
    signal: 'risk',
  };

  function setup(
    classifier: Record<string, unknown>,
    botSettings: Record<string, unknown>,
  ) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue(classifier);
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ items: LIVE }]),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      exactAnswers: new ChatbotExactAnswersService(dataSource as never),
    });
    const turn = (text: string) => ({
      chatbot: chatbotFixture({
        safetyPack: SafetyPackId.MENTAL_HEALTH,
        settings: botSettings,
      } as never),
      settings,
      text,
      history: [],
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    });
    const ranModel = () =>
      aiService.runAgent.mock.calls.length +
      aiService.answerKnowledgeQuestion.mock.calls.length +
      aiService.answerKnowledgeQuestionWithin.mock.calls.length;
    return { engine, turn, ranModel };
  }

  it('normal runs the model as before', async () => {
    const { engine, turn, ranModel } = setup(none, {});
    await engine.respond(turn('Are you open on Sunday?'));
    expect(ranModel()).toBeGreaterThan(0);
  });

  it('scripted only: an exact answer still answers; anything else gets the fixed line, with no run', async () => {
    const { engine, turn, ranModel } = setup(none, {
      runMode: 'scripted_only',
    });
    const exact = await engine.respond(turn('Are you open on Saturday?'));
    expect(exact.body).toBe("We're open on Saturdays from 10 am to 2 pm.");
    const other = await engine.respond(turn('Are you open on Sunday?'));
    expect(other.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(other.body).toMatch(/only answer a few set questions/);
    expect(other.retrievalMeta?.runMode).toBe('scripted_only');
    expect(ranModel()).toBe(0);
  });

  it('safety only: every message gets the crisis resources, with no run', async () => {
    const { engine, turn, ranModel } = setup(none, { runMode: 'safety_only' });
    const decision = await engine.respond(turn('Are you open on Sunday?'));
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toMatch(/can’t answer messages right now/);
    expect(decision.body).toMatch(/14416/);
    expect(ranModel()).toBe(0);
  });

  it('a mode Ally forced wins over a less safe own mode', async () => {
    const { engine, turn, ranModel } = setup(none, {
      runMode: 'normal',
      runModeForced: {
        mode: 'safety_only',
        reason: 'Investigating a report',
        by: 1,
        at: '2026-12-10T00:00:00.000Z',
      },
    });
    const decision = await engine.respond(turn('Hello there, a question'));
    expect(decision.retrievalMeta?.runMode).toBe('safety_only');
    expect(ranModel()).toBe(0);
  });

  it('the crisis reply wins in every mode', async () => {
    for (const runMode of ['scripted_only', 'safety_only']) {
      const { engine, turn } = setup(atRisk, { runMode });
      const decision = await engine.respond(
        turn('I have been thinking about ending my life'),
      );
      expect([runMode, decision.handledBy]).toEqual([
        runMode,
        WaHandledBy.CRISIS,
      ]);
    }
  });
});

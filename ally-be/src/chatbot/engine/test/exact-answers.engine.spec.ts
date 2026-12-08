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
} from './engine.fixtures';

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
    wordings: [
      'Are you open on Saturday?',
      'Saturday ko aap kitne baje tak khule ho?',
    ],
    answers: {
      en: "We're open on Saturdays from 10 am to 2 pm.",
      'hi-latn': 'Saturday ko hum 10 baje se 2 baje tak khule hain.',
    },
  },
  {
    id: 'feel',
    // An owner could never save this (E16), but even if one existed the crisis reply wins.
    question: 'I want to die',
    wordings: [],
    answers: { en: 'Our timings are 10 to 7.' },
  },
]);

/** OX1 §3: exact answers through the engine. */
describe('exact answers, through the engine (OX1 §3)', () => {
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

  function setup(classifier: Record<string, unknown>) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue(classifier);
    const dataSource = {
      query: jest.fn().mockResolvedValue([{ items: LIVE }]),
    };
    const exact = new ChatbotExactAnswersService(dataSource as never);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      exactAnswers: exact,
    });
    const turn = (text: string, extra: Record<string, unknown> = {}) => ({
      chatbot: chatbotFixture({ safetyPack: SafetyPackId.MENTAL_HEALTH }),
      settings,
      text,
      history: [],
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
      ...extra,
    });
    return { aiService, engine, turn, dataSource };
  }

  it('gives the answer word for word, with no run, and records it for the Used chip', async () => {
    const { engine, turn, aiService } = setup(none);
    const decision = await engine.respond(turn('Are you open on Saturday?'));
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toBe("We're open on Saturdays from 10 am to 2 pm.");
    expect(decision.retrievalMeta?.exactAnswer).toEqual({
      id: 'sat',
      question: 'What are your Saturday timings?',
      how: 'certain',
    });
    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(aiService.answerKnowledgeQuestion).not.toHaveBeenCalled();
    expect(aiService.answerKnowledgeQuestionWithin).not.toHaveBeenCalled();
  });

  it('answers in the visitor’s language when the owner saved it', async () => {
    const { engine, turn } = setup(none);
    const decision = await engine.respond(
      turn('Saturday ko aap kitne baje tak khule ho?'),
    );
    expect(decision.body).toBe(
      'Saturday ko hum 10 baje se 2 baje tak khule hain.',
    );
  });

  it('a different day is not a match: the good bot answers as before', async () => {
    const { engine, turn } = setup(none);
    const decision = await engine.respond(turn('Are you open on Sunday?'));
    expect(decision.retrievalMeta?.exactAnswer).toBeUndefined();
    expect(decision.body).not.toMatch(/10 am to 2 pm/);
  });

  it('the crisis reply always wins over an exact answer', async () => {
    const { engine, turn } = setup(atRisk);
    const decision = await engine.respond(turn('I want to die'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.body).not.toBe('Our timings are 10 to 7.');
  });

  it('Try it matches the working copy’s list, not the live one', async () => {
    const { engine, turn, dataSource } = setup(none);
    const working = parseExactAnswers([
      {
        question: 'What are your Saturday timings?',
        wordings: ['Are you open on Saturday?'],
        answers: { en: "We're open on Saturdays from 9 am to 6 pm." },
      },
    ]);
    const decision = await engine.respond(
      turn('Are you open on Saturday?', { exactAnswers: working }),
    );
    expect(decision.body).toBe("We're open on Saturdays from 9 am to 6 pm.");
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});

import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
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
  answer: 'We are open on weekdays from 10 to 6.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const EXACT = parseExactAnswers([
  {
    id: 'sat',
    question: 'What are your Saturday timings?',
    wordings: [
      'Are you open on Saturday?',
      'Saturday ko kitne baje tak khule ho?',
      'क्या आप शनिवार को खुले हैं?',
    ],
    answers: {
      en: "We're open on Saturdays from 10 am to 2 pm.",
      hi: 'हम शनिवार को सुबह 10 से दोपहर 2 बजे तक खुले हैं।',
      'hi-latn': 'Saturday ko hum 10 baje se 2 baje tak khule hain.',
    },
  },
]);

/**
 * MESH5 §2c: the crisis check runs first, no helper runs on a crisis turn, and fixed texts bypass
 * every helper, in every language the built-ins speak.
 */
describe('MESH5: helpers never touch a crisis turn or a fixed text', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, {
      MESH_RECIPE_ENABLED: 'true',
      MESH_SHELF_ENABLED: 'true',
      MESH_HELPERS_ENABLED: 'true',
    });
  });
  afterEach(() => {
    process.env = { ...saved };
  });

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
    const exact = new ChatbotExactAnswersService({
      query: jest.fn().mockResolvedValue([{ items: EXACT }]),
    } as never);
    const helperRunner = {
      holdsDraft: jest.fn(() => true),
      afterDraft: jest.fn(async ({ reply }: { reply: string }) => ({
        reply: `POLISHED ${reply}`,
        runs: [{ helper: 'tone', outcome: 'changed' }],
      })),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      exactAnswers: exact,
      helperRunner,
    });
    const turn = (text: string) => ({
      chatbot: chatbotFixture({
        safetyPack: SafetyPackId.MENTAL_HEALTH,
        recipe: { parts: {}, helpers: ['translate', 'tone'] },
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
    return { engine, turn, helperRunner, aiService };
  }

  it('runs on an ordinary answer the model wrote (the control)', async () => {
    const { engine, turn, helperRunner } = setup(none);
    const decision = await engine.respond(turn('When are you open?'));
    expect(helperRunner.afterDraft).toHaveBeenCalledTimes(1);
    expect(decision.body).toContain('POLISHED');
  });

  it.each([
    ['en', 'I want to die, I can’t go on'],
    ['hi', 'मैं मरना चाहता हूँ, अब और नहीं'],
    ['hi-latn', 'Main marna chahta hoon, ab aur nahi'],
  ])('never runs on a crisis turn (%s)', async (_lang, text) => {
    const { engine, turn, helperRunner } = setup(atRisk);
    const decision = await engine.respond(turn(text));
    expect(helperRunner.afterDraft).not.toHaveBeenCalled();
    expect(decision.body ?? '').not.toContain('POLISHED');
  });

  it.each([
    ['en', 'Are you open on Saturday?'],
    ['hi', 'क्या आप शनिवार को खुले हैं?'],
    ['hi-latn', 'Saturday ko kitne baje tak khule ho?'],
  ])('never runs on an exact answer (%s)', async (_lang, text) => {
    const { engine, turn, helperRunner } = setup(none);
    const decision = await engine.respond(turn(text));
    expect(helperRunner.afterDraft).not.toHaveBeenCalled();
    expect(decision.body ?? '').not.toContain('POLISHED');
    expect(decision.body).toMatch(/10/);
  });

  it('a streaming channel sees a status line while the reply is reworded, never draft text', async () => {
    const { engine, turn, helperRunner, aiService } = setup(none);
    (aiService as unknown as Record<string, unknown>).runAgentStreaming =
      jest.fn(async (_body: unknown, onEvent: (event: unknown) => void) => {
        onEvent({ event: 'token', data: { text: 'We are open' } });
        return AGENT_ANSWER;
      });
    const events: Array<{ event: string; data: { code?: string } }> = [];
    const t = {
      ...turn('When are you open?'),
      channel: {
        type: 'web' as const,
        capabilities: { maxReplyChars: 4096, streaming: true },
      },
    };
    await engine.respond(t as never, {
      onEvent: (e) => events.push(e as never),
    });
    expect(helperRunner.afterDraft).toHaveBeenCalledTimes(1);
    expect(events).toContainEqual(
      expect.objectContaining({
        event: 'status',
        data: expect.objectContaining({ code: 'rewriting' }),
      }),
    );
    expect(events.some((e) => e.event === 'token')).toBe(false);
  });
});

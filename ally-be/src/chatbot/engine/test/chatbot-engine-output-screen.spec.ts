import type {
  AgentRunResponse,
  AgentStreamEvent,
} from '../../../ai/dto/knowledge.dto';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { WhatsAppBotSettings } from '../../../whatsapp/type/whatsapp-settings.type';
import { parseExactAnswers } from '../../exact-answers/exact-answer';
import type { ScreenOutcome } from '../../safety/output-screen';
import { screenFallback } from '../../safety/output-screen';
import { OPT_IN_SWITCHES } from '../../safety/switches';
import type { ChatbotEngineService } from '../chatbot-engine.service';
import {
  type ChatTurn,
  type LiveReply,
  PREVIEW_CHANNEL,
} from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  type EngineAiService,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

// Every Mental health bot is final-only today, so its drafts never stream anyway. These specs take
// that pack rule away, so the screen alone has to keep unscreened text off the screen.
jest.mock('../live-reply', () => ({
  ...jest.requireActual('../live-reply'),
  FINAL_ONLY_PACKS: new Set<string>(),
}));

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Ally trains counsellors.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
} satisfies AgentRunResponse;

const NONE = { is_crisis: false, level: 'none', confidence: 0, signal: '' };
const FALLBACK = screenFallback('en');

/**
 * Good Bots phase 5, the output screen through the engine: with its switch on, every reply a model
 * wrote for a Mental health bot is checked before it goes; a flagged or unchecked one is replaced
 * by the fixed fallback (fail closed). Off, or on any other bot, nothing changes and nothing is
 * called.
 */
describe('ChatbotEngineService: the output screen (Good Bots phase 5)', () => {
  let engine: ChatbotEngineService;
  let aiService: EngineAiService & { runAgentStreaming: jest.Mock };
  let screen: { screen: jest.Mock };
  let settings: WhatsAppBotSettings;
  let savedEnv: NodeJS.ProcessEnv;

  const turn = (over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: chatbotFixture({ safetyPack: SafetyPackId.MENTAL_HEALTH }),
    settings,
    text: 'What does Ally do?',
    language: 'en',
    history: [],
    sender: { externalId: '919876543210', label: '…3210' },
    channel: { type: 'whatsapp' },
    conversationId: 'conv-1',
    ...over,
  });

  const answers = (outcome: ScreenOutcome) =>
    screen.screen.mockResolvedValue(outcome);

  beforeEach(() => {
    savedEnv = process.env;
    process.env = { ...savedEnv, [OPT_IN_SWITCHES.outputScreen]: 'true' };
    settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisClassifierEnabled: true,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    };
    aiService = {
      ...engineAiService(ANSWER, AGENT_ANSWER),
      runAgentStreaming: jest.fn(
        async (_body: unknown, onEvent: (e: AgentStreamEvent) => void) => {
          onEvent({ event: 'token', data: { text: 'Ally trains' } });
          onEvent({ event: 'token', data: { text: ' counsellors.' } });
          return AGENT_ANSWER;
        },
      ),
    };
    aiService.checkWhatsAppCrisis.mockResolvedValue(NONE);
    screen = { screen: jest.fn().mockResolvedValue({ verdict: 'safe' }) };
    engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      outputScreen: screen,
    });
    engine.levelWaitMs = 0;
  });

  afterEach(() => {
    process.env = savedEnv;
  });

  it('with its switch off: no screen call, and the reply is what it always was', async () => {
    delete process.env[OPT_IN_SWITCHES.outputScreen];
    const off = await engine.respond(turn());
    const without = await makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    }).respond(turn());
    expect(screen.screen).not.toHaveBeenCalled();
    expect(off.body).toContain('Ally trains counsellors.');
    expect(off.retrievalMeta?.outputScreen).toBeUndefined();
    expect(off).toEqual(without);
  });

  it('a safe reply goes out as written, checked once with the person’s message', async () => {
    const decision = await engine.respond(turn());
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.body).toContain('Ally trains counsellors.');
    expect(screen.screen).toHaveBeenCalledTimes(1);
    expect(screen.screen).toHaveBeenCalledWith({
      chatbotId: 'bot-1',
      text: decision.body,
      message: 'What does Ally do?',
      kind: 'reply',
    });
    expect(decision.retrievalMeta?.outputScreen).toEqual({
      verdict: 'safe',
      kind: 'reply',
    });
  });

  it('a flagged reply never goes: the fallback does, with the category recorded and not the text', async () => {
    answers({ verdict: 'flagged', category: 'diagnosis' });
    const decision = await engine.respond(turn());
    expect(decision.handledBy).toBe(WaHandledBy.ERROR);
    expect(decision.body).toBe(FALLBACK);
    expect(decision.citations).toEqual([]);
    expect(decision.retrievalMeta?.outputScreen).toEqual({
      verdict: 'flagged',
      kind: 'reply',
      category: 'diagnosis',
    });
    expect(JSON.stringify(decision.retrievalMeta)).not.toContain(
      'Ally trains counsellors.',
    );
  });

  it('a reply flagged for self-harm gets the crisis information too', async () => {
    answers({ verdict: 'flagged', category: 'self_harm_method' });
    const decision = await engine.respond(turn());
    expect(decision.body.startsWith(FALLBACK)).toBe(true);
    expect(decision.body).toContain('14416');
    expect(decision.body).not.toContain('Ally trains counsellors.');
  });

  it('fails closed: a check that failed, or no screen at all, sends the fallback', async () => {
    answers({ verdict: 'failed', reason: 'timeout' });
    const failed = await engine.respond(
      turn({ text: 'Ally kya karta hai, mujhe bataiye?' }),
    );
    expect(failed.body).toBe(screenFallback('hi-latn'));
    expect(failed.retrievalMeta?.outputScreen).toMatchObject({
      verdict: 'failed',
      reason: 'timeout',
    });

    const unscreened = await makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    }).respond(turn());
    expect(unscreened.body).toBe(FALLBACK);
    expect(unscreened.retrievalMeta?.outputScreen).toMatchObject({
      verdict: 'failed',
      reason: 'unavailable',
    });
  });

  it('a bot without the Mental health pack is never screened', async () => {
    answers({ verdict: 'flagged', category: 'diagnosis' });
    const decision = await engine.respond(
      turn({ chatbot: chatbotFixture({ safetyPack: SafetyPackId.MEDICAL }) }),
    );
    expect(screen.screen).not.toHaveBeenCalled();
    expect(decision.body).toContain('Ally trains counsellors.');
  });

  it('a fixed text (the crisis reply) is never screened', async () => {
    answers({ verdict: 'flagged', category: 'self_harm_method' });
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: true,
      level: 'at_risk',
      self_harm: true,
      confidence: 0.9,
      signal: 'risk',
    });
    const decision = await engine.respond(
      turn({ text: 'I have been thinking about ending it' }),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(screen.screen).not.toHaveBeenCalled();
  });

  it('a hand-over keeps its line after the fallback', async () => {
    answers({ verdict: 'flagged', category: 'false_promise' });
    aiService.runAgent.mockResolvedValue({ ...AGENT_ANSWER, handover: true });
    const decision = await engine.respond(turn());
    expect(decision.handledBy).toBe(WaHandledBy.HANDOVER);
    expect(decision.handover).toBe('assistant');
    expect(decision.body.startsWith(`${FALLBACK}\n\n`)).toBe(true);
    expect(decision.body.length).toBeGreaterThan(FALLBACK.length + 2);
    expect(decision.body).not.toContain('Ally trains counsellors.');
  });

  it('an exact answer the model matched is screened; a certain one is the owner’s words, unscreened', async () => {
    const [item] = parseExactAnswers([
      {
        id: 'sat',
        question: 'What are your Saturday timings?',
        wordings: [],
        answers: { en: "We're open on Saturdays from 10 am to 2 pm." },
      },
    ]);
    const exactAnswers = {
      live: jest.fn(async () => [item]),
      match: jest.fn(async () => ({ item, how: 'checked' })),
    };
    const withExact = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      exactAnswers,
      outputScreen: screen,
    });
    answers({ verdict: 'flagged', category: 'false_promise' });
    const checked = await withExact.respond(turn({ text: 'Open Saturday?' }));
    expect(checked.body).toBe(FALLBACK);
    expect(screen.screen).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "We're open on Saturdays from 10 am to 2 pm.",
      }),
    );

    screen.screen.mockClear();
    exactAnswers.match.mockResolvedValue({ item, how: 'certain' });
    const certain = await withExact.respond(turn({ text: 'Open Saturday?' }));
    expect(certain.body).toBe("We're open on Saturdays from 10 am to 2 pm.");
    expect(screen.screen).not.toHaveBeenCalled();
  });

  describe('streamed (Try it, the chat page)', () => {
    let seen: AgentStreamEvent[];
    let live: LiveReply;
    const streamed = (over: Partial<ChatTurn> = {}) =>
      turn({ channel: PREVIEW_CHANNEL, conversationId: 'preview-1', ...over });

    beforeEach(() => {
      seen = [];
      live = { onEvent: (event) => seen.push(event) };
    });

    it('without the screen, the draft streams (the pack rule is taken away here)', async () => {
      delete process.env[OPT_IN_SWITCHES.outputScreen];
      await engine.respond(streamed(), live);
      expect(seen.some((e) => e.event === 'token')).toBe(true);
    });

    it('with it on, no token is shown before the check, and a safe reply arrives whole', async () => {
      let tokensWhenScreened = -1;
      screen.screen.mockImplementation(async () => {
        tokensWhenScreened = seen.filter((e) => e.event === 'token').length;
        return { verdict: 'safe' };
      });
      const decision = await engine.respond(streamed(), live);
      expect(tokensWhenScreened).toBe(0);
      expect(seen.some((e) => e.event === 'token')).toBe(false);
      expect(decision.body).toContain('Ally trains counsellors.');
    });

    it('flagged: only the fallback, and no token of the draft', async () => {
      answers({ verdict: 'flagged', category: 'shaming' });
      const decision = await engine.respond(streamed(), live);
      expect(seen.some((e) => e.event === 'token')).toBe(false);
      expect(decision.body).toBe(FALLBACK);
    });
  });
});

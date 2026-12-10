import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { libraryOf } from '../../sessions/session-library';
import { SessionService } from '../../sessions/session.service';
import { sampleScript } from '../../sessions/test/session-fixtures';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'That sounds hard. Small routines can help.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const BOT_SETTINGS = {
  session: sampleScript(),
  sessionLibrary: {
    sessions: [
      { title: 'Feeling hopeful' },
      {
        title: 'Sleeping better',
        script: sampleScript({ key: 'sleep', title: 'Sleeping better' }),
      },
      {
        title: 'Worrying less',
        script: sampleScript({ key: 'worry', title: 'Worrying less' }),
      },
    ],
    suggest: true,
  },
};
const SLEEP = libraryOf(BOT_SETTINGS)[1];

/** Good Bots phase 5: the session library through the engine. */
describe('the session library, through the engine (Good Bots phase 5)', () => {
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
  const upset = { is_crisis: false, level: 'upset', confidence: 0.8 };

  function setup(
    classifier: Record<string, unknown>,
    suggest: jest.Mock = jest.fn().mockResolvedValue([SLEEP]),
  ) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue(classifier);
    const stored = new Map<string, unknown>();
    const db = {
      query: jest.fn(async (sql: string, params: unknown[]) => {
        if (sql.includes("metadata -> 'session'")) {
          return [{ session: stored.get(params[0] as string) ?? null }];
        }
        if (sql.includes('UPDATE chatbot_conversations')) {
          stored.set(params[0] as string, JSON.parse(params[1] as string));
        }
        return [];
      }),
    };
    const on: Record<string, string> = {
      ASSISTANT_SESSIONS_ENABLED: 'true',
      ASSISTANT_SESSION_CRISIS_ENABLED: 'true',
    };
    const sessions = new SessionService(
      db as never,
      { get: (key: string) => on[key] } as never,
      undefined,
      undefined,
      { suggest } as never,
    );
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      sessions,
    });
    const turn = (
      text: string,
      history: { role: string; content: string }[] = [],
    ) => ({
      chatbot: chatbotFixture({
        purpose: 'session',
        safetyPack: SafetyPackId.MENTAL_HEALTH,
        settings: BOT_SETTINGS,
      } as never),
      settings,
      text,
      history,
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: CONVERSATION,
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    });
    return { aiService, engine, turn, suggest, stored };
  }
  const later = [
    { role: 'user', content: 'hi' },
    { role: 'assistant', content: 'Hello.' },
  ];

  it('suggests sessions beside a calm answer, from one call', async () => {
    const { engine, turn, suggest } = setup(none);
    const decision = await engine.respond(turn('I can’t sleep at all', later));
    expect(suggest).toHaveBeenCalledTimes(1);
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.body).toMatch(/This session might help/);
    expect(decision.sessionChoices).toEqual({
      label: 'Sessions',
      options: ['Sleeping better'],
    });
  });

  it('never suggests on a crisis: the crisis reply goes out, and no call is made', async () => {
    const { engine, turn, suggest } = setup(atRisk);
    const decision = await engine.respond(turn('I want to end it all', later));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.body).not.toMatch(/session might help/);
    expect(decision.sessionChoices?.options).not.toContain('Sleeping better');
    expect(suggest).not.toHaveBeenCalled();
  });

  it('never suggests to someone upset', async () => {
    const { engine, turn, suggest } = setup(upset);
    const decision = await engine.respond(turn('I feel awful tonight', later));
    expect(suggest).not.toHaveBeenCalled();
    expect(decision.sessionChoices).toBeUndefined();
  });

  it('shows nothing extra when the suggestion fails: the first reply carries the menu', async () => {
    const { engine, turn } = setup(
      none,
      jest.fn().mockRejectedValue(new Error('model down')),
    );
    const decision = await engine.respond(turn('I can’t sleep at all'));
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.body).not.toMatch(/might help/);
    expect(decision.sessionChoices?.options).toEqual([
      'Feeling hopeful',
      'Sleeping better',
      'Worrying less',
    ]);
  });

  it('answers MENU in code, with no run', async () => {
    const { engine, turn, aiService, suggest } = setup(none);
    const decision = await engine.respond(turn('MENU', later));
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.sessionChoices?.options).toHaveLength(3);
    expect(aiService.runAgent).not.toHaveBeenCalled();
    expect(suggest).not.toHaveBeenCalled();
  });

  it('a session picked from the menu starts with its first steps', async () => {
    const { engine, turn, stored } = setup(none);
    const decision = await engine.respond(turn('Sleeping better', later));
    expect(decision.body).toMatch(/Welcome\. This takes about 8 minutes\./);
    expect(stored.get(CONVERSATION)).toMatchObject({ key: 'sleep' });
  });
});

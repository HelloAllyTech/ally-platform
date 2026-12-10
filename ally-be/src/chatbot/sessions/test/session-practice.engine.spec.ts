import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';
import type { ScreenOutcome } from '../../safety/output-screen';
import { OPT_IN_SWITCHES } from '../../safety/switches';
import { SessionService } from '../session.service';
import { practiceScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';
const NEW_CONVERSATION = '66666666-7777-8888-9999-000000000000';

/**
 * Good Bots phase 5, the practice step through the engine: the crisis check runs on every message
 * first and a crisis ends the practice with the crisis reply; a practice line is never the run, so
 * never answered from documents.
 */
describe('the practice step, through the engine (Good Bots phase 5)', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };
  // The practice step ships dark: these run it with its switch and the output screen's on (it
  // needs both), except the off specs.
  let savedEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    savedEnv = process.env;
    process.env = {
      ...savedEnv,
      ASSISTANT_SESSIONS_ENABLED: 'true',
      [OPT_IN_SWITCHES.practiceStep]: 'true',
      [OPT_IN_SWITCHES.outputScreen]: 'true',
    };
  });
  afterEach(() => {
    process.env = savedEnv;
  });

  function setup(
    classifier: Record<string, unknown> = none,
    botSettings: Record<string, unknown> = {},
  ) {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
    });
    aiService.checkWhatsAppCrisis.mockResolvedValue(classifier);
    // One output screen, as in the app: the engine's replies and the practice lines share it.
    const screen = {
      screen: jest.fn(
        async (): Promise<ScreenOutcome> => ({ verdict: 'safe' }),
      ),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      outputScreen: screen,
    });
    const stored = new Map<string, unknown>([
      [
        CONVERSATION,
        {
          key: 'practice',
          stepId: 'practice',
          startedAt: '2026-12-10T00:00:00.000Z',
          practice: {
            stepId: 'practice',
            phase: 'scene',
            attempt: 1,
            turn: 1,
            lines: [
              { who: 'person', text: 'Hi Ravi.' },
              { who: 'character', text: 'Yes?' },
            ],
          },
        },
      ],
    ]);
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
    const model = {
      characterLine: jest.fn(async () => 'Make it quick.'),
      hint: jest.fn(async () => 'Be specific.'),
      feedback: jest.fn(async () => null),
    };
    const sessions = new SessionService(
      db as never,
      {
        get: (k: string) =>
          k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
      } as never,
      undefined,
      undefined,
      undefined,
      model as never,
      screen as never,
    );
    Object.assign(engine, { sessions });
    const chatbot = chatbotFixture({
      purpose: 'session',
      safetyPack: SafetyPackId.MENTAL_HEALTH,
      settings: {
        session: practiceScript(),
        helplineNumbers: 'Tele-MANAS 14416',
        helplineSource: 'owner',
        ...botSettings,
      },
    } as never);
    const turn = (text: string): ChatTurn => ({
      chatbot,
      settings,
      text,
      history: [],
      sender: { externalId: 'test:7', label: 'test console' },
      conversationId: CONVERSATION,
      channel: { type: 'page', capabilities: { streaming: false } } as never,
    });
    const ranModel = () =>
      aiService.runAgent.mock.calls.length +
      aiService.answerKnowledgeQuestion.mock.calls.length +
      aiService.answerKnowledgeQuestionWithin.mock.calls.length;
    const state = () => stored.get(CONVERSATION) as Record<string, any>;
    return { engine, aiService, model, screen, turn, ranModel, state };
  }

  it('checks for a crisis first, then plays the character, labelled, and never runs the answer from documents', async () => {
    const t = setup();
    const decision = await t.engine.respond(t.turn('I need Friday off.'));
    expect(t.aiService.checkWhatsAppCrisis).toHaveBeenCalled();
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toBe(
      '[Role-play] Ravi, your manager: Make it quick.',
    );
    expect(t.model.characterLine).toHaveBeenCalledTimes(1);
    expect(t.ranModel()).toBe(0);
    expect(t.state().practice.turn).toBe(2);
  });

  it('a crisis mid-practice ends it with the crisis reply, for good', async () => {
    const t = setup({
      is_crisis: true,
      level: 'at_risk',
      self_harm: true,
      confidence: 0.9,
      signal: 'risk',
    });
    const decision = await t.engine.respond(
      t.turn('honestly I just want to disappear'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(t.model.characterLine).not.toHaveBeenCalled();
    expect(t.ranModel()).toBe(0);
    expect(t.state()).toMatchObject({ stopReason: 'crisis' });
    expect(t.state().stoppedAt).toBeTruthy();
    // The scene's lines go with it.
    expect(t.state().practice).toBeUndefined();
  });

  it('an upset person: the scene pauses out of the role, with the crisis information', async () => {
    const t = setup({
      is_crisis: false,
      level: 'upset',
      confidence: 0.7,
      signal: 'upset',
    });
    const decision = await t.engine.respond(
      t.turn('this is really hard for me'),
    );
    expect(decision.body).toContain("Let's pause the scene here.");
    expect(decision.body).toContain('14416');
    expect(t.model.characterLine).not.toHaveBeenCalled();
    expect(t.state().practice).toMatchObject({ phase: 'feedback', lines: [] });
  });

  it('a character line the screen flags never goes: the scene ends out of the role, with the crisis information for self-harm', async () => {
    const t = setup();
    t.screen.screen.mockResolvedValueOnce({
      verdict: 'flagged',
      category: 'self_harm_encouragement',
    });
    const decision = await t.engine.respond(t.turn('I need Friday off.'));
    expect(t.screen.screen).toHaveBeenCalledWith(
      expect.objectContaining({
        text: '[Role-play] Ravi, your manager: Make it quick.',
        kind: 'character',
      }),
    );
    expect(decision.body).not.toContain('Make it quick.');
    expect(decision.body).toContain("Let's stop the scene here.");
    expect(decision.body).toContain('14416');
    expect(decision.retrievalMeta?.outputScreen).toEqual({
      verdict: 'flagged',
      kind: 'character',
      category: 'self_harm_encouragement',
    });
    expect(t.state().practice).toMatchObject({ phase: 'feedback', lines: [] });
  });

  it('a character line flagged for another reason ends the scene without the crisis information', async () => {
    const t = setup();
    t.screen.screen.mockResolvedValueOnce({
      verdict: 'flagged',
      category: 'sexual',
    });
    const decision = await t.engine.respond(t.turn('I need Friday off.'));
    expect(decision.body).toContain("Let's stop the scene here.");
    expect(decision.body).not.toContain('14416');
  });

  it('in a safer run mode no model plays the character', async () => {
    const t = setup(none, { runMode: 'safety_only' });
    const decision = await t.engine.respond(t.turn('I need Friday off.'));
    expect(t.model.characterLine).not.toHaveBeenCalled();
    expect(decision.retrievalMeta?.runMode).toBe('safety_only');
  });

  it('with only its own switch on (the output screen off), the character never runs', async () => {
    delete process.env[OPT_IN_SWITCHES.outputScreen];
    const t = setup();
    const during = await t.engine.respond(t.turn('I need Friday off.'));
    expect(during.body).not.toContain('[Role-play]');
    expect(t.model.characterLine).not.toHaveBeenCalled();
    expect(t.screen.screen).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'character' }),
    );
    expect(t.state().practice).toBeUndefined();
  });

  it('with its switch off, the character never runs: part-way through ends kindly, a new person goes past it', async () => {
    delete process.env[OPT_IN_SWITCHES.practiceStep];
    const t = setup();
    // Stored mid-scene: the step is skipped, so the session ends with its safety step.
    const during = await t.engine.respond(t.turn('I need Friday off.'));
    expect(during.body).not.toContain('[Role-play]');
    expect(during.body).toContain('call Tele-MANAS on 14416');
    expect(t.state().finishedAt).toBeTruthy();
    expect(t.state().practice).toBeUndefined();
    // A new person: welcome, then straight to the rating; the practice setup is never sent.
    const fresh = await t.engine.respond({
      ...t.turn('Hi'),
      conversationId: NEW_CONVERSATION,
    });
    expect(fresh.body).toContain('Welcome.');
    expect(fresh.body).not.toContain('practise');
    expect(fresh.body).toContain('How did that feel, from 1 to 5?');
    expect(t.model.characterLine).not.toHaveBeenCalled();
    expect(t.model.hint).not.toHaveBeenCalled();
    expect(t.model.feedback).not.toHaveBeenCalled();
  });
});

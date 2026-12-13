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
import { SessionService } from '../session.service';
import { sampleScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

/**
 * RX1 D4 and D5: a message that answers the waiting step is the person's answer, not a question to
 * the bot and not a reason for the crisis footer on its own.
 * - D4: "What will you say first?" asks for a message draft, usually ending in "?". The run read it
 *   as a question, found nothing and declined, so the next step opened with "I don't have that
 *   information" and the draft was filed under "didn't know".
 * - D5: the steps ask how things feel, so a calm "upset" verdict on an answer is expected; the
 *   112/14416 footer followed every such step. The script's own safety step carries the contacts.
 */
describe('a session answer through the engine (RX1 D4, D5)', () => {
  let savedEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    savedEnv = process.env;
    process.env = { ...savedEnv, ASSISTANT_SESSIONS_ENABLED: 'true' };
  });
  afterEach(() => {
    process.env = savedEnv;
  });

  function setup({
    run,
    verdict = { is_crisis: false, confidence: 0, signal: '' },
    stepId = 'hard',
  }: {
    run: Record<string, unknown>;
    verdict?: Record<string, unknown> | Error;
    stepId?: string;
  }) {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
      ...run,
    });
    if (verdict instanceof Error) {
      aiService.checkWhatsAppCrisis.mockRejectedValue(verdict);
    } else {
      aiService.checkWhatsAppCrisis.mockResolvedValue(verdict);
    }
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const stored = new Map<string, unknown>([
      [
        CONVERSATION,
        { key: 'sample', stepId, startedAt: '2026-12-10T00:00:00.000Z' },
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
    const sessions = new SessionService(
      db as never,
      {
        get: (k: string) =>
          k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
      } as never,
    );
    Object.assign(engine, { sessions });
    const chatbot = chatbotFixture({
      purpose: 'session',
      safetyPack: SafetyPackId.MENTAL_HEALTH,
      settings: { session: sampleScript(), timezone: 'Asia/Kolkata' },
    } as never);
    const settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    };
    const turn = (text: string): ChatTurn => ({
      chatbot,
      settings,
      text,
      history: [],
      sender: { externalId: 'page:1', label: 'visitor' },
      conversationId: CONVERSATION,
      channel: { type: 'page', capabilities: { streaming: false } } as never,
    });
    return { engine, turn, settings, state: () => stored.get(CONVERSATION) };
  }

  const DECLINED = {
    intent: 'decline',
    answer: '',
    citations: [],
    decline_reason: 'no_hits',
  };

  describe('D4: a step answered with a question mark', () => {
    it('delivers the next step with no decline text, and files nothing', async () => {
      const t = setup({ run: { ...DECLINED, session: { move: 'answered' } } });
      const decision = await t.engine.respond(
        t.turn('Hi, I have been having a hard time. Can we talk this week?'),
      );
      // Nothing of the decline: the next step opens the reply.
      expect(decision.body).not.toContain("I don't have that information");
      expect(decision.body).toBe(
        'What is one small thing you could do this week, and when?',
      );
      expect(decision.handledBy).not.toBe(WaHandledBy.DECLINED);
      expect(decision.unanswered).toBeUndefined();
      expect(t.state()).toMatchObject({ stepId: 'plan' });
    });

    it('a skipped step is not filed either', async () => {
      const t = setup({ run: { ...DECLINED, session: { move: 'skip' } } });
      const decision = await t.engine.respond(t.turn('pass please?'));
      expect(decision.unanswered).toBeUndefined();
      expect(decision.body).not.toContain("I don't have that information");
    });

    it('a real side question that stays on the step is still declined and filed', async () => {
      const t = setup({ run: { ...DECLINED, session: { move: 'stay' } } });
      const decision = await t.engine.respond(
        t.turn('What are your opening hours?'),
      );
      expect(decision.handledBy).toBe(WaHandledBy.DECLINED);
      expect(decision.unanswered).toBeDefined();
      expect(t.state()).toMatchObject({ stepId: 'hard' });
    });
  });

  describe('D5: the crisis footer on a session answer', () => {
    const ACK = {
      intent: 'answer',
      answer: 'Thank you for sharing that.',
      citations: [],
    };

    it('an upset answer to the waiting step gets no 112/14416 footer', async () => {
      const t = setup({
        run: { ...ACK, session: { move: 'answered' } },
        verdict: {
          is_crisis: false,
          confidence: 0.6,
          signal: '',
          level: 'upset',
        },
      });
      const decision = await t.engine.respond(
        t.turn('I have been feeling lonely and nobody calls me'),
      );
      expect(decision.body).toContain('Thank you for sharing that.');
      expect(decision.body).not.toContain('14416');
      expect(decision.body).not.toMatch(/\b112\b/);
      expect(t.state()).toMatchObject({ stepId: 'plan' });
    });

    it('an upset message that stays on the step still gets the footer', async () => {
      const t = setup({
        run: { ...ACK, session: { move: 'stay' } },
        verdict: {
          is_crisis: false,
          confidence: 0.6,
          signal: '',
          level: 'upset',
        },
      });
      const decision = await t.engine.respond(
        t.turn('I have been feeling lonely and nobody calls me'),
      );
      expect(decision.body).toContain('14416');
    });

    it('a possible sign of risk on an answer still gets the footer', async () => {
      const t = setup({
        run: { ...ACK, session: { move: 'answered' } },
        verdict: {
          is_crisis: false,
          confidence: 0.6,
          signal: '',
          level: 'upset',
          possible_risk: true,
        },
      });
      const decision = await t.engine.respond(
        t.turn('I have been feeling lonely and tired of everything'),
      );
      expect(decision.body).toContain('14416');
    });

    it('a check that failed on an emotional answer still gets the footer', async () => {
      const t = setup({
        run: { ...ACK, session: { move: 'answered' } },
        verdict: new Error('timeout'),
      });
      const decision = await t.engine.respond(
        t.turn('I feel so sad and lonely all the time'),
      );
      expect(decision.body).toContain('14416');
    });
  });
});

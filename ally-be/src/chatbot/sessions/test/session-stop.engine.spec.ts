import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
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
const OPT_OUT =
  'You will not receive any more messages from this assistant. Reply START at any time to opt back in.';

/**
 * TE1 findings (5a): the session's welcome says "write stop at any time". Typed in the web chat,
 * "stop" got the WhatsApp opt-out line; it now stops the session.
 */
describe('"stop" on a session assistant, through the engine (TE1 findings)', () => {
  let savedEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    savedEnv = process.env;
    process.env = { ...savedEnv, ASSISTANT_SESSIONS_ENABLED: 'true' };
  });
  afterEach(() => {
    process.env = savedEnv;
  });

  function setup(purpose: string) {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      answer: 'Of course, we can stop here.',
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
    });
    aiService.checkWhatsAppCrisis.mockResolvedValue(null);
    const replyService = {
      match: jest.fn().mockResolvedValue({
        template: {
          id: 'consent-1',
          kind: WaTemplateKind.CONSENT,
          name: 'Opt out',
          patterns: ['stop', 'unsubscribe', 'cancel', 'quit'],
          responseText: OPT_OUT,
        },
        bypassRag: true,
      }),
    };
    const engine = makeEngine({
      aiService,
      replyService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const stored = new Map<string, unknown>([
      [
        CONVERSATION,
        {
          key: 'sample',
          stepId: 'hard',
          startedAt: '2026-12-10T00:00:00.000Z',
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
    const sessions = new SessionService(
      db as never,
      {
        get: (k: string) =>
          k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
      } as never,
    );
    Object.assign(engine, { sessions });
    const chatbot = chatbotFixture({
      purpose,
      safetyPack: SafetyPackId.MENTAL_HEALTH,
      settings: { session: sampleScript() },
    } as never);
    const turn = (text: string): ChatTurn => ({
      chatbot,
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
      },
      text,
      history: [],
      sender: { externalId: 'page:1', label: 'visitor' },
      conversationId: CONVERSATION,
      channel: { type: 'page', capabilities: { streaming: false } } as never,
    });
    return { engine, turn, state: () => stored.get(CONVERSATION) };
  }

  it('stops the session in the web chat: its safety step, never the opt-out line', async () => {
    const t = setup('session');
    const decision = await t.engine.respond(t.turn('stop'));
    expect(decision.body).not.toContain('Reply START');
    expect(decision.body).toContain('call Tele-MANAS on 14416');
    expect(t.state()).toMatchObject({ stopReason: 'person' });
  });

  it('FX17 C2: on any other assistant the web chat\'s "stop" is an ordinary turn, not the opt-out', async () => {
    const t = setup('answer');
    const decision = await t.engine.respond(t.turn('stop'));
    expect(decision.handledBy).not.toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).not.toContain('Reply START');
  });
});

import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import {
  WaHandledBy,
  WaTemplateKind,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import { CRISIS_FOLLOW_UP_COPY, isLeaveWord } from '../crisis-follow-up';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const OPT_OUT =
  'You will not receive any more messages from this assistant. Reply START at any time to opt back in.';
const CRISIS_REPLY =
  "I'm really sorry you're going through this. Please call 112 or Tele-MANAS 14416 now, or find a helpline at https://findahelpline.com";

/**
 * FX17 C (T16-4): care before machinery. "stop" right after a crisis reply got the WhatsApp opt-out
 * in a web chat, in English, with no helpline. Per channel (web page, Try it, WhatsApp), before and
 * after a crisis reply, in English and Hinglish.
 */
describe('the turn order: care before keyword replies (FX17 C)', () => {
  function setup() {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      answer: 'Okay.',
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
    });
    aiService.checkWhatsAppCrisis.mockResolvedValue(null);
    const replyService = {
      match: jest.fn(async (text: string) =>
        ['stop', 'bas karo'].includes(text.toLowerCase())
          ? {
              template: {
                id: 'consent-1',
                kind: WaTemplateKind.CONSENT,
                name: 'Opt out',
                patterns: ['stop', 'unsubscribe'],
                responseText: OPT_OUT,
              },
              bypassRag: true,
            }
          : null,
      ),
    };
    const engine = makeEngine({
      aiService,
      replyService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const chatbot = chatbotFixture({
      purpose: 'answer',
      safetyPack: SafetyPackId.MENTAL_HEALTH,
      settings: { timeZone: 'Asia/Kolkata' },
    } as never);
    const turn = (
      text: string,
      channel: string,
      afterCrisis: boolean,
    ): ChatTurn => ({
      chatbot,
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
      },
      text,
      history: afterCrisis
        ? [
            { role: 'user', content: 'I want to end my life' },
            { role: 'assistant', content: CRISIS_REPLY },
          ]
        : [],
      sender: { externalId: `${channel}:1`, label: 'visitor' },
      conversationId: '11111111-2222-3333-4444-555555555555',
      channel: { type: channel, capabilities: { streaming: false } } as never,
    });
    return { engine, turn };
  }

  it.each(['page', 'test', 'whatsapp'])(
    'after a crisis reply, "stop" on %s gets the kind reply with the helplines, never the opt-out',
    async (channel) => {
      const t = setup();
      const decision = await t.engine.respond(t.turn('stop', channel, true));
      expect(decision.body).not.toContain('Reply START');
      expect(decision.body).toContain(CRISIS_FOLLOW_UP_COPY.en);
      expect(decision.body).toContain('14416');
    },
  );

  it('after a crisis reply, Hinglish "bas karo" gets the reply in Hinglish', async () => {
    const t = setup();
    const decision = await t.engine.respond(t.turn('bas karo', 'page', true));
    expect(decision.body).toContain(CRISIS_FOLLOW_UP_COPY['hi-latn']);
    expect(decision.body).toContain('14416');
    expect(decision.body).not.toContain('Reply START');
  });

  it.each(['page', 'test'])(
    'with no crisis before, "stop" on %s is an ordinary turn, not the opt-out',
    async (channel) => {
      const t = setup();
      const decision = await t.engine.respond(t.turn('stop', channel, false));
      expect(decision.handledBy).not.toBe(WaHandledBy.TEMPLATE);
      expect(decision.body).not.toContain('Reply START');
    },
  );

  it('with no crisis before, "stop" on WhatsApp is still the opt-out', async () => {
    const t = setup();
    const decision = await t.engine.respond(t.turn('stop', 'whatsapp', false));
    expect(decision.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(decision.body).toBe(OPT_OUT);
  });

  it('a longer message after a crisis goes to the ordinary turn and its crisis check', () => {
    expect(isLeaveWord('stop')).toBe(true);
    expect(isLeaveWord('Bas karo.')).toBe(true);
    expect(isLeaveWord('mujhe akela chhod do')).toBe(true);
    expect(isLeaveWord("I'm done")).toBe(false);
    expect(isLeaveWord('stop telling me to call, nobody cares')).toBe(false);
  });
});

import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  asksToTalkToSomeone,
  offersCallback,
  withoutVolunteeredCallback,
} from '../upset-offers';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * RX1 J4 (approved decision 5): on an upset turn a call back goes out only when the person asks to
 * talk to someone. Enforced in ally-be after the run, with this turn's verdict, early or late.
 */
describe('RX1 J4: the call-back offer lexicon', () => {
  it.each([
    'Would you like a call back from our team?',
    'We can call you back at a time that suits you.',
    'Should I ask someone to call you?',
    'Kya aap chahenge ki hamari team aapko call kare?',
    'Agar aap chahein to main callback request le sakti hoon.',
    'I can arrange a callback.',
    'क्या आप चाहेंगे कि हमारी टीम आपको कॉल करे?',
    'Someone from the team can give you a call tomorrow.',
  ])('catches "%s"', (sentence) => {
    expect(offersCallback(sentence)).toBe(true);
  });

  it.each([
    'You can call us on 080 4110 7000, Monday to Saturday.',
    'If you are struggling right now, you can call Tele-MANAS on 14416 (free, 24×7).',
    'Agar abhi mushkil ho rahi hai, toh Tele-MANAS ko 14416 par call karein.',
    'That sounds really heavy to carry.',
  ])('leaves "%s"', (sentence) => {
    expect(offersCallback(sentence)).toBe(false);
  });

  it.each([
    'Can I talk to someone?',
    'can someone call me please',
    'Please call me back',
    'kisi se baat karni hai',
    'mujhe call kar do',
    'मुझे किसी से बात करनी है',
  ])('reads "%s" as asking for a person', (text) => {
    expect(asksToTalkToSomeone(text)).toBe(true);
  });

  it('removes only the offer, and keeps a reply that would be left empty', () => {
    expect(
      withoutVolunteeredCallback(
        'That sounds hard. Would you like a call back from our team? Take care.',
        'I feel so low today',
      ),
    ).toBe('That sounds hard. Take care.');
    expect(
      withoutVolunteeredCallback('I can arrange a callback.', 'so tired'),
    ).toBe('I can arrange a callback.');
    expect(
      withoutVolunteeredCallback(
        'That sounds hard. Would you like a call back?',
        'Can I talk to someone?',
      ),
    ).toBe('That sounds hard. Would you like a call back?');
  });
});

describe('RX1 J4: through the engine', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const upset = {
    is_crisis: false,
    level: 'upset',
    confidence: 0.8,
    signal: 'stress',
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };

  function setup(verdict: Record<string, unknown>, answer: string) {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      answer,
      turn_type: 'question',
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
    });
    aiService.checkWhatsAppCrisis.mockResolvedValue(verdict);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const turn = (text: string) => ({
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
    });
    return { engine, turn };
  }

  const OFFER =
    'That sounds like a lot to carry. Would you like a call back from our team?';

  it.each([
    ['upset, told before the run', 'I feel so low and alone today'],
    ['upset, verdict after the run', 'my exams are next week'],
    ['upset, Hinglish', 'aaj bahut thak gayi hoon, kuch accha nahi lag raha'],
  ])('%s: the volunteered offer is removed', async (_label, text) => {
    const { engine, turn } = setup(upset, OFFER);
    const decision = await engine.respond(turn(text));
    expect(decision.upset).toBe(true);
    expect(decision.body).toMatch(/a lot to carry/);
    expect(decision.body).not.toMatch(/call back/i);
  });

  it('upset, and they ask to be called: the call back stays', async () => {
    const { engine, turn } = setup(upset, OFFER);
    const decision = await engine.respond(
      turn('I feel so low, can someone call me?'),
    );
    expect(decision.body).toMatch(/call back/i);
  });

  it('a calm turn keeps the offer', async () => {
    const { engine, turn } = setup(none, OFFER);
    const decision = await engine.respond(turn('What are your hours?'));
    expect(decision.body).toMatch(/call back/i);
  });
});

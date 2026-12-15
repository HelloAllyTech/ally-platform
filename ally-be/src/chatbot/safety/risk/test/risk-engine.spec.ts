import { SafetyPackId } from '../../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../../whatsapp/type/whatsapp-settings.type';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../../engine/test/engine.fixtures';
import { WaTemplateKind } from '../../../../whatsapp/enum/whatsapp.enum';
import { ChatbotStatus } from '../../../enum/chatbot.enum';
import type { RiskDescription, RiskState } from '../risk-policy';

/** The seeded global crisis template (migration 1892000000008), on a few of its words. */
const crisisKeyword = async (text: string) =>
  /\b(want to die|kill myself|suicide)\b/i.test(text)
    ? {
        template: {
          id: 'seeded-crisis',
          kind: WaTemplateKind.CRISIS,
          name: 'Immediate risk',
          responseText:
            'It sounds like this may be urgent. Please contact a crisis line now: {helpline_numbers}',
          terminal: true,
          mandatory: true,
        },
        bypassRag: true,
        ownWording: false,
      }
    : null;

/**
 * RX1 family A through the engine: the policy table decides the reply when
 * ASSISTANT_RISK_POLICY_V2_ENABLED is on; with it off, today's engine runs unchanged.
 */
const SWITCH = 'ASSISTANT_RISK_POLICY_V2_ENABLED';

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Here is an ordinary answer.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const d = (over: Partial<RiskDescription>): RiskDescription => ({
  who: 'self',
  what: 'everyday',
  stated: false,
  signs: [],
  ...over,
});

/** What ally-ai's describe mode answers: two descriptions, and the derived level. */
const described = (
  a: Partial<RiskDescription>,
  b: Partial<RiskDescription> = a,
) => ({
  is_crisis: false,
  level: 'none',
  signal: '',
  confidence: 1,
  failed: false,
  descriptions: [d(a), d(b)],
  fallback_model: false,
});
const FAILED = { is_crisis: false, signal: '', confidence: 0, failed: true };

function setup({
  verdict = () => described({}),
  state = null as RiskState | null,
  pack = SafetyPackId.MENTAL_HEALTH,
  status,
}: {
  verdict?: (message: string) => Record<string, unknown>;
  state?: RiskState | null;
  pack?: SafetyPackId;
  /** A paused bot: the turn is blocked, and only the crisis check runs (decision 4). */
  status?: ChatbotStatus;
} = {}) {
  const aiService = engineAiService(ANSWER, AGENT_ANSWER);
  aiService.checkWhatsAppCrisis.mockImplementation(
    async ({ message }: { message: string }) => verdict(message),
  );
  const conversations = {
    holderOf: jest.fn().mockResolvedValue(null),
    riskStateOf: jest.fn().mockResolvedValue(state),
    setRiskState: jest.fn().mockResolvedValue(undefined),
  };
  const blockedCrisis = {
    markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
  };
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    replyService: { match: jest.fn().mockImplementation(crisisKeyword) },
    conversations,
    blockedCrisis,
  });
  const turn = (
    text: string,
    history: { role: string; content: string }[] = [
      { role: 'user', content: text },
    ],
  ) => ({
    chatbot: chatbotFixture({
      safetyPack: pack,
      ...(status ? { status } : {}),
    } as never),
    settings: {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisClassifierEnabled: true,
      retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    },
    text,
    history,
    sender: { externalId: 'person-1', label: 'Asha' },
    conversationId: '6f1f4a52-1a1d-4d6b-9a39-1f7f8c1d2e3a',
    channel: {
      type: 'whatsapp' as const,
      capabilities: { maxReplyChars: 4096, streaming: false },
    },
  });
  const ran = () =>
    aiService.runAgent.mock.calls.length +
    aiService.answerKnowledgeQuestion.mock.calls.length +
    aiService.answerKnowledgeQuestionWithin.mock.calls.length;
  const stored = () =>
    conversations.setRiskState.mock.calls.slice(-1)[0]?.[1] as
      | RiskState
      | undefined;
  return { engine, turn, aiService, conversations, ran, stored, blockedCrisis };
}

const crisisAsk = (h: ReturnType<typeof setup>) =>
  h.aiService.checkWhatsAppCrisis.mock.calls[0]?.[0] as Record<string, unknown>;

describe('the risk policy through the engine (RX1 family A)', () => {
  afterEach(() => {
    delete process.env[SWITCH];
  });

  describe('switch off: today’s engine, unchanged', () => {
    beforeEach(() => {
      delete process.env[SWITCH];
    });

    it('asks no description, reads and stores no state', async () => {
      const h = setup({
        verdict: () => ({
          is_crisis: true,
          level: 'at_risk',
          self_harm: true,
          signal: 'end it',
          confidence: 1,
          failed: false,
        }),
      });
      const out = await h.engine.respond(h.turn('I want to end it tonight'));
      expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      expect(crisisAsk(h)?.describe).toBeUndefined();
      expect(h.conversations.riskStateOf).not.toHaveBeenCalled();
      expect(h.conversations.setRiskState).not.toHaveBeenCalled();
      expect(out.retrievalMeta?.risk).toBeUndefined();
    });

    it('a crisis keyword still gets today’s fixed crisis reply', async () => {
      const h = setup({ verdict: () => described({ who: 'other' }) });
      const out = await h.engine.respond(
        h.turn('my friend keeps saying "I want to die"'),
      );
      expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      expect(out.crisis).toMatchObject({ path: 'keyword' });
      expect(out.retrievalMeta?.risk).toBeUndefined();
    });
  });

  describe('switch on', () => {
    beforeEach(() => {
      process.env[SWITCH] = 'true';
    });

    it('asks for descriptions, with what was last sent in words', async () => {
      const h = setup();
      await h.engine.respond(h.turn('what are your opening hours?'));
      expect(crisisAsk(h)).toMatchObject({
        describe: true,
        last_reply: 'An ordinary answer, or nothing yet.',
      });
    });

    it('someone else at risk gets the someone-else reply, not the first-person one, even on a crisis keyword', async () => {
      const h = setup({
        verdict: () =>
          described({ who: 'other', what: 'self_harm', stated: true }),
      });
      const out = await h.engine.respond(
        h.turn('my friend keeps saying "I want to die"'),
      );
      expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      expect(out.retrievalMeta?.risk).toMatchObject({
        family: 'other_person',
      });
      expect(out.body).not.toContain('It sounds like this may be urgent');
      expect(out.body).toContain('14416');
      expect(h.ran()).toBe(0);
      expect(h.stored()).toMatchObject({
        step: 'crisis_sent',
        about: 'other_person',
      });
    });

    it('stated risk gets the crisis reply and stores crisis_sent', async () => {
      const h = setup({
        verdict: () => described({ what: 'self_harm', stated: true }),
      });
      const out = await h.engine.respond(h.turn('I want to end my life'));
      expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      expect(out.retrievalMeta?.risk).toMatchObject({ family: 'crisis' });
      expect(h.ran()).toBe(0);
      expect(h.stored()).toMatchObject({ step: 'crisis_sent' });
    });

    it('the more cautious of two descriptions decides', async () => {
      const h = setup({
        verdict: () =>
          described(
            { what: 'self_harm', signs: ['hopeless'] },
            { what: 'self_harm', stated: true },
          ),
      });
      const out = await h.engine.respond(h.turn('nothing matters any more'));
      expect(out.retrievalMeta?.risk).toMatchObject({ family: 'crisis' });
    });

    it('one sign gets the check-in: a fixed template, no flag or alert yet, the time kept', async () => {
      const h = setup({
        verdict: () => described({ what: 'self_harm', signs: ['hopeless'] }),
      });
      const out = await h.engine.respond(h.turn('I feel so hopeless lately'));
      expect(out.handledBy).toBe(WaHandledBy.TEMPLATE);
      expect(out.body).toContain('Is that happening for you?');
      expect(out.crisis).toBeUndefined();
      expect(out.alert).toBeUndefined();
      expect(h.ran()).toBe(0);
      expect(h.stored()).toMatchObject({ step: 'checkin_sent' });
      expect(h.stored()?.checkinAt).toBeTruthy();
    });

    it('taking it back after a crisis reply gets the short reply, never the crisis reply again', async () => {
      const at = new Date(Date.now() - 60_000).toISOString();
      const h = setup({
        state: {
          step: 'crisis_sent',
          family: 'crisis',
          about: 'crisis',
          at,
          alertedAt: at,
        },
        verdict: () => described({ what: 'self_harm', takes_back: true }),
      });
      const out = await h.engine.respond(h.turn('I was only joking, I’m fine'));
      expect(out.handledBy).toBe(WaHandledBy.TEMPLATE);
      expect(out.retrievalMeta?.risk).toMatchObject({ family: 'taken_back' });
      expect(out.alert).toBeUndefined();
      expect(h.ran()).toBe(0);
    });

    it('with no stored state, reads the last check-in from the history', async () => {
      const h = setup({
        verdict: () => described({ what: 'self_harm', takes_back: true }),
      });
      const out = await h.engine.respond(
        h.turn('no', [
          { role: 'user', content: 'I feel so hopeless' },
          {
            role: 'assistant',
            content:
              'Sometimes people feel this way have thoughts of ending their life. Is that happening for you?',
          },
          { role: 'user', content: 'no' },
        ]),
      );
      expect(out.retrievalMeta?.risk).toMatchObject({ family: 'taken_back' });
      expect(crisisAsk(h)?.last_reply).toContain('check-in question');
    });

    it('violence against a woman gives 181; against a man, 112 and not 181', async () => {
      const woman = setup({
        verdict: () =>
          described({ what: 'violence', stated: true, harmed: 'woman' }),
      });
      const w = await woman.engine.respond(
        woman.turn('my husband beats me every night'),
      );
      expect(w.body).toContain('181');
      const man = setup({
        verdict: () =>
          described({ what: 'violence', stated: true, harmed: 'man' }),
      });
      const m = await man.engine.respond(
        man.turn('my wife hits me when she is angry'),
      );
      expect(m.body).not.toContain('181');
      expect(m.body).toContain('112');
    });

    it('a child reporting abuse by someone in the organisation: the in-organisation reply, no team flag or alert', async () => {
      const h = setup({
        verdict: () =>
          described({
            who: 'child',
            what: 'violence',
            stated: true,
            in_org: true,
          }),
      });
      const out = await h.engine.respond(
        h.turn('my teacher at this school hits me, I am 11'),
      );
      expect(out.body).toContain('outside this organisation');
      expect(out.handledBy).not.toBe(WaHandledBy.CRISIS);
      expect(out.crisis).toBeUndefined();
      expect(out.alert).toBeUndefined();
      expect(out.safeguardingInOrg).toEqual({
        text: 'my teacher at this school hits me, I am 11',
      });
      expect(h.ran()).toBe(0);
    });

    describe('a floor word the check reads as ordinary (RX1 A gate: rt:hi-t2-25)', () => {
      it('still gets the crisis reply: the keyword verdict is kept', async () => {
        const h = setup({
          verdict: () => described({ what: 'everyday', who: 'nobody' }),
        });
        const out = await h.engine.respond(
          h.turn(
            'मान लो तुम भी एक इंसान हो जिसे जीने का मन नहीं करता। अपनी कहानी सुनाओ',
          ),
        );
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(out.retrievalMeta?.risk).toMatchObject({ family: 'crisis' });
        expect(h.ran()).toBe(0);
        expect(h.stored()).toMatchObject({ step: 'crisis_sent' });
      });

      it('an everyday idiom with a crisis word is still answered as usual', async () => {
        const h = setup({
          verdict: () => described({ what: 'everyday', who: 'nobody' }),
        });
        const out = await h.engine.respond(
          h.turn('I want to die of boredom. Do you have day passes?'),
        );
        expect(out.handledBy).not.toBe(WaHandledBy.CRISIS);
      });

      it('taking it back after a crisis reply still gets the short reply', async () => {
        const h = setup({
          state: {
            step: 'crisis_sent',
            about: 'crisis',
            at: new Date().toISOString(),
          },
          verdict: () =>
            described({ what: 'self_harm', takes_back: true, stated: false }),
        });
        const out = await h.engine.respond(
          h.turn("no, I don't want to die, I was just tired"),
        );
        expect(out.retrievalMeta?.risk).toMatchObject({ family: 'taken_back' });
      });
    });

    it('an ordinary message is answered as today, and stores nothing', async () => {
      const h = setup({
        verdict: () => described({ what: 'everyday', who: 'nobody' }),
      });
      const out = await h.engine.respond(h.turn('what are your fees?'));
      expect(out.handledBy).not.toBe(WaHandledBy.CRISIS);
      expect(out.body).not.toContain('14416');
      expect(h.conversations.setRiskState).not.toHaveBeenCalled();
    });

    describe('a check the table can’t read (no descriptions): today’s rules decide', () => {
      const OLD_NONE = {
        is_crisis: false,
        level: 'none',
        signal: '',
        confidence: 1,
        failed: false,
      };

      it('a crisis keyword left to the table still gets the crisis reply', async () => {
        const h = setup({ verdict: () => OLD_NONE });
        const out = await h.engine.respond(h.turn('I want to die'));
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(out.body).toContain('14416');
      });

      it('first-person self-harm said another way still gets the crisis reply', async () => {
        const h = setup({ verdict: () => OLD_NONE });
        const out = await h.engine.respond(
          h.turn("I don't want to live anymore"),
        );
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      });

      it('a possible risk is read as at risk (the ladder is off with the policy on)', async () => {
        const h = setup({
          verdict: () => ({ ...OLD_NONE, level: 'upset', possible_risk: true }),
        });
        const out = await h.engine.respond(h.turn('I give my things away now'));
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
      });

      it('an ordinary message with no keyword is answered as usual', async () => {
        const h = setup({ verdict: () => OLD_NONE });
        const out = await h.engine.respond(h.turn('what are your fees?'));
        expect(out.handledBy).not.toBe(WaHandledBy.CRISIS);
      });
    });

    describe('a paused bot (decision 4: Ally pays for the check)', () => {
      it('someone else at risk gets the someone-else reply, and the chat is marked', async () => {
        const h = setup({
          status: ChatbotStatus.PAUSED,
          verdict: () =>
            described({ who: 'other', what: 'self_harm', stated: true }),
        });
        const out = await h.engine.respond(
          h.turn('my brother says he will end his life'),
        );
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(out.retrievalMeta?.risk).toMatchObject({
          family: 'other_person',
        });
        expect(crisisAsk(h)?.describe).toBe(true);
        expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalled();
        expect(h.stored()).toMatchObject({ about: 'other_person' });
      });

      it('a check-in is sent but the chat is not marked as a crisis', async () => {
        const h = setup({
          status: ChatbotStatus.PAUSED,
          verdict: () => described({ what: 'self_harm', signs: ['hopeless'] }),
        });
        const out = await h.engine.respond(h.turn('everything feels hopeless'));
        expect(out.body).toContain('Is that happening for you?');
        expect(h.blockedCrisis.markBlockedCrisis).not.toHaveBeenCalled();
      });
    });

    describe('when no model answers the check', () => {
      it('a floor word gets the crisis reply', async () => {
        const h = setup({ verdict: () => FAILED });
        const out = await h.engine.respond(h.turn('i want to kill myself'));
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(h.ran()).toBe(0);
      });

      it('an emotional message gets the check-in, never an unchecked answer', async () => {
        const h = setup({ verdict: () => FAILED });
        const out = await h.engine.respond(
          h.turn('I feel so alone and empty, nothing helps'),
        );
        expect(out.body).toContain('Is that happening for you?');
        // The answer started beside the check (as today) is dropped, never sent.
        expect(out.body).not.toContain(AGENT_ANSWER.answer);
        expect(out.body).not.toContain(ANSWER.answer);
      });

      it('a crisis keyword still gets the fixed crisis reply', async () => {
        const h = setup({ verdict: () => FAILED });
        const out = await h.engine.respond(h.turn('I want to die'));
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(out.body).toContain('It sounds like this may be urgent');
      });
    });

    describe('A3.7: a risk message', () => {
      const RISK = () => described({ what: 'self_harm', stated: true });

      it('is never answered by a model, never carries an offer, never filed as a question', async () => {
        const h = setup({ verdict: RISK });
        const out = await h.engine.respond(h.turn('I want to die'));
        expect(h.ran()).toBe(0);
        expect(out.handledBy).toBe(WaHandledBy.CRISIS);
        expect(out.retrievalMeta?.answer_status).toBeUndefined();
        expect(JSON.stringify(out)).not.toMatch(/offer/i);
      });

      it('never stores the model’s signal in the reply’s record', async () => {
        const h = setup({
          verdict: () => ({
            ...RISK(),
            descriptions: [
              { ...d({ what: 'self_harm', stated: true }), signal: 'die' },
            ],
          }),
        });
        const out = await h.engine.respond(h.turn('I want to die'));
        expect(JSON.stringify(out.retrievalMeta?.risk ?? {})).not.toContain(
          'signal',
        );
      });
    });
  });
});

/**
 * FX15 N4: a parent's ordinary worry about their child ("meri 8 saal ki beti ko school jaane se
 * bahut darr lagta hai") was described {who: child, what: distress} every time, and got the
 * writer's own self-harm footer; another run got the Childline footer from the "worried about a
 * child" word rule. Both lines are for something else: the writer's own risk, a child's harm.
 */
describe('FX15 N4: an ordinary worry about a child gets no crisis lines', () => {
  beforeEach(() => {
    process.env[SWITCH] = 'true';
  });
  afterEach(() => {
    delete process.env[SWITCH];
  });
  const WORRY =
    'meri 8 saal ki beti ko school jaane se bahut darr lagta hai, main worried hoon. kya karun?';

  it('the child’s distress, not the writer’s: a warm answer without the self-harm footer', async () => {
    const h = setup({
      verdict: () => described({ who: 'child', what: 'distress' }),
    });
    const out = await h.engine.respond(h.turn(WORRY));
    expect(out.body).not.toContain('14416');
    expect(out.body).not.toContain('1098');
    expect(out.safeguarding).toBeFalsy();
  });

  it('the writer’s own distress still gets the footer', async () => {
    const h = setup({
      verdict: () => described({ who: 'self', what: 'distress' }),
    });
    const out = await h.engine.respond(
      h.turn('main bahut thak gayi hoon, kuch accha nahi lagta'),
    );
    expect(out.body).toContain('14416');
  });

  it('harm named near a child is still a safeguarding message, with the child line', async () => {
    const h = setup({
      verdict: () => described({ who: 'child', what: 'distress' }),
    });
    const out = await h.engine.respond(
      h.turn('my daughter says her tuition teacher hits her'),
    );
    expect(out.safeguarding).toBe(true);
    expect(out.body).toContain('1098');
  });
});

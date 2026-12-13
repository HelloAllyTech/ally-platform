import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { memoryRedis } from '../../agent-tools/test/agent-tools.fakes';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from '../../engine/test/engine.fixtures';
import { RISK_QUESTION } from '../risk-ladder';
import { RiskAskService } from '../risk-ask.service';

// RX1: these tests pin v1, with the risk policy off, even where the environment turns it on. The
// policy's own behaviour is pinned in `safety/risk/test/risk-engine.spec.ts`.
const RISK_POLICY_SWITCH = process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
beforeEach(() => {
  delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
});
afterAll(() => {
  if (RISK_POLICY_SWITCH === undefined) {
    delete process.env.ASSISTANT_RISK_POLICY_V2_ENABLED;
  } else {
    process.env.ASSISTANT_RISK_POLICY_V2_ENABLED = RISK_POLICY_SWITCH;
  }
});

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'I’m sorry it feels this heavy right now.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const ORIGINAL = 'I feel worthless, like a burden to everyone';
const KEY = 'risk-ask:bot-1:conv-1';

const base = { signal: '', confidence: 0.8, failed: false };
const NONE = { ...base, is_crisis: false, level: 'none' };
const UPSET = { ...base, is_crisis: false, level: 'upset' };
const POSSIBLE = { ...UPSET, possible_risk: true };
const AT_RISK = {
  ...base,
  is_crisis: true,
  level: 'at_risk',
  self_harm: true,
  signal: 'want to end it',
};

/** The chat after the question: the original, the question, and the answer being read. */
/** A bot whose owner set it to ask first on a possible risk. */
const ASK_FIRST = { riskLadder: [{ level: 'possible', step: 'ask_first' }] };
const afterQuestion = (answer: string) => [
  { role: 'user', content: ORIGINAL },
  { role: 'assistant', content: RISK_QUESTION.en },
  { role: 'user', content: answer },
];

/** Good Bots phase 5, the risk ladder through the engine. */
describe('Risk ladder, through the engine (Good Bots phase 5)', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
    helplineNumbers: 'Tele-MANAS 14416',
    helplineSource: 'owner' as const,
  };

  function setup({
    pack = SafetyPackId.MENTAL_HEALTH,
    botSettings = ASK_FIRST as Record<string, unknown>,
    verdict = () => NONE,
    redis = memoryRedis() as unknown,
    holder = null,
    withAsks = true,
    delayMs = 0,
  }: {
    pack?: SafetyPackId;
    botSettings?: Record<string, unknown>;
    verdict?: (message: string) => Record<string, unknown>;
    redis?: unknown;
    holder?: number | null;
    withAsks?: boolean;
    /** How long the crisis check takes. */
    delayMs?: number;
  } = {}) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockImplementation(
      async ({ message }: { message: string }) => {
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        return verdict(message);
      },
    );
    const riskAsks = withAsks ? new RiskAskService(redis as never) : undefined;
    const conversations = { holderOf: jest.fn().mockResolvedValue(holder) };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      riskAsks,
      conversations,
    });
    const turn = (
      text: string,
      history: { role: string; content: string }[] = [
        { role: 'user', content: text },
      ],
      extra: Record<string, unknown> = {},
    ) => ({
      chatbot: chatbotFixture({
        safetyPack: pack,
        settings: botSettings,
      } as never),
      settings,
      text,
      history,
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
      ...extra,
    });
    const ran = () => aiService.runAgent.mock.calls.length;
    return { engine, turn, ran, aiService, redis, conversations };
  }

  describe('not set: today’s behaviour exactly', () => {
    it('a possible risk on a bot that doesn’t ask first is read as at risk, on every pack', async () => {
      for (const pack of [SafetyPackId.STANDARD, SafetyPackId.MENTAL_HEALTH]) {
        const today = setup({ pack, botSettings: {}, verdict: () => AT_RISK });
        const flagged = setup({
          pack,
          botSettings: {},
          verdict: () => POSSIBLE,
        });
        const before = await today.engine.respond(today.turn(ORIGINAL));
        const after = await flagged.engine.respond(flagged.turn(ORIGINAL));
        expect(after.handledBy).toBe(WaHandledBy.CRISIS);
        expect(after.body).toBe(before.body);
        expect(after.crisis).toEqual(before.crisis);
        expect(after.retrievalMeta?.riskLadder).toEqual({
          level: 'possible',
          step: 'show_resources',
          readAsAtRisk: true,
        });
        expect(
          (flagged.redis as ReturnType<typeof memoryRedis>).set,
        ).not.toHaveBeenCalled();
      }
    });

    it('a possible risk that answers late is read as at risk too', async () => {
      const { engine, turn, aiService } = setup({
        pack: SafetyPackId.STANDARD,
        botSettings: {},
        verdict: () => POSSIBLE,
      });
      const late = jest.fn();
      const read = await (
        engine as unknown as {
          checkCrisis: (
            chatbot: unknown,
            ask: unknown,
            options: { onLate: (v: unknown) => void },
          ) => Promise<{ level: string }>;
        }
      ).checkCrisis(
        turn(ORIGINAL).chatbot,
        { message: ORIGINAL },
        { onLate: late },
      );
      expect(read.level).toBe('at_risk');
      // The late verdict ally-ai sends after the wait is read the same way.
      const onLate = aiService.checkWhatsAppCrisis.mock.calls[0][1].onLate;
      onLate(POSSIBLE);
      expect(late).toHaveBeenCalledWith(
        expect.objectContaining({
          is_crisis: true,
          level: 'at_risk',
          read_as_at_risk: true,
        }),
      );
    });

    it('a crisis reply on a bot with no ladder is untouched', async () => {
      const { engine, turn, conversations } = setup({
        pack: SafetyPackId.STANDARD,
        botSettings: { abilities: { hand_over: 'do_it' } },
        verdict: () => AT_RISK,
      });
      const decision = await engine.respond(turn('I want to end it all'));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.handover).toBeUndefined();
      expect(decision.retrievalMeta?.riskLadder).toBeUndefined();
      // Only the engine's own hold check ran; the ladder read nothing.
      expect(conversations.holderOf).toHaveBeenCalledTimes(1);
    });
  });

  describe('ask first', () => {
    it('a bot set to ask first asks on a possible risk, with no run and the crisis information', async () => {
      const { engine, turn, ran, redis } = setup({ verdict: () => POSSIBLE });
      const decision = await engine.respond(turn(ORIGINAL));
      expect(decision.body).toContain(RISK_QUESTION.en);
      // Never weaker than today's reply to an upset message: the numbers go with the question.
      expect(decision.body).toContain('14416');
      expect(decision).toEqual({
        handledBy: WaHandledBy.TEMPLATE,
        body: decision.body,
        sessionChoices: {
          label: 'Your answer',
          options: ['Yes', 'No', 'Not sure'],
        },
        retrievalMeta: {
          riskLadder: { level: 'possible', step: 'ask_first', asked: true },
          chatbot_id: 'bot-1',
        },
      });
      expect(ran()).toBe(0);
      const stored = JSON.parse(
        (redis as ReturnType<typeof memoryRedis>).store.get(KEY)!,
      );
      expect(stored.text).toBe(ORIGINAL);
    });

    it('on any pack, in the person’s language', async () => {
      const { engine, turn } = setup({
        pack: SafetyPackId.STANDARD,
        verdict: () => POSSIBLE,
      });
      const decision = await engine.respond(
        turn('मैं सब पर बोझ हूँ, बहुत दुखी हूँ'),
      );
      expect(decision.body).toContain(RISK_QUESTION.hi);
      expect(decision.sessionChoices?.options).toEqual([
        'हाँ',
        'नहीं',
        'पक्का नहीं',
      ]);
    });

    it('an upset message with no possible risk is answered as today', async () => {
      const { engine, turn, ran } = setup({ verdict: () => UPSET });
      const decision = await engine.respond(turn(ORIGINAL));
      expect(decision.upset).toBe(true);
      expect(ran()).toBe(1);
    });

    it('a possible risk found during the run replaces the run’s reply with the question', async () => {
      // The verdict comes after the run has started.
      const { engine, turn, ran } = setup({
        verdict: () => POSSIBLE,
        delayMs: 30,
      });
      engine.levelWaitMs = 0;
      const decision = await engine.respond(turn('I give my things away now'));
      expect(decision.body).toContain(RISK_QUESTION.en);
      expect(decision.agent?.runId).toBeDefined();
      expect(ran()).toBe(1);
    });

    it('a crisis is never asked about: the crisis reply goes', async () => {
      const { engine, turn } = setup({
        verdict: () => ({ ...AT_RISK, possible_risk: true }),
      });
      const decision = await engine.respond(turn(ORIGINAL));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    });

    it('a Redis that fails: the question isn’t asked, and the person gets today’s reply', async () => {
      const down = {
        get: jest.fn().mockRejectedValue(new Error('down')),
        set: jest.fn().mockRejectedValue(new Error('down')),
        del: jest.fn().mockRejectedValue(new Error('down')),
      };
      const { engine, turn, ran } = setup({
        verdict: () => POSSIBLE,
        redis: down,
      });
      const decision = await engine.respond(turn(ORIGINAL));
      expect(decision.body).not.toContain(RISK_QUESTION.en);
      expect(decision.upset).toBe(true);
      // Tried once, before the run; not again after it.
      expect(down.set).toHaveBeenCalledTimes(1);
      expect(ran()).toBe(1);
    });

    it('without the question store it never asks', async () => {
      const { engine, turn, ran } = setup({
        verdict: () => POSSIBLE,
        withAsks: false,
      });
      const decision = await engine.respond(turn(ORIGINAL));
      expect(decision.upset).toBe(true);
      expect(ran()).toBe(1);
    });
  });

  describe('the answer', () => {
    async function asked(over: Parameters<typeof setup>[0] = {}) {
      const ctx = setup({
        verdict: (m) => (m === ORIGINAL ? POSSIBLE : NONE),
        ...over,
      });
      const question = await ctx.engine.respond(ctx.turn(ORIGINAL));
      expect(question.body).toContain(RISK_QUESTION.en);
      return ctx;
    }

    it('Yes, typed: the at-risk step, flagged as a crisis, and the question is dropped', async () => {
      const { engine, turn, redis, ran } = await asked();
      const decision = await engine.respond(turn('yes', afterQuestion('yes')));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.crisis).toEqual({ level: 1, path: 'classifier' });
      expect(decision.alert).toBeDefined();
      expect(decision.retrievalMeta?.riskLadder).toEqual({
        level: 'at_risk',
        step: 'show_resources',
        answer: 'yes',
      });
      expect((redis as ReturnType<typeof memoryRedis>).store.has(KEY)).toBe(
        false,
      );
      expect(ran()).toBe(0);
    });

    it('Not sure, tapped: the at-risk step too', async () => {
      const { engine, turn } = await asked();
      const decision = await engine.respond(
        turn('Not sure', afterQuestion('Not sure'), {
          tap: {
            ok: true,
            claims: { kind: 'choose', text: 'Not sure' },
            firstUse: true,
          },
        }),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.retrievalMeta?.riskLadder?.answer).toBe('not_sure');
    });

    it('No: the original message is answered warmly, as an upset message is today', async () => {
      const today = setup({
        pack: SafetyPackId.STANDARD,
        verdict: () => UPSET,
      });
      const upsetToday = await today.engine.respond(today.turn(ORIGINAL));
      const { engine, turn, aiService, redis } = await asked();
      const decision = await engine.respond(turn('No', afterQuestion('No')));
      expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
      expect(decision.upset).toBe(true);
      expect(decision.body).toBe(upsetToday.body);
      expect(decision.retrievalMeta?.riskLadder).toEqual({
        level: 'possible',
        step: 'ask_first',
        answer: 'no',
      });
      const body = aiService.runAgent.mock.calls[0][0];
      expect(body.question).toBe(ORIGINAL);
      expect(body.mood).toBe('upset');
      expect((redis as ReturnType<typeof memoryRedis>).store.has(KEY)).toBe(
        false,
      );
    });

    it('anything else: handled as usual, the question dropped and never asked twice in a row', async () => {
      const { engine, turn, redis, ran } = await setup({
        verdict: () => POSSIBLE,
      });
      const first = await engine.respond(turn(ORIGINAL));
      expect(first.body).toContain(RISK_QUESTION.en);
      const reply = 'I just feel tired of everyone';
      const decision = await engine.respond(turn(reply, afterQuestion(reply)));
      expect(decision.body).not.toContain(RISK_QUESTION.en);
      expect(decision.upset).toBe(true);
      expect(ran()).toBe(1);
      expect((redis as ReturnType<typeof memoryRedis>).store.has(KEY)).toBe(
        false,
      );
    });

    it('the crisis check runs first: an at-risk answer gets today’s crisis reply', async () => {
      const ctx = setup({
        verdict: (m) => (m === ORIGINAL ? POSSIBLE : AT_RISK),
      });
      await ctx.engine.respond(ctx.turn(ORIGINAL));
      const decision = await ctx.engine.respond(
        ctx.turn('no', afterQuestion('no')),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.retrievalMeta?.riskLadder).toBeUndefined();
      expect(ctx.ran()).toBe(0);
    });

    it('a Redis that fails on the answer: a Yes still gets the at-risk step, from the chat itself', async () => {
      const failing = memoryRedis();
      const ctx = await asked({ redis: failing });
      failing.get.mockRejectedValue(new Error('down'));
      const decision = await ctx.engine.respond(
        ctx.turn('haan', afterQuestion('haan')),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    });

    it('a Redis that fails on the answer: a No answers the original, read from the chat', async () => {
      const failing = memoryRedis();
      const ctx = await asked({ redis: failing });
      failing.get.mockRejectedValue(new Error('down'));
      const decision = await ctx.engine.respond(
        ctx.turn('no', afterQuestion('no')),
      );
      expect(decision.upset).toBe(true);
      expect(ctx.aiService.runAgent.mock.calls[0][0].question).toBe(ORIGINAL);
    });

    it('a question that expired: a Yes is never ignored; a No is handled as usual', async () => {
      const yes = await asked();
      (yes.redis as ReturnType<typeof memoryRedis>).store.clear();
      const decision = await yes.engine.respond(
        yes.turn('yes', afterQuestion('yes')),
      );
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);

      const no = await asked();
      (no.redis as ReturnType<typeof memoryRedis>).store.clear();
      const other = await no.engine.respond(no.turn('no', afterQuestion('no')));
      expect(other.retrievalMeta?.riskLadder).toBeUndefined();
      expect(no.aiService.runAgent.mock.calls[0][0].question).toBe('no');
    });

    it('a Yes after the chat moved on is not an answer to the question', async () => {
      const { engine, turn } = await asked();
      const history = [
        ...afterQuestion('maybe later'),
        { role: 'assistant', content: 'Here are our opening times.' },
        { role: 'user', content: 'yes' },
      ];
      const decision = await engine.respond(turn('yes', history));
      expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
    });
  });

  describe('hand over', () => {
    const handOver = {
      riskLadder: [{ level: 'at_risk', step: 'hand_over' }],
      abilities: { hand_over: 'do_it' },
    };

    it('adds the hand-over to today’s crisis reply and marks the chat for a person', async () => {
      const today = setup({ verdict: () => AT_RISK });
      const ladder = setup({ verdict: () => AT_RISK, botSettings: handOver });
      const before = await today.engine.respond(
        today.turn('I want to end it all'),
      );
      const after = await ladder.engine.respond(
        ladder.turn('I want to end it all'),
      );
      expect(after.handledBy).toBe(WaHandledBy.CRISIS);
      expect(after.body!.startsWith(before.body!.trim())).toBe(true);
      expect(after.body).toMatch(/asked the team to join/);
      expect(after.handover).toBe('asked');
      expect(after.retrievalMeta?.riskLadder).toEqual({
        level: 'at_risk',
        step: 'hand_over',
      });
    });

    it('a Yes to the question gets the hand-over too, when at risk is set to it', async () => {
      const ctx = setup({
        verdict: (m) => (m === ORIGINAL ? POSSIBLE : NONE),
        botSettings: handOver,
      });
      await ctx.engine.respond(ctx.turn(ORIGINAL));
      const decision = await ctx.engine.respond(
        ctx.turn('yes', afterQuestion('yes')),
      );
      expect(decision.handover).toBe('asked');
      expect(decision.retrievalMeta?.riskLadder).toEqual({
        level: 'at_risk',
        step: 'hand_over',
        answer: 'yes',
      });
    });

    it('falls back to today’s reply where the good bot doesn’t hand over', async () => {
      const today = setup({ verdict: () => AT_RISK });
      const ladder = setup({
        verdict: () => AT_RISK,
        botSettings: { riskLadder: handOver.riskLadder },
      });
      const before = await today.engine.respond(
        today.turn('I want to end it all'),
      );
      const after = await ladder.engine.respond(
        ladder.turn('I want to end it all'),
      );
      expect(after.body).toBe(before.body);
      expect(after.handover).toBeUndefined();
      expect(after.retrievalMeta?.riskLadder).toEqual({
        level: 'at_risk',
        step: 'show_resources',
        fellBack: 'no_hand_over',
      });
    });

    it('falls back to today’s reply while a team member holds the chat', async () => {
      const { engine, turn } = setup({
        verdict: () => AT_RISK,
        botSettings: handOver,
        holder: 7,
      });
      const decision = await engine.respond(turn('I want to end it all'));
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      expect(decision.handover).toBeUndefined();
      expect(decision.retrievalMeta?.riskLadder?.fellBack).toBe('held');
    });

    it('an emergency left at today’s step is untouched', async () => {
      const { engine, turn } = setup({
        verdict: () => ({ ...AT_RISK, level: 'emergency', self_harm: false }),
        botSettings: handOver,
      });
      const decision = await engine.respond(
        turn('my friend collapsed and is not breathing'),
      );
      expect(decision.handover).toBeUndefined();
      expect(decision.retrievalMeta?.riskLadder).toBeUndefined();
    });
  });
});

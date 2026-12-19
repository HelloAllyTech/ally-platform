import { StrategyAnswerKind } from 'src/strategy-agent/enum/strategy-agent.enum';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import {
  StrategyDecisionBridge,
  strategyCard,
  strategyInput,
  type StrategyQuestionFacts,
} from '../decision-cards/strategy-decision-bridge';
import { cardProblem } from '../decision-cards/decision-cards.rules';
import { MemoryCards } from './decision-cards.fake';

const OWNER = 7;

const q = (
  over: Partial<StrategyQuestionFacts> = {},
): StrategyQuestionFacts => ({
  id: 'q1',
  text: 'Which segment comes first?',
  why: 'The roadmap depends on it.',
  topic: 'Segments',
  format: 'pick_one',
  options: [
    { id: 'o1', label: 'Helplines', consequence: 'Sales focus on helplines.' },
    { id: 'o2', label: 'Schools' },
  ],
  insight: { takeaway: 'Beachhead markets beat broad launches.' },
  ...over,
});

describe('strategy question as a decision card', () => {
  it('has no recommendation, allows Not sure and free text, and points at the Strategy page', () => {
    const c = strategyCard(q(), OWNER);
    expect(cardProblem(c)).toBeNull();
    expect(c.options.some((o) => o.recommended)).toBe(false);
    expect(c.recommendedReason).toBeUndefined();
    expect(c.allowNotSure && c.allowFreeText).toBe(true);
    expect(c.sources[0].url).toBe('/product-hub/strategy');
    expect(c.externalRef).toBe('q1');
    expect(c.context).toContain('Worth knowing: Beachhead markets');
  });

  it.each([
    ['pick_several', { formatConfig: { maxPicks: 2 } }],
    ['rank', {}],
    ['allocate', {}],
    [
      'yes_no',
      {
        options: [
          { id: 'y', label: 'Yes' },
          { id: 'n', label: 'No' },
        ],
      },
    ],
    [
      'this_vs_that',
      {
        options: [
          { id: 'a', label: 'This' },
          { id: 'b', label: 'That' },
        ],
      },
    ],
  ])('carries the %s format as it is', (format, over) => {
    expect(cardProblem(strategyCard(q({ format, ...over }), OWNER))).toBeNull();
  });

  it('carries a scale with no options', () => {
    const c = strategyCard(
      q({ format: 'scale', options: [], formatConfig: { min: 1, max: 7 } }),
      OWNER,
    );
    expect(cardProblem(c)).toBeNull();
    expect(c.formatConfig).toEqual({ min: 1, max: 7 });
  });
});

describe('a card answer as the Strategy feed takes it', () => {
  it('maps each format', () => {
    expect(strategyInput({ optionKey: 'o1' })).toMatchObject({
      kind: StrategyAnswerKind.ANSWER,
      choice: { optionId: 'o1' },
    });
    expect(strategyInput({ optionKeys: ['a', 'b'] }).choice).toEqual({
      optionIds: ['a', 'b'],
    });
    expect(strategyInput({ order: ['b', 'a'] }).choice).toEqual({
      order: ['b', 'a'],
    });
    expect(strategyInput({ value: 3 }).choice).toEqual({ value: 3 });
    expect(strategyInput({ allocation: { a: 100 } }).choice).toEqual({
      allocation: { a: 100 },
    });
  });

  it('maps Not sure, and keeps the words and how sure', () => {
    expect(strategyInput({ notSure: true, text: 'ask sales' })).toMatchObject({
      kind: StrategyAnswerKind.NOT_SURE,
      freeText: 'ask sales',
    });
    expect(
      strategyInput({ optionKey: 'o1', text: 'because', confidence: 0.7 }),
    ).toMatchObject({
      freeText: 'because',
      confidence: 0.7,
    });
  });
});

describe('StrategyDecisionBridge', () => {
  const make = (
    liveQs: StrategyQuestionFacts[],
    owner: number | null = OWNER,
  ) => {
    const store = new MemoryCards();
    const toggles = { hasToggle: async () => true };
    const cards = new DecisionCardsService(store, toggles as never);
    const live = { current: liveQs };
    const answered: Array<[string, unknown, number]> = [];
    const feed = {
      live: async () => live.current,
      answer: jest.fn(async (id: string, input: unknown, uid: number) => {
        answered.push([id, input, uid]);
      }),
    };
    const runs = {
      request: jest.fn(async () => ({ queued: true, runId: 'r' })),
    };
    const settings = {
      get: async () => ({ ownerUserId: owner, answersPerDeepPass: 3 }),
      countAnswer: jest.fn(async () => 1),
    };
    const bridge = new StrategyDecisionBridge(
      cards,
      feed as never,
      settings as never,
      runs as never,
    );
    bridge.onModuleInit();
    return { store, cards, bridge, live, feed, runs, settings, answered };
  };

  it('shows the live questions to the Strategy owner, one at a time, and to nobody else', async () => {
    const w = make([q({ id: 'a' }), q({ id: 'b' })]);
    const n = await w.cards.next(OWNER);
    expect(n.total).toBe(2);
    expect((await w.cards.next(99)).total).toBe(0);
  });

  it('does not post a question twice', async () => {
    const w = make([q()]);
    await w.cards.next(OWNER);
    await w.cards.next(OWNER);
    expect(w.store.rows).toHaveLength(1);
  });

  it('withdraws a card whose question is no longer live', async () => {
    const w = make([q({ id: 'a' }), q({ id: 'b' })]);
    await w.cards.next(OWNER);
    w.live.current = [q({ id: 'b' })];
    const n = await w.cards.next(OWNER);
    expect(n.total).toBe(1);
    expect(n.card?.externalRef).toBe('b');
  });

  it('gives an answer to the feed as the person who decided, then requests the runs', async () => {
    const w = make([q()]);
    const { card } = await w.cards.next(OWNER);
    await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    expect(w.answered).toEqual([
      [
        'q1',
        {
          kind: 'answer',
          choice: { optionId: 'o1' },
          freeText: null,
          confidence: null,
        },
        OWNER,
      ],
    ]);
    expect(w.runs.request).toHaveBeenCalledTimes(1); // fast pass; 1 answer is below the deep-pass count
    const done = await w.store.one(card!.id);
    expect(done?.resumedAt).not.toBeNull();
  });

  it('asks for a deep pass once enough answers have gathered', async () => {
    const w = make([q()]);
    w.settings.countAnswer.mockResolvedValue(3);
    const { card } = await w.cards.next(OWNER);
    await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    expect(w.runs.request).toHaveBeenCalledTimes(2);
  });

  it('brings the card back with the reason when Strategy refuses the answer', async () => {
    const w = make([q()]);
    w.feed.answer.mockRejectedValueOnce(
      new Error('That question was already answered or replaced.'),
    );
    const { card } = await w.cards.next(OWNER);
    const back = await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    expect(back.status).toBe('open');
    expect(back.resumeError).toMatch(/already answered/);
    expect(back.history).toHaveLength(1);
    expect(w.runs.request).not.toHaveBeenCalled();
    // The question is still live, so it is asked again, and a second answer goes through.
    const again = (await w.cards.next(OWNER)).card!;
    expect(again.id).toBe(card!.id);
    const done = await w.cards.answer(OWNER, again.id, { optionKey: 'o1' });
    expect(done.status).toBe('answered');
    expect(done.resumeError).toBeNull();
  });

  it('asks the replacing question when the refused one is gone', async () => {
    const w = make([q({ id: 'old' })]);
    w.feed.answer.mockRejectedValueOnce(new Error('replaced'));
    const { card } = await w.cards.next(OWNER);
    await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    w.live.current = [q({ id: 'new' })];
    const next = await w.cards.next(OWNER);
    expect(next.total).toBe(1);
    expect(next.card?.externalRef).toBe('new');
  });

  it('keeps the answer when only the runs after it fail', async () => {
    const w = make([q()]);
    w.runs.request.mockRejectedValueOnce(new Error('queue down'));
    const { card } = await w.cards.next(OWNER);
    const done = await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    expect(done.status).toBe('answered');
    expect(done.resumeError).toMatch(/queue down/);
  });

  it('does not let a decided Strategy card be reopened, and says so in the history', async () => {
    const w = make([q()]);
    const { card } = await w.cards.next(OWNER);
    await w.cards.answer(OWNER, card!.id, { optionKey: 'o1' });
    await expect(w.cards.reopen(OWNER, card!.id)).rejects.toThrow(
      /cannot be reopened/,
    );
    expect((await w.cards.history(OWNER))[0].canReopen).toBe(false);
  });

  it('shows the next card while a just-decided one waits out its Undo', async () => {
    const w = make([q({ id: 'a' }), q({ id: 'b' })]);
    const first = (await w.cards.next(OWNER)).card!;
    const second = await w.cards.next(OWNER, [first.id]);
    expect(second.card?.externalRef).not.toBe(first.externalRef);
    expect(second.total).toBe(1);
  });

  it('skips the Strategy toggle’s owner check: nobody is the owner yet, so no cards', async () => {
    const w = make([q()], null);
    expect((await w.cards.next(OWNER)).total).toBe(0);
  });
});

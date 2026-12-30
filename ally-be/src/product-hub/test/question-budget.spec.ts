import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import {
  bestFirst,
  questionDay,
  QUESTION_RANK,
  questionKey,
  type OpenQuestion,
} from '../question-budget/question-budget.rules';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import type { QuestionBudgetStorePort } from '../question-budget/question-budget.store';
import { MemoryCards } from './decision-cards.fake';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: () => ({
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    }),
  },
}));

const DECIDER = 1;
const STAFF = 2;

class MemoryBudget implements QuestionBudgetStorePort {
  days = new Map<string, Set<string>>();
  hubAgent: unknown = {};
  broken = false;
  async settings() {
    if (this.broken) throw new Error('no database');
    return { ownerIds: [DECIDER], hubAgent: this.hubAgent };
  }
  private day(userId: number, day: string) {
    const k = `${userId}:${day}`;
    if (!this.days.has(k)) this.days.set(k, new Set());
    return this.days.get(k)!;
  }
  async fill(u: number, d: string, best: readonly OpenQuestion[], n: number) {
    const day = this.day(u, d);
    for (const q of best) if (day.size < n) day.add(questionKey(q));
    return new Set(day);
  }
  async keep(u: number, d: string, q: OpenQuestion) {
    this.day(u, d).add(questionKey(q));
  }
}

const q = (
  id: string,
  rank: number = QUESTION_RANK.normal,
  day = 1,
): OpenQuestion => ({
  kind: 'passed',
  id,
  rank,
  since: new Date(Date.UTC(2026, 11, day)),
});

describe('the day’s questions (12-29)', () => {
  afterEach(() => jest.useRealTimers());

  it('puts what others wait on first, then the oldest', () => {
    const order = bestFirst([
      q('tuning', QUESTION_RANK.low, 1),
      q('newer', QUESTION_RANK.normal, 9),
      q('older', QUESTION_RANK.normal, 2),
      q('colleague', QUESTION_RANK.person, 9),
      q('stopped', QUESTION_RANK.blocking, 9),
    ]).map((x) => x.id);
    expect(order).toEqual(['stopped', 'colleague', 'older', 'newer', 'tuning']);
  });

  it('says what was asked, what shows and what waits', () => {
    const day = questionDay(
      [q('a'), q('b')],
      new Set(['passed:a', 'passed:answered']),
      10,
    );
    expect([day.asked, day.waiting, [...day.shown]]).toEqual([
      2,
      1,
      ['passed:a'],
    ]);
  });

  const setup = (open: () => OpenQuestion[]) => {
    const store = new MemoryBudget();
    const budget = new QuestionBudgetService(store);
    budget.registerSource('test', async () => open());
    const shown = async (userId = DECIDER) =>
      (await budget.only(userId, 'passed', open(), (x) => x.id)).map(
        (x) => x.id,
      );
    return { store, budget, shown };
  };

  it('asks ten a day by default; answering one does not bring an eleventh; the rest come next day', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-29T06:00:00Z') });
    let open = Array.from({ length: 14 }, (_, i) => q(`q${i}`, 2, i + 1));
    const { budget, shown } = setup(() => open);
    expect(await shown()).toHaveLength(10);

    open = open.slice(3);
    expect(await shown()).toEqual(open.slice(0, 7).map((x) => x.id));
    expect(await budget.today(DECIDER)).toMatchObject({
      limit: 10,
      asked: 10,
      waiting: 4,
    });

    // 18:29 UTC is still the same day in India; 18:30 is the next.
    jest.setSystemTime(new Date('2026-12-29T18:29:00Z'));
    expect(await shown()).toHaveLength(7);
    jest.setSystemTime(new Date('2026-12-29T18:30:00Z'));
    expect(await shown()).toHaveLength(10);
  });

  it('keeps Settings’ number, and leaves someone who does not decide alone', async () => {
    const open = Array.from({ length: 6 }, (_, i) => q(`q${i}`));
    const { store, budget, shown } = setup(() => open);
    store.hubAgent = { questionsPerDay: 2 };
    expect(await shown()).toHaveLength(2);
    expect(await shown(STAFF)).toHaveLength(6);
    expect(await budget.today(STAFF)).toBeNull();
  });

  it('hides nothing when the limit cannot be read', async () => {
    const { store, shown } = setup(() => [q('a')]);
    store.broken = true;
    expect(await shown()).toEqual(['a']);
  });

  it('counts every card one agent left waiting, and a higher limit shows more than ten of them', async () => {
    const store = new MemoryBudget();
    const budget = new QuestionBudgetService(store);
    const rows = new MemoryCards();
    const cards = new DecisionCardsService(
      rows,
      { hasToggle: async () => true } as never,
      budget,
    );
    cards.onModuleInit();
    for (const recipientUserId of [DECIDER, STAFF])
      for (let n = 0; n < 13; n++)
        await cards.post({
          source: 'other',
          externalRef: `${recipientUserId}-${n}`,
          recipientUserId,
          title: `Which of these should come first, ${n}?`,
          context: '',
          options: [
            {
              key: 'a',
              label: 'The first',
              consequence: 'It is built next.',
              recommended: true,
            },
            { key: 'b', label: 'The second', consequence: 'It waits.' },
          ],
          recommendedReason: 'More people asked for the first one this month.',
          sources: [{ label: 'Notes', url: '/product-hub/ideas' }],
        });
    expect((await cards.next(DECIDER)).total).toBe(10);
    expect(await budget.today(DECIDER)).toMatchObject({
      asked: 10,
      waiting: 3,
    });
    // Without a limit, one agent still shows at most ten at once.
    expect((await cards.next(STAFF)).total).toBe(10);
    store.hubAgent = { questionsPerDay: 12 };
    expect((await cards.next(DECIDER)).total).toBe(12);
  });

  it('counts agents’ cards with everything else, and shows a card taken back', async () => {
    const store = new MemoryBudget();
    store.hubAgent = { questionsPerDay: 2 };
    const budget = new QuestionBudgetService(store);
    const cards = new DecisionCardsService(
      new MemoryCards(),
      { hasToggle: async () => true } as never,
      budget,
    );
    cards.onModuleInit();
    budget.registerSource('people', async () => [
      q('from-a-colleague', QUESTION_RANK.person),
    ]);
    const post = (n: number) =>
      cards.post({
        source: 'other',
        externalRef: `r${n}`,
        recipientUserId: DECIDER,
        title: `Which of these should come first, ${n}?`,
        context: '',
        options: [
          {
            key: 'a',
            label: 'The first',
            consequence: 'It is built next.',
            recommended: true,
          },
          { key: 'b', label: 'The second', consequence: 'It waits.' },
        ],
        recommendedReason: 'More people asked for the first one this month.',
        sources: [{ label: 'Notes', url: '/product-hub/ideas' }],
      });
    await post(1);
    await post(2);
    // One place went to the colleague's question.
    const first = await cards.next(DECIDER);
    expect(first.total).toBe(1);
    await cards.answer(DECIDER, first.card!.id, { optionKey: 'a' });
    expect((await cards.next(DECIDER)).card).toBeNull();
    expect(await cards.count(DECIDER)).toEqual({ count: 0 });
    expect(await cards.waiting(DECIDER)).toEqual([]);

    await cards.reopen(DECIDER, first.card!.id);
    expect((await cards.next(DECIDER)).card?.id).toBe(first.card!.id);
  });
});

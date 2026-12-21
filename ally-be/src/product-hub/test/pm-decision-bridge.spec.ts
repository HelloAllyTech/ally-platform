import { PmCardKind } from 'src/pm-agent/enum/pm-agent.enum';
import { MemoryCards } from './decision-cards.fake';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import { cardProblem } from '../decision-cards/decision-cards.rules';
import {
  PM_CARD_SOURCE,
  PmDecisionBridge,
  pmCard,
} from '../decision-cards/pm-decision-bridge';

const OWNER = 7;

const question = (over: Record<string, unknown> = {}) =>
  ({
    id: 'q1',
    kind: PmCardKind.QUESTION,
    title: 'Who is the report for?',
    payload: {
      askedBecause: 'Usage splits between two groups.',
      usedFor: 'Choosing what to build first.',
      options: [
        {
          label: 'Trainers',
          consequence: 'Build for trainers.',
          suggested: true,
        },
        { label: 'Learners', consequence: 'Build for learners.' },
      ],
    },
    ...over,
  }) as never;

const idea = (over: Record<string, unknown> = {}) =>
  ({
    id: 'r1',
    kind: PmCardKind.RECOMMENDATION,
    title: 'Shorter first-run setup',
    payload: {
      whyHeadline: 'Setup loses people.',
      problem: '40% leave at step 3.',
      change: ['Drop step 3'],
      risk: 'low',
      riskWhy: 'Easy to undo.',
      opportunity: { description: 'x'.repeat(100) },
    },
    ...over,
  }) as never;

describe('pmCard', () => {
  it('turns a question into a valid card, the suggested option being the recommendation', () => {
    const c = pmCard(question(), OWNER)!;
    expect(cardProblem(c)).toBeNull();
    expect(c.options.map((o) => o.key)).toEqual(['0', '1']);
    expect(c.options[0].recommended).toBe(true);
    expect(c.recommendedReason).toMatch(/Usage splits/);
    expect(c.allowFreeText).toBe(true);
  });

  it('turns a recommendation into File it or Reject, and leaves out one with nothing to file', () => {
    const c = pmCard(idea(), OWNER)!;
    expect(cardProblem(c)).toBeNull();
    expect(c.options.map((o) => o.key)).toEqual(['file', 'reject', 'feedback']);
    expect(pmCard(idea({ payload: { whyHeadline: 'old' } }), OWNER)).toBeNull();
  });
});

describe('PmDecisionBridge', () => {
  const make = (
    open: unknown[],
    owners: number[] = [OWNER],
    canReview = true,
  ) => {
    const cards = new DecisionCardsService(new MemoryCards(), {
      hasToggle: async () => true,
    } as never);
    const live = { current: open };
    const pm = {
      list: async () => ({ cards: live.current }),
      answer: jest.fn(async () => ({})),
      accept: jest.fn(async () => ({})),
      reject: jest.fn(async () => ({})),
      feedback: jest.fn(async () => ({})),
    };
    const access = {
      assertReview: async () => {
        if (!canReview) throw new Error('no');
      },
    };
    const bridge = new PmDecisionBridge(
      cards,
      pm as never,
      access as never,
      { owners: async () => owners } as never,
    );
    bridge.onModuleInit();
    return { cards, pm, live };
  };

  it('shows open PM Agent cards to the first product owner only', async () => {
    const w = make([question(), idea()]);
    expect((await w.cards.next(OWNER)).total).toBe(2);
    expect((await w.cards.next(8)).total).toBe(0);
  });

  it('shows nothing to someone who may not review PM Agent cards', async () => {
    const w = make([question()], [OWNER], false);
    expect((await w.cards.next(OWNER)).total).toBe(0);
  });

  it('answers a question by option or by own words through the PM Agent', async () => {
    const w = make([question()]);
    const { card } = await w.cards.next(OWNER);
    await w.cards.answer(OWNER, card!.id, { optionKey: '1' });
    expect(w.pm.answer).toHaveBeenCalledWith(OWNER, 'q1', { optionIndex: 1 });
    const w2 = make([question()]);
    const c2 = (await w2.cards.next(OWNER)).card!;
    await w2.cards.answer(OWNER, c2.id, { text: 'Both' });
    expect(w2.pm.answer).toHaveBeenCalledWith(OWNER, 'q1', {
      customText: 'Both',
    });
  });

  it('files a recommendation, or rejects it with the words as the reason', async () => {
    const w = make([idea()]);
    const c = (await w.cards.next(OWNER)).card!;
    await w.cards.answer(OWNER, c.id, { optionKey: 'file' });
    expect(w.pm.accept).toHaveBeenCalledWith(OWNER, 'r1', {});
    const w2 = make([idea()]);
    const c2 = (await w2.cards.next(OWNER)).card!;
    await w2.cards.answer(OWNER, c2.id, {
      optionKey: 'reject',
      text: 'Too big',
    });
    expect(w2.pm.reject).toHaveBeenCalledWith(OWNER, 'r1', {
      reason: 'Too big',
    });
  });

  it('sends "Ask for changes" as the PM Agent feedback, and brings the card back when no words were given', async () => {
    const w = make([idea()]);
    const c = (await w.cards.next(OWNER)).card!;
    await w.cards.answer(OWNER, c.id, {
      optionKey: 'feedback',
      text: ' Smaller scope ',
    });
    expect(w.pm.feedback).toHaveBeenCalledWith(OWNER, 'r1', {
      text: 'Smaller scope',
    });
    const w2 = make([idea()]);
    const c2 = (await w2.cards.next(OWNER)).card!;
    await w2.cards.answer(OWNER, c2.id, { optionKey: 'feedback' });
    expect(w2.pm.feedback).not.toHaveBeenCalled();
    expect((await w2.cards.next(OWNER)).card?.id).toBe(c2.id);
  });

  it('withdraws a card whose PM Agent card is no longer open, and keeps a refused answer on the card', async () => {
    const w = make([question()]);
    await w.cards.next(OWNER);
    w.live.current = [];
    expect((await w.cards.next(OWNER)).total).toBe(0);
    const w2 = make([question()]);
    w2.pm.answer.mockRejectedValueOnce(new Error('already decided'));
    const c = (await w2.cards.next(OWNER)).card!;
    const done = await w2.cards.answer(OWNER, c.id, { optionKey: '0' });
    expect(done.resumeError).toMatch(/already decided/);
    expect(PM_CARD_SOURCE).toBe('pm_agent');
  });
});

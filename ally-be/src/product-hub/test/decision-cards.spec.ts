import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MemoryCards } from './decision-cards.fake';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import {
  answerProblem,
  cardProblem,
  visibleQueue,
  type NewDecisionCard,
} from '../decision-cards/decision-cards.rules';

const ME = 7;

const card = (over: Partial<NewDecisionCard> = {}): NewDecisionCard => ({
  source: 'strategy',
  externalRef: 'q-1',
  recipientUserId: ME,
  title: 'Keep the weekly cadence?',
  options: [
    {
      key: 'keep',
      label: 'Keep it',
      consequence: 'Runs stay weekly.',
      recommended: true,
    },
    { key: 'drop', label: 'Drop it', consequence: 'Runs become monthly.' },
  ],
  recommendedReason: 'Weekly keeps the evidence fresh.',
  sources: [{ label: 'Strategy statement', url: '/product-hub/strategy' }],
  ...over,
});

const make = (hub: number[] = [ME]) => {
  const store = new MemoryCards();
  const toggles = { hasToggle: async (id: number) => hub.includes(id) };
  const svc = new DecisionCardsService(store, toggles as never);
  return { store, svc };
};

describe('decision card rules', () => {
  it('accepts a complete card', () => expect(cardProblem(card())).toBeNull());

  it('accepts a card with no recommendation (Strategy never argues for an option)', () => {
    const none = card({
      recommendedReason: undefined,
      options: [
        { key: 'a', label: 'A' },
        { key: 'b', label: 'B' },
      ],
    });
    expect(cardProblem(none)).toBeNull();
  });

  it.each([
    [
      'two recommended options',
      {
        options: [
          { key: 'a', label: 'A', recommended: true },
          { key: 'b', label: 'B', recommended: true },
        ],
      },
    ],
    ['a recommendation with no reason', { recommendedReason: ' ' }],
    [
      'a reason with no recommendation',
      {
        options: [
          { key: 'a', label: 'A' },
          { key: 'b', label: 'B' },
        ],
      },
    ],
    [
      'one option only',
      { options: [{ key: 'a', label: 'A', recommended: true }] },
    ],
    [
      'a repeated option key',
      {
        options: [
          { key: 'a', label: 'A', recommended: true },
          { key: 'a', label: 'B' },
        ],
      },
    ],
    ['no source link', { sources: [] }],
    [
      'an unsafe link',
      { sources: [{ label: 'x', url: 'javascript:alert(1)' }] },
    ],
    ['a short title', { title: 'ab' }],
    ['an unknown format', { format: 'poll' }],
    ['a scale with options', { format: 'scale' }],
    ['a recommendation on a rank card', { format: 'rank' }],
  ])('refuses %s', (_n, over) =>
    expect(
      cardProblem(card(over as unknown as Partial<NewDecisionCard>)),
    ).not.toBeNull(),
  );

  it('accepts a scale with no options, and refuses one with its ends the wrong way round', () => {
    const scale = {
      format: 'scale',
      options: [],
      recommendedReason: undefined,
    } satisfies Partial<NewDecisionCard>;
    expect(
      cardProblem(card({ ...scale, formatConfig: { min: 1, max: 5 } })),
    ).toBeNull();
    expect(
      cardProblem(card({ ...scale, formatConfig: { min: 5, max: 1 } })),
    ).not.toBeNull();
  });
});

describe('decision card answers', () => {
  const opts = [
    { key: 'a', label: 'A' },
    { key: 'b', label: 'B' },
    { key: 'c', label: 'C' },
  ];
  const base = {
    options: opts,
    allowFreeText: false,
    allowNotSure: false,
    formatConfig: null,
  };

  it('checks a single choice against the options', () => {
    expect(
      answerProblem({ ...base, format: 'pick_one' }, { optionKey: 'a' }),
    ).toBeNull();
    expect(
      answerProblem({ ...base, format: 'pick_one' }, { optionKey: 'z' }),
    ).not.toBeNull();
    expect(answerProblem({ ...base, format: 'pick_one' }, {})).not.toBeNull();
  });

  it('checks pick several, with its cap', () => {
    const c = {
      ...base,
      format: 'pick_several',
      formatConfig: { maxPicks: 2 },
    };
    expect(answerProblem(c, { optionKeys: ['a', 'b'] })).toBeNull();
    expect(answerProblem(c, { optionKeys: ['a', 'b', 'c'] })).not.toBeNull();
    expect(answerProblem(c, { optionKeys: ['a', 'a'] })).not.toBeNull();
  });

  it('checks rank: every option once', () => {
    const c = { ...base, format: 'rank' };
    expect(answerProblem(c, { order: ['c', 'a', 'b'] })).toBeNull();
    expect(answerProblem(c, { order: ['c', 'a'] })).not.toBeNull();
  });

  it('checks a scale value inside its ends', () => {
    const c = {
      ...base,
      options: [],
      format: 'scale',
      formatConfig: { min: 1, max: 5 },
    };
    expect(answerProblem(c, { value: 5 })).toBeNull();
    expect(answerProblem(c, { value: 6 })).not.toBeNull();
    expect(answerProblem(c, { value: 2.5 })).not.toBeNull();
  });

  it('checks allocate: points on the options, adding up to 100', () => {
    const c = { ...base, format: 'allocate' };
    expect(answerProblem(c, { allocation: { a: 60, b: 40 } })).toBeNull();
    expect(answerProblem(c, { allocation: { a: 60, b: 30 } })).not.toBeNull();
    expect(answerProblem(c, { allocation: { z: 100 } })).not.toBeNull();
  });

  it('accepts Not sure only when the card allows it, and free text only when allowed', () => {
    const one = { ...base, format: 'pick_one' };
    expect(answerProblem(one, { notSure: true })).not.toBeNull();
    expect(
      answerProblem({ ...one, allowNotSure: true }, { notSure: true }),
    ).toBeNull();
    expect(answerProblem(one, { text: 'mine' })).not.toBeNull();
    expect(
      answerProblem({ ...one, allowFreeText: true }, { text: 'mine' }),
    ).toBeNull();
  });

  it('keeps how sure inside 0 to 1', () => {
    const one = { ...base, format: 'pick_one' };
    expect(answerProblem(one, { optionKey: 'a', confidence: 0.8 })).toBeNull();
    expect(
      answerProblem(one, { optionKey: 'a', confidence: 2 }),
    ).not.toBeNull();
  });
});

describe('decision card queue', () => {
  const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, n));
  const q = (
    id: string,
    priority: string,
    n: number,
    skipped?: number,
    source = 's',
  ) => ({
    id,
    source,
    priority,
    createdAt: at(n),
    skippedAt: skipped ? at(skipped) : null,
  });

  it('puts blocking first, then oldest first', () => {
    const order = visibleQueue([
      q('old-low', 'low', 1),
      q('new-block', 'blocking', 9),
      q('mid', 'normal', 5),
    ]);
    expect(order.map((c) => c.id)).toEqual(['new-block', 'mid', 'old-low']);
  });

  it('puts a skipped card behind every card not skipped, even a blocking one', () => {
    const order = visibleQueue([
      q('skipped-block', 'blocking', 1, 50),
      q('fresh-low', 'low', 9),
    ]);
    expect(order.map((c) => c.id)).toEqual(['fresh-low', 'skipped-block']);
  });

  it('shows each source at most `cap` cards; the rest wait', () => {
    const cards = [
      q('a1', 'normal', 1, undefined, 'a'),
      q('a2', 'normal', 2, undefined, 'a'),
      q('b1', 'normal', 3, undefined, 'b'),
    ];
    expect(visibleQueue(cards, 1).map((c) => c.id)).toEqual(['a1', 'b1']);
  });
});

describe('DecisionCardsService', () => {
  it('posts once per (source, externalRef)', async () => {
    const { svc, store } = make();
    const a = await svc.post(card());
    const b = await svc.post(card());
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(store.rows).toHaveLength(1);
  });

  it('refuses a vague card, and stores nothing for a user without the Hub', async () => {
    const { svc, store } = make();
    await expect(svc.post(card({ sources: [] }))).rejects.toThrow(
      BadRequestException,
    );
    expect(await svc.post(card({ recipientUserId: 99 }))).toEqual({
      posted: false,
    });
    expect(store.rows).toHaveLength(0);
  });

  it('refuses every route for a user without PRODUCT_HUB', async () => {
    const { svc } = make([]);
    await expect(svc.next(ME)).rejects.toThrow(ForbiddenException);
    await expect(svc.history(ME)).rejects.toThrow(ForbiddenException);
    expect(await svc.count(ME)).toEqual({ count: 0 });
  });

  it('shows one card with Card 1 of N', async () => {
    const { svc } = make();
    await svc.post(card({ externalRef: 'a' }));
    await svc.post(card({ externalRef: 'b', priority: 'blocking' }));
    const n = await svc.next(ME);
    expect(n.card?.externalRef).toBe('b');
    expect([n.position, n.total]).toEqual([1, 2]);
  });

  it('records the first answer, hands it to the source, and refuses a second', async () => {
    const { svc } = make();
    const seen: unknown[] = [];
    svc.registerResume('strategy', async (c) => void seen.push(c.answer));
    const { id } = await svc.post(card());
    const done = await svc.answer(ME, id!, { optionKey: 'keep' });
    expect(done.status).toBe('answered');
    expect(done.resumedAt).not.toBeNull();
    expect(seen).toEqual([{ optionKey: 'keep' }]);
    await expect(svc.answer(ME, id!, { optionKey: 'drop' })).rejects.toThrow(
      ConflictException,
    );
  });

  it('keeps the answer when the agent fails to carry on, and says so', async () => {
    const { svc } = make();
    svc.registerResume('strategy', async () => {
      throw new Error('queue down');
    });
    const { id } = await svc.post(card());
    const done = await svc.answer(ME, id!, { optionKey: 'keep' });
    expect(done.status).toBe('answered');
    expect(done.resumeError).toBe('queue down');
  });

  it('checks the answer: a real option, or free text when allowed', async () => {
    const { svc } = make();
    const { id } = await svc.post(card());
    await expect(svc.answer(ME, id!, { optionKey: 'nope' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(svc.answer(ME, id!, { text: 'my own' })).rejects.toThrow(
      BadRequestException,
    );
    const free = await svc.post(
      card({ externalRef: 'f', allowFreeText: true }),
    );
    expect((await svc.answer(ME, free.id!, { text: 'my own' })).status).toBe(
      'answered',
    );
  });

  it('is private: someone else’s card is not found', async () => {
    const { svc } = make([ME, 8]);
    const { id } = await svc.post(card());
    await expect(svc.answer(8, id!, { optionKey: 'keep' })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('skip sends a card to the back; reopen brings a decided card back and keeps the old answer', async () => {
    const { svc } = make();
    const a = await svc.post(card({ externalRef: 'a' }));
    await svc.post(card({ externalRef: 'b' }));
    await svc.skip(ME, a.id!);
    expect((await svc.next(ME)).card?.externalRef).toBe('b');
    await svc.answer(ME, a.id!, { optionKey: 'keep' });
    expect((await svc.history(ME)).map((c) => c.externalRef)).toEqual(['a']);
    const reopened = await svc.reopen(ME, a.id!);
    expect(reopened.status).toBe('open');
    expect(reopened.history).toHaveLength(1);
    await expect(svc.reopen(ME, a.id!)).rejects.toThrow(ConflictException);
  });

  it('runs the handler again when a reopened card is answered', async () => {
    const { svc } = make();
    const flags: boolean[] = [];
    svc.registerResume(
      'strategy',
      async (_c, ctx) => void flags.push(ctx.reopened),
    );
    const { id } = await svc.post(card());
    await svc.answer(ME, id!, { optionKey: 'keep' });
    await svc.reopen(ME, id!);
    await svc.answer(ME, id!, { optionKey: 'drop' });
    expect(flags).toEqual([false, true]);
  });

  it('lets an agent withdraw a card that no longer matters', async () => {
    const { svc } = make();
    await svc.post(card());
    expect(await svc.withdraw('strategy', 'q-1')).toBe(true);
    expect((await svc.next(ME)).card).toBeNull();
  });
});

describe('Decisions count', () => {
  it('counts the cards that wait on me', async () => {
    const { svc } = make();
    await svc.post(card({ externalRef: 'a' }));
    await svc.post(card({ externalRef: 'b' }));
    expect(await svc.count(ME)).toEqual({ count: 2 });
  });
});

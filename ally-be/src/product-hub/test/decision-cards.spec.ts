import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import type {
  DecisionCardRow,
  DecisionCardStorePort,
} from '../decision-cards/decision-cards.store';
import {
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

class MemoryCards implements DecisionCardStorePort {
  rows: DecisionCardRow[] = [];
  private clock = 0;
  private tick() {
    return new Date(Date.UTC(2026, 11, 1) + ++this.clock * 1000);
  }
  async insert(c: NewDecisionCard) {
    const hit = this.rows.find(
      (r) => r.source === c.source && r.externalRef === c.externalRef,
    );
    if (hit) return { row: hit, created: false };
    const row: DecisionCardRow = {
      id: `c${this.rows.length + 1}`,
      source: c.source,
      externalRef: c.externalRef,
      recipientUserId: c.recipientUserId,
      title: c.title,
      context: c.context ?? '',
      options: c.options,
      recommendedKey: c.options.find((o) => o.recommended)!.key,
      recommendedReason: c.recommendedReason,
      sources: c.sources,
      allowFreeText: c.allowFreeText ?? false,
      priority: c.priority ?? 'normal',
      status: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
      skippedAt: null,
      resumedAt: null,
      resumeError: null,
      history: [],
      createdAt: this.tick(),
    };
    this.rows.push(row);
    return { row, created: true };
  }
  async one(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async open(userId: number) {
    return this.rows.filter(
      (r) => r.recipientUserId === userId && r.status === 'open',
    );
  }
  async answered(userId: number, limit: number) {
    return this.rows
      .filter((r) => r.recipientUserId === userId && r.status === 'answered')
      .slice(0, limit);
  }
  async answer(id: string, userId: number, a: DecisionCardRow['answer']) {
    const r = this.rows.find(
      (x) => x.id === id && x.recipientUserId === userId && x.status === 'open',
    );
    if (!r) return false;
    Object.assign(r, {
      status: 'answered',
      answer: a,
      answeredBy: userId,
      answeredAt: this.tick(),
    });
    return true;
  }
  async skip(id: string, userId: number) {
    const r = this.rows.find(
      (x) => x.id === id && x.recipientUserId === userId && x.status === 'open',
    );
    if (!r) return false;
    r.skippedAt = this.tick();
    return true;
  }
  async reopen(id: string, userId: number) {
    const r = this.rows.find(
      (x) =>
        x.id === id && x.recipientUserId === userId && x.status === 'answered',
    );
    if (!r) return false;
    r.history.push({
      answer: r.answer!,
      answeredBy: r.answeredBy,
      at: String(r.answeredAt),
    });
    Object.assign(r, {
      status: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
      skippedAt: null,
    });
    return true;
  }
  async withdraw(source: string, externalRef: string) {
    const r = this.rows.find(
      (x) =>
        x.source === source &&
        x.externalRef === externalRef &&
        x.status === 'open',
    );
    if (!r) return false;
    r.status = 'withdrawn';
    return true;
  }
  async markResumed(id: string, error: string | null) {
    const r = this.rows.find((x) => x.id === id)!;
    r.resumedAt = error ? null : new Date();
    r.resumeError = error;
  }
}

const make = (hub: number[] = [ME]) => {
  const store = new MemoryCards();
  const toggles = { hasToggle: async (id: number) => hub.includes(id) };
  const svc = new DecisionCardsService(store, toggles as never);
  return { store, svc };
};

describe('decision card rules', () => {
  it('accepts a complete card', () => expect(cardProblem(card())).toBeNull());

  it.each([
    [
      'no recommended option',
      {
        options: [
          { key: 'a', label: 'A', consequence: 'Does a.' },
          { key: 'b', label: 'B', consequence: 'Does b.' },
        ],
      },
    ],
    [
      'two recommended options',
      {
        options: [
          { key: 'a', label: 'A', consequence: 'Does a.', recommended: true },
          { key: 'b', label: 'B', consequence: 'Does b.', recommended: true },
        ],
      },
    ],
    [
      'a missing consequence',
      {
        options: [
          { key: 'a', label: 'A', consequence: '', recommended: true },
          { key: 'b', label: 'B', consequence: 'Does b.' },
        ],
      },
    ],
    [
      'one option only',
      {
        options: [
          { key: 'a', label: 'A', consequence: 'Does a.', recommended: true },
        ],
      },
    ],
    ['no source link', { sources: [] }],
    [
      'an unsafe link',
      { sources: [{ label: 'x', url: 'javascript:alert(1)' }] },
    ],
    ['no reason', { recommendedReason: ' ' }],
    ['a short title', { title: 'ab' }],
  ])('refuses %s', (_n, over) =>
    expect(cardProblem(card(over as Partial<NewDecisionCard>))).not.toBeNull(),
  );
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

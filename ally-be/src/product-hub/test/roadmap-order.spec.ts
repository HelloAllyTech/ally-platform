import { ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  currentOrder,
  moveTo,
  orderDue,
  orderFingerprint,
  placeOrder,
  readOrder,
  ROADMAP_ORDER,
  type OrderItem,
  type OrderRow,
} from '../roadmap-order/roadmap-order.rules';
import { RoadmapOrderService } from '../roadmap-order/roadmap-order.service';

const item = (n: number, over: Partial<OrderItem> = {}): OrderItem => ({
  code: `OPP-${n}`,
  title: `Item ${n}`,
  type: 'Feature',
  stage: 'to_build',
  leaderUserId: null,
  goalId: null,
  plannedMonth: null,
  size: null,
  becameAt: new Date(`2026-12-0${n}T00:00:00Z`),
  ...over,
});
const row = (
  n: number,
  position: number,
  over: Partial<OrderRow> = {},
): OrderRow => ({
  code: `OPP-${n}`,
  position,
  reason: 'r',
  pinnedBy: null,
  pinnedAt: null,
  updatedAt: new Date('2026-12-20T00:00:00Z'),
  ...over,
});
const answer = (...ns: number[]) =>
  JSON.stringify({
    order: ns.map((n) => ({ code: `OPP-${n}`, reason: `Because ${n}.` })),
  });

describe('Roadmap order rules (12-23)', () => {
  it('puts placed ones first and new ones after, oldest first', () => {
    expect(
      currentOrder(
        [item(1), item(2), item(3), item(4)],
        [row(3, 1), row(1, 2)],
      ),
    ).toEqual(['OPP-3', 'OPP-1', 'OPP-2', 'OPP-4']);
  });

  it("orders around a person's placement, and keeps one the agent left out", () => {
    expect(
      placeOrder(['A', 'B', 'C', 'D'], new Set(['B']), ['D', 'B', 'C']),
    ).toEqual(['D', 'B', 'C', 'A']);
    expect(moveTo(['A', 'B', 'C'], 'C', 1)).toEqual(['C', 'A', 'B']);
    expect(moveTo(['A', 'B', 'C'], 'A', 99)).toEqual(['B', 'C', 'A']);
  });

  it('keeps an answer only when every one is there exactly once with a short reason', () => {
    const codes = ['OPP-1', 'OPP-2'];
    expect(readOrder(answer(2, 1), codes)).toMatchObject({
      ok: true,
      order: ['OPP-2', 'OPP-1'],
    });
    expect(readOrder('```json\n' + answer(2, 1) + '\n```', codes).ok).toBe(
      true,
    );
    expect(
      readOrder(JSON.stringify(JSON.parse(answer(2, 1)).order), codes).ok,
    ).toBe(true);
    for (const bad of [
      'nope',
      '{}',
      answer(1),
      answer(1, 1, 2),
      answer(1, 2, 3),
      JSON.stringify({
        order: [{ code: 'OPP-1' }, { code: 'OPP-2', reason: 'x' }],
      }),
      JSON.stringify({
        order: [
          { code: 'OPP-1', reason: 'After OPP-9.' },
          { code: 'OPP-2', reason: 'x' },
        ],
      }),
      JSON.stringify({
        order: [
          { code: 'OPP-1', reason: 'x'.repeat(ROADMAP_ORDER.REASON_MAX + 1) },
          { code: 'OPP-2', reason: 'x' },
        ],
      }),
    ])
      expect(readOrder(bad, codes).ok).toBe(false);
  });

  it('looks again on a change, once a day, after a failure an hour later, and within the cap', () => {
    const items = [item(1), item(2)];
    const now = new Date('2026-12-23T12:00:00Z');
    const last = (minutes: number, status = 'ordered') => ({
      status,
      fingerprint: orderFingerprint(items),
      createdAt: new Date(now.getTime() - minutes * 60_000),
    });
    const due = (over: object) =>
      orderDue({
        items,
        rows: [row(1, 1), row(2, 2)],
        last: last(10),
        passesToday: 1,
        now,
        ...over,
      });
    expect(due({})).toBe(false);
    expect(due({ last: null })).toBe(true);
    expect(due({ items: [item(1)], last: null })).toBe(false);
    expect(due({ items: [item(1, { stage: 'accepted' }), item(2)] })).toBe(
      true,
    );
    expect(due({ last: last(25 * 60) })).toBe(true);
    expect(due({ last: last(10, 'failed') })).toBe(false);
    expect(due({ last: last(61, 'failed') })).toBe(true);
    expect(due({ last: null, passesToday: ROADMAP_ORDER.PASSES_PER_DAY })).toBe(
      false,
    );
    // Handed back to the agent; one a person placed waits for nobody.
    expect(due({ rows: [row(1, 1, { reason: null }), row(2, 2)] })).toBe(true);
    expect(
      due({ rows: [row(1, 1, { reason: null, pinnedBy: 4 }), row(2, 2)] }),
    ).toBe(false);
  });
});

function world(
  opts: { answers?: string[]; enabled?: boolean; owner?: boolean } = {},
) {
  const items = [item(1), item(2), item(3)].map((x) => ({
    ...x,
    leader: x.code !== 'OPP-1' ? { userId: 77, name: 'Asha Rao' } : null,
  }));
  const feed = [...items, { ...items[0], code: 'OPP-9', stage: 'released' }];
  const state = {
    rows: [] as OrderRow[],
    passes: [] as Record<string, unknown>[],
  };
  const store = {
    rows: async () => state.rows,
    write: jest.fn(
      async (fn: (r: OrderRow[]) => Omit<OrderRow, 'updatedAt'>[]) => {
        const next = fn(state.rows);
        const by = new Map(state.rows.map((r) => [r.code, r]));
        for (const r of next) by.set(r.code, { ...r, updatedAt: new Date() });
        state.rows = [...by.values()].sort((a, b) => a.position - b.position);
      },
    ),
    lastPass: async () => null,
    passesSince: async () => state.passes.length,
    addPass: jest.fn(
      async (p: Record<string, unknown>) => void state.passes.push(p),
    ),
    prdFacts: async () =>
      new Map([['OPP-1', { summary: 'About one.', dependsOn: 'OPP-3.' }]]),
  };
  const answers = [...(opts.answers ?? [answer(3, 1, 2)])];
  const writer = {
    order: jest.fn<
      Promise<{ text: string; model: string; costUsd: number }>,
      [{ items: string; goals: string; feedback?: string }]
    >(async () => ({ text: answers.shift()!, model: 'm', costUsd: 0.01 })),
  };
  const opportunities = {
    feed: jest.fn(async () => ({ items: feed, counts: {} })),
    names: async () => new Map([[5, 'Owner']]),
  };
  const generator = {
    settings: async () => ({
      enabled: opts.enabled ?? true,
      laneHypotheses: true,
    }),
    ownersWithHub: async () => (opts.owner === false ? [] : [5]),
  };
  const access = { canEdit: async (id: number) => id === 6 };
  const service = new RoadmapOrderService(
    store as never,
    writer as never,
    opportunities as never,
    generator as never,
    access as never,
  );
  return { service, state, store, writer };
}
const codes = (rows: OrderRow[]) => rows.map((r) => r.code);

describe('Roadmap order service (12-23)', () => {
  it('orders the open ones only, with a reason each, and sends no leader by name', async () => {
    const w = world();
    await expect(w.service.pass()).resolves.toBe('ordered');
    expect(codes(w.state.rows)).toEqual(['OPP-3', 'OPP-1', 'OPP-2']);
    expect(w.state.rows[0].reason).toBe('Because 3.');
    const sent = w.writer.order.mock.calls[0][0].items;
    expect(sent).toContain('Depends on: OPP-3.');
    expect(sent).toContain('Has a leader, the same as OPP-3.');
    expect(sent).toContain('No leader yet.');
    expect(sent).not.toMatch(/Asha|OPP-9/);
    expect(w.state.passes).toEqual([
      expect.objectContaining({ status: 'ordered', items: 3 }),
    ]);
  });

  it('asks once more when an answer cannot be kept, then leaves the order as it was', async () => {
    const again = world({ answers: [answer(1), answer(2, 1, 3)] });
    await expect(again.service.pass()).resolves.toBe('ordered');
    expect(again.writer.order.mock.calls[1][0].feedback).toMatch(
      /Missing: OPP-2, OPP-3/,
    );
    const bad = world({ answers: [answer(1), answer(1)] });
    await expect(bad.service.pass()).resolves.toBe('failed');
    expect(bad.store.write).not.toHaveBeenCalled();
    expect(bad.state.passes[0]).toMatchObject({
      status: 'failed',
      costUsd: 0.02,
    });
  });

  it('does nothing with the Hub agent off or no product owner who holds the Hub', async () => {
    for (const o of [{ enabled: false }, { owner: false }]) {
      const w = world(o);
      await expect(w.service.pass()).resolves.toBe('idle');
      expect(w.writer.order).not.toHaveBeenCalled();
    }
  });

  it("keeps a product owner's placement until they hand it back", async () => {
    const w = world();
    await w.service.move(5, 'opp-2', 1);
    expect(codes(w.state.rows)).toEqual(['OPP-2', 'OPP-1', 'OPP-3']);
    await w.service.pass();
    expect(codes(w.state.rows)).toEqual(['OPP-2', 'OPP-3', 'OPP-1']);
    const feed = await w.service.feed(5);
    expect(feed.canOrder).toBe(true);
    expect(feed.items.find((x) => x.code === 'OPP-2')!.order).toMatchObject({
      position: 1,
      reason: null,
      setBy: { userId: 5, name: 'Owner' },
    });
    expect(feed.items.find((x) => x.code === 'OPP-9')!.order).toBeNull();
    await w.service.release(5, 'OPP-2');
    expect(w.state.rows[0]).toMatchObject({
      code: 'OPP-2',
      pinnedBy: null,
      reason: null,
    });
  });

  it('only product owners and Settings editors move one, and only an open one', async () => {
    const w = world();
    await expect(w.service.move(9, 'OPP-1', 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect((await w.service.feed(9)).canOrder).toBe(false);
    await expect(w.service.move(6, 'OPP-9', 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(w.service.move(6, 'OPP-3', 1)).resolves.toEqual({ ok: true });
  });
});

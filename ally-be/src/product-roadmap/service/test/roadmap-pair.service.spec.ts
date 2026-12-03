import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { RoadmapPairPick } from '../../entity/roadmap-pair-pick.entity';
import { RoadmapPairService } from '../roadmap-pair.service';

// Wednesday 30 Sep 2026, 18:30 IST.
const NOW = new Date('2026-09-30T13:00:00Z');

const opp = (id: string, n: string, title: string) => ({
  id,
  code: `OPP-${n}`,
  description: `${title}\n\nWhy it matters.`,
  effort: 'm',
  productGoal: 'Learning',
  stage: 'new',
});

const pickRow = (overrides: Partial<RoadmapPairPick> = {}): RoadmapPairPick =>
  ({
    id: 'pick-1',
    userId: 7,
    dayKey: '2026-09-30',
    slot: 1,
    opportunityAId: 'a',
    opportunityBId: 'b',
    chosenOpportunityId: null,
    pickedAt: null,
    skippedAt: null,
    origin: 'email',
    ...overrides,
  }) as RoadmapPairPick;

/** A row of the open-ideas query. */
const poolRow = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  stage: 'new',
  reviewState: null,
  leadUserId: null,
  closed: null,
  comparisons: null,
  score: null,
  ...overrides,
});

function build(
  options: {
    pool?: ReturnType<typeof poolRow>[];
    picks?: { chosen: string; a: string; b: string; pickedAt: Date }[];
    /** The person's highest slot today, for the next voting pair. */
    topSlot?: number;
    /** Pairs the person has picked or skipped today. */
    answered?: number;
    /** Every pair already made for the person, as the seen-pairs read returns them. */
    seen?: { a: string; b: string }[];
  } = {},
) {
  const pickRepo = {
    findOne: jest.fn(),
    find: jest.fn().mockResolvedValue([]),
    update: jest.fn().mockResolvedValue(undefined),
    count: jest.fn().mockResolvedValue(3),
  };
  const oppRepo = {
    find: jest
      .fn()
      .mockResolvedValue([
        opp('a', '0001', 'Phone sign-up'),
        opp('b', '0002', 'Spend cap'),
        opp('c', '0003', 'Dark mode'),
        opp('d', '0004', 'Export'),
        opp('e', '0005', 'Search'),
        opp('f', '0006', 'Reminders'),
      ]),
  };
  const inserted: Record<string, unknown>[][] = [];
  const qb = {
    insert: () => qb,
    into: () => qb,
    values: (rows: Record<string, unknown>[]) => {
      inserted.push(rows);
      return qb;
    },
    orIgnore: () => qb,
    execute: jest.fn().mockResolvedValue({}),
  };
  const statements: string[] = [];
  const query = jest.fn(async (sql: string) => {
    statements.push(sql);
    if (sql.includes('FROM roadmap_opportunities o')) return options.pool ?? [];
    if (sql.includes('MAX(slot)')) return [{ top: options.topSlot ?? 0 }];
    if (sql.includes('GROUP BY "userId"')) {
      return [{ userId: 2, sent: '6', picked: '4' }];
    }
    if (sql.includes('"skippedAt" IS NOT NULL')) {
      return [{ n: String(options.answered ?? 0) }];
    }
    if (sql.includes('"chosenOpportunityId" IS NOT NULL')) {
      return options.picks ?? [];
    }
    if (sql.includes('FROM roadmap_pair_picks WHERE "userId"')) {
      return options.seen ?? [];
    }
    if (sql.includes('user_groups')) {
      return [
        { userId: 2, email: 'Bea@Example.com ', name: ' Bea ' },
        { userId: 3, email: null, name: 'No email' },
      ];
    }
    return [];
  });
  const dataSource = {
    getRepository: (entity: unknown) =>
      entity === RoadmapPairPick ? pickRepo : oppRepo,
    query,
    createQueryBuilder: () => qb,
    transaction: async (fn: (manager: unknown) => Promise<unknown>) =>
      fn({ query, createQueryBuilder: () => qb }),
  } as unknown as DataSource;
  const service = new RoadmapPairService(dataSource);
  return { service, pickRepo, oppRepo, inserted, statements, query };
}

describe('RoadmapPairService.recordPick', () => {
  it('records a first pick for the person the pair was sent to, then refits the scores', async () => {
    const { service, pickRepo, statements } = build({
      picks: [{ chosen: 'a', a: 'a', b: 'b', pickedAt: NOW }],
    });
    pickRepo.findOne.mockResolvedValue(pickRow());

    const result = await service.recordPick(7, 'pick-1', 'a', NOW);

    expect(result).toMatchObject({
      pickId: 'pick-1',
      outcome: 'recorded',
      slot: 1,
      pairsThatDay: 3,
      sentOn: '2026-09-30',
      chosen: {
        id: 'a',
        code: 'OPP-0001',
        displayCode: 'IDEA-0001',
        title: 'Phone sign-up',
        body: 'Why it matters.',
        effort: 'm',
        productGoal: 'Learning',
      },
      other: { id: 'b', displayCode: 'IDEA-0002', title: 'Spend cap' },
    });
    expect(pickRepo.update).toHaveBeenCalledWith(
      { id: 'pick-1' },
      { chosenOpportunityId: 'a', pickedAt: NOW, skippedAt: null },
    );
    expect(
      statements.some((sql) =>
        sql.includes('DELETE FROM roadmap_preference_scores'),
      ),
    ).toBe(true);
  });

  it('changes the pick when the other card is tapped', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(
      pickRow({ chosenOpportunityId: 'a', pickedAt: NOW }),
    );

    const result = await service.recordPick(7, 'pick-1', 'b', NOW);

    expect(result.outcome).toBe('changed');
    expect(result.chosen.id).toBe('b');
    expect(pickRepo.update).toHaveBeenCalledWith(
      { id: 'pick-1' },
      { chosenOpportunityId: 'b', pickedAt: NOW, skippedAt: null },
    );
  });

  it('writes nothing when the same card is tapped again', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(
      pickRow({ chosenOpportunityId: 'a', pickedAt: NOW }),
    );

    expect((await service.recordPick(7, 'pick-1', 'a', NOW)).outcome).toBe(
      'unchanged',
    );
    expect(pickRepo.update).not.toHaveBeenCalled();
  });

  it('counts nothing once the pick window has closed, but still answers with the idea', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(pickRow({ dayKey: '2026-09-15' }));

    const result = await service.recordPick(7, 'pick-1', 'a', NOW);

    expect(result.outcome).toBe('expired');
    expect(result.chosen.title).toBe('Phone sign-up');
    expect(pickRepo.update).not.toHaveBeenCalled();
  });

  it('still counts a pair from 14 days ago', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(pickRow({ dayKey: '2026-09-17' }));

    expect((await service.recordPick(7, 'pick-1', 'a', NOW)).outcome).toBe(
      'recorded',
    );
  });

  it('refuses a pair that was sent to someone else', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(pickRow({ userId: 8 }));

    await expect(
      service.recordPick(7, 'pick-1', 'a', NOW),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(pickRepo.update).not.toHaveBeenCalled();
  });

  it('refuses an idea that is not in the pair, and a pair that does not exist', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(pickRow());
    await expect(
      service.recordPick(7, 'pick-1', 'zzz', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);

    pickRepo.findOne.mockResolvedValue(null);
    await expect(
      service.recordPick(7, 'nope', 'a', NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps the pick when the refit fails', async () => {
    const { service, pickRepo, query } = build();
    pickRepo.findOne.mockResolvedValue(pickRow());
    query.mockRejectedValueOnce(new Error('db hiccup'));

    expect((await service.recordPick(7, 'pick-1', 'a', NOW)).outcome).toBe(
      'recorded',
    );
    expect(pickRepo.update).toHaveBeenCalled();
  });
});

describe('RoadmapPairService.pairsFor', () => {
  it("reuses the day's pairs instead of making new ones", async () => {
    const { service, pickRepo, inserted } = build();
    pickRepo.find.mockResolvedValue([pickRow()]);

    const pairs = await service.pairsFor(7, NOW);

    expect(inserted).toHaveLength(0);
    expect(pairs).toEqual([
      expect.objectContaining({
        pickId: 'pick-1',
        slot: 1,
        a: expect.objectContaining({ id: 'a' }),
        b: expect.objectContaining({ id: 'b' }),
      }),
    ]);
    expect(pickRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 7, dayKey: '2026-09-30', origin: 'email' },
      }),
    );
  });

  it('makes three pairs from open ideas only, keyed to the IST business day', async () => {
    const pool = [
      poolRow('o1'),
      poolRow('o2'),
      poolRow('o3'),
      poolRow('o4'),
      poolRow('o5'),
      poolRow('o6'),
      poolRow('o7'),
      // Not open: someone is building it, it was declined, its plan closed as not pursuing.
      poolRow('built', { leadUserId: 4 }),
      poolRow('declined', { reviewState: 'declined' }),
      poolRow('closed', { closed: { pendingConfirmation: false } }),
    ];
    const { service, pickRepo, inserted } = build({ pool });
    pickRepo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await service.pairsFor(7, NOW);

    expect(inserted).toHaveLength(1);
    const rows = inserted[0];
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.slot)).toEqual([1, 2, 3]);
    for (const row of rows) {
      expect(row).toMatchObject({ userId: 7, dayKey: '2026-09-30' });
      for (const id of [row.opportunityAId, row.opportunityBId]) {
        expect(['built', 'declined', 'closed']).not.toContain(id);
      }
    }
  });

  it('still pairs an idea whose not-pursuing close is waiting for confirmation', async () => {
    const pool = [
      poolRow('o1', { closed: { pendingConfirmation: true } }),
      poolRow('o2'),
    ];
    const { service, pickRepo, inserted } = build({ pool });
    pickRepo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await service.pairsFor(7, NOW);

    expect(inserted[0]).toHaveLength(1);
  });

  it('leaves out ideas someone archived, released or marked not pursuing by hand', async () => {
    const { service, pickRepo, query } = build({
      pool: [poolRow('o1'), poolRow('o2')],
    });
    pickRepo.find.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await service.pairsFor(7, NOW);

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('o."stageOverride" <> ALL($1::text[])'),
      [['archived', 'released', 'not_pursuing']],
    );
  });

  it('sends no pairs while fewer than two ideas are open', async () => {
    const { service, inserted } = build({ pool: [poolRow('only')] });

    expect(await service.pairsFor(7, NOW)).toEqual([]);
    expect(inserted).toHaveLength(0);
  });
});

describe('RoadmapPairService scores and stats', () => {
  it('refits every idea from all picks and replaces the table whole', async () => {
    const day = 24 * 60 * 60 * 1000;
    const { service, inserted, statements } = build({
      picks: [
        {
          chosen: 'a',
          a: 'a',
          b: 'b',
          pickedAt: new Date(NOW.getTime() - day),
        },
        { chosen: 'a', a: 'b', b: 'a', pickedAt: NOW },
        { chosen: 'c', a: 'c', b: 'b', pickedAt: NOW },
      ],
    });

    expect(await service.recompute(NOW)).toBe(3);

    const lock = statements.findIndex((sql) =>
      sql.includes('pg_advisory_xact_lock'),
    );
    const wipe = statements.findIndex((sql) =>
      sql.includes('DELETE FROM roadmap_preference_scores'),
    );
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(wipe).toBeGreaterThan(lock);
    const rows = inserted.flat();
    const byId = new Map(rows.map((r) => [r.opportunityId, r]));
    expect(byId.get('a')).toMatchObject({
      comparisons: 2,
      wins: 2,
      computedAt: NOW,
    });
    expect(byId.get('b')).toMatchObject({ comparisons: 3, wins: 0 });
    expect(Number(byId.get('a')!.score)).toBeGreaterThan(50);
    expect(Number(byId.get('b')!.score)).toBeLessThan(50);
  });

  it("counts each person's pairs this IST month, sent and answered", async () => {
    const { service, query } = build();

    const picks = await service.picksThisMonth(NOW);

    expect(picks.get(2)).toEqual({ sent: 6, picked: 4 });
    // "Sent" counts the email's pairs and the ones answered or skipped, not the board's unanswered
    // pairs made ahead of time.
    const sql = query.mock.calls
      .map(([statement]) => String(statement))
      .join('\n');
    expect(sql).toMatch(/FILTER[\s\S]*origin = 'email'/);
    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('"dayKey" LIKE $1'),
      ['2026-09-%'],
    );
  });

  it('lists staff with an email, lower-cased and trimmed', async () => {
    const { service } = build();

    expect(await service.eligibleStaff()).toEqual([
      { userId: 2, email: 'bea@example.com', name: 'Bea' },
    ]);
  });

  it('lists only active staff who can vote AND have Roadmap access, so every pick can land', async () => {
    const { service, query } = build();

    await service.eligibleStaff();

    const [sql, params] = query.mock.calls.find(([text]) =>
      String(text).includes('user_groups'),
    ) as unknown as [string, unknown[]];
    expect(sql).toContain('admin_feature_toggles');
    expect(sql).toContain('t.enabled = true');
    expect(params).toEqual([
      'vote:admin:product-roadmap',
      'ACTIVE',
      'product_roadmap',
    ]);
  });
});

describe('RoadmapPairService.nextPair (the Voting tab)', () => {
  const open = [poolRow('a'), poolRow('b'), poolRow('o3'), poolRow('o4')];

  it("opens on today's first pair the person has not answered, from the email's own pairs", async () => {
    const { service, pickRepo, inserted } = build({ pool: open, answered: 1 });
    pickRepo.find.mockResolvedValue([
      pickRow({
        id: 'pick-1',
        slot: 1,
        chosenOpportunityId: 'a',
        pickedAt: NOW,
      }),
      pickRow({ id: 'pick-2', slot: 2 }),
      pickRow({ id: 'pick-3', slot: 3 }),
    ]);

    const result = await service.nextPair(7, NOW);

    expect(result.answeredToday).toBe(1);
    expect(result.pair).toMatchObject({
      pickId: 'pick-2',
      a: { id: 'a', displayCode: 'IDEA-0001' },
      b: { id: 'b', displayCode: 'IDEA-0002' },
    });
    expect(inserted).toHaveLength(0);
  });

  it('skips a pair the person already passed on', async () => {
    const { service, pickRepo } = build({ pool: open, answered: 1 });
    pickRepo.find.mockResolvedValue([
      pickRow({ id: 'pick-1', slot: 1, skippedAt: NOW }),
      pickRow({ id: 'pick-2', slot: 2 }),
    ]);

    expect((await service.nextPair(7, NOW)).pair?.pickId).toBe('pick-2');
  });

  it("makes today's email pairs first, so the tab opens on the pair the email carries", async () => {
    const { service, pickRepo, inserted } = build({ pool: open });
    pickRepo.find
      .mockResolvedValueOnce([]) // pairsFor: none yet
      .mockResolvedValueOnce([pickRow({ id: 'pick-1' })]) // pairsFor: after making them
      .mockResolvedValueOnce([pickRow({ id: 'pick-1' })]); // the tab's read

    const result = await service.nextPair(7, NOW);

    // The email's three (slots 1–3); none of them a `voting` pair.
    expect(inserted[0].map((row) => row.slot)).toEqual([1, 2, 3]);
    expect(inserted[0].every((row) => row.origin === undefined)).toBe(true);
    expect(result.pair?.pickId).toBe('pick-1');
  });

  it('makes one more pair, after the ones it has, once every pair of today is answered', async () => {
    const { service, pickRepo, inserted } = build({
      pool: open,
      topSlot: 3,
      answered: 3,
      seen: [{ a: 'a', b: 'b' }],
    });
    const answered = (slot: number) =>
      pickRow({
        id: `pick-${slot}`,
        slot,
        chosenOpportunityId: 'a',
        pickedAt: NOW,
      });
    const rows = [answered(1), answered(2), answered(3)];
    pickRepo.find
      .mockResolvedValueOnce(rows) // pairsFor's email read
      .mockResolvedValueOnce(rows) // the tab's first read: nothing waiting
      .mockResolvedValueOnce([
        ...rows,
        pickRow({ id: 'pick-9', slot: 4, origin: 'voting' }),
      ]);

    const result = await service.nextPair(7, NOW);

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({
      userId: 7,
      dayKey: '2026-09-30',
      slot: 4,
      origin: 'voting',
    });
    expect(result.pair?.pickId).toBe('pick-9');
    expect(result.answeredToday).toBe(3);
  });

  it('does not offer a pair that has an idea nobody can vote on any more', async () => {
    // `gone` is no longer open (someone started building it), so slot 1 is passed over for slot 2.
    const { service, pickRepo, inserted } = build({ pool: open });
    pickRepo.find.mockResolvedValue([
      pickRow({ id: 'pick-1', slot: 1, opportunityBId: 'gone' }),
      pickRow({ id: 'pick-2', slot: 2 }),
    ]);

    const result = await service.nextPair(7, NOW);

    expect(result.pair?.pickId).toBe('pick-2');
    expect(inserted).toHaveLength(0);
  });

  it('has no pair only while fewer than two ideas are open for votes', async () => {
    const { service, inserted } = build({ pool: [poolRow('only')] });

    expect(await service.nextPair(7, NOW)).toEqual({
      pair: null,
      pairs: [],
      answeredToday: 0,
    });
    expect(inserted).toHaveLength(0);
  });
});

describe('RoadmapPairService.nextPair with a count (the Prioritize board)', () => {
  const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => poolRow(id));
  const answered = (slot: number) =>
    pickRow({
      id: `pick-${slot}`,
      slot,
      chosenOpportunityId: 'a',
      pickedAt: NOW,
    });

  it('lists every waiting pair of today, in the order they were made, up to the count', async () => {
    const { service, pickRepo, inserted } = build({ pool: six });
    pickRepo.find.mockResolvedValue([
      pickRow({ id: 'pick-1', slot: 1 }),
      pickRow({
        id: 'pick-2',
        slot: 2,
        opportunityAId: 'c',
        opportunityBId: 'd',
      }),
      pickRow({
        id: 'pick-3',
        slot: 3,
        opportunityAId: 'e',
        opportunityBId: 'f',
      }),
    ]);

    const result = await service.nextPair(7, NOW, 2);

    expect(result.pairs.map((pair) => pair.pickId)).toEqual([
      'pick-1',
      'pick-2',
    ]);
    expect(result.pair?.pickId).toBe('pick-1');
    expect(inserted).toHaveLength(0);
  });

  it('tops the board up with new pairs that reuse no idea already on it', async () => {
    const { service, pickRepo, inserted } = build({ pool: six, topSlot: 3 });
    const waiting = pickRow({ id: 'pick-4', slot: 4 });
    pickRepo.find
      .mockResolvedValueOnce([answered(1), answered(2), answered(3), waiting]) // pairsFor
      .mockResolvedValueOnce([answered(1), answered(2), answered(3), waiting]) // first read
      .mockResolvedValueOnce([
        waiting,
        pickRow({
          id: 'pick-5',
          slot: 5,
          origin: 'voting',
          opportunityAId: 'c',
          opportunityBId: 'd',
        }),
        pickRow({
          id: 'pick-6',
          slot: 6,
          origin: 'voting',
          opportunityAId: 'e',
          opportunityBId: 'f',
        }),
      ]);

    const result = await service.nextPair(7, NOW, 3);

    // `a` and `b` are on the waiting pair, so the two new pairs come from c, d, e and f, each once.
    // A top-up inserts one pair per statement, so each "batch" here is a single row.
    const rows = inserted as unknown as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    const used = rows.flatMap((row) => [
      row.opportunityAId,
      row.opportunityBId,
    ]);
    expect(used.sort()).toEqual(['c', 'd', 'e', 'f']);
    expect(rows.every((row) => row.origin === 'voting')).toBe(true);
    expect(result.pairs).toHaveLength(3);
  });

  it('never shows one idea on two rows: a waiting pair that shares an idea is held back', async () => {
    // With few ideas open the email's three pairs overlap; the board takes the first of each
    // overlapping set and tops up from ideas not on it.
    const { service, pickRepo } = build({ pool: six });
    pickRepo.find.mockResolvedValue([
      pickRow({ id: 'pick-1', slot: 1 }), // a-b
      pickRow({
        id: 'pick-2',
        slot: 2,
        opportunityAId: 'b',
        opportunityBId: 'c',
      }), // shares b
      pickRow({
        id: 'pick-3',
        slot: 3,
        opportunityAId: 'c',
        opportunityBId: 'd',
      }),
    ]);

    const result = await service.nextPair(7, NOW, 5);

    const ids = result.pairs.flatMap((pair) => [pair.a.id, pair.b.id]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(result.pairs.map((pair) => pair.pickId)).toEqual([
      'pick-1',
      'pick-3',
    ]);
  });

  it('does not bring a skipped pair straight back when the ideas left can only make that pair', async () => {
    const { service, pickRepo, inserted } = build({
      pool: [poolRow('a'), poolRow('b')],
      topSlot: 1,
      seen: [{ a: 'a', b: 'b' }],
    });
    pickRepo.find.mockResolvedValue([
      pickRow({ id: 'pick-1', slot: 1, skippedAt: NOW, origin: 'voting' }),
    ]);

    const result = await service.nextPair(7, NOW, 5);

    expect(inserted).toHaveLength(0);
    expect(result.pairs).toEqual([]);
  });

  it('makes no new pair while the ideas left cannot make one', async () => {
    const { service, pickRepo, inserted } = build({
      pool: [poolRow('a'), poolRow('b'), poolRow('c')],
    });
    pickRepo.find.mockResolvedValue([pickRow({ id: 'pick-1', slot: 1 })]);

    const result = await service.nextPair(7, NOW, 5);

    // a and b are on the waiting pair; c alone is no pair, so the board is one row.
    expect(inserted).toHaveLength(0);
    expect(result.pairs).toHaveLength(1);
  });

  it('asks for one pair by default, and never more than five', async () => {
    const { service, pickRepo, inserted } = build({
      pool: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map(
        (id) => poolRow(id),
      ),
      topSlot: 3,
      seen: [{ a: 'a', b: 'b' }], // the three answered pairs are all a-b
    });
    const rows = [answered(1), answered(2), answered(3)];
    pickRepo.find.mockResolvedValue(rows);

    await service.nextPair(7, NOW);
    expect(inserted).toHaveLength(1);

    inserted.length = 0;
    await service.nextPair(7, NOW, 99);
    expect(inserted).toHaveLength(5);

    inserted.length = 0;
    await service.nextPair(7, NOW, -4);
    expect(inserted).toHaveLength(1);
  });
});

describe('RoadmapPairService.skip', () => {
  it('records a skip for the person the pair was sent to', async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValue(pickRow());
    pickRepo.update.mockResolvedValue({ affected: 1 });

    expect(await service.skip(7, 'pick-1')).toEqual({
      pickId: 'pick-1',
      outcome: 'skipped',
    });
    // Conditional on "still unanswered", and it records no choice and no score.
    expect(pickRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pick-1' }),
      { skippedAt: expect.any(Date) },
    );
  });

  it('leaves a pair that was already picked or skipped as it is', async () => {
    const { service, pickRepo, statements } = build();
    pickRepo.findOne.mockResolvedValue(
      pickRow({ chosenOpportunityId: 'a', pickedAt: NOW }),
    );
    pickRepo.update.mockResolvedValue({ affected: 0 });

    expect((await service.skip(7, 'pick-1')).outcome).toBe('unchanged');
    // A skip never refits the scores: only a pick does.
    expect(
      statements.some((sql) => sql.includes('roadmap_preference_scores')),
    ).toBe(false);
  });

  it("refuses someone else's pair, and a pair that does not exist", async () => {
    const { service, pickRepo } = build();
    pickRepo.findOne.mockResolvedValueOnce(pickRow({ userId: 8 }));
    await expect(service.skip(7, 'pick-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    pickRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.skip(7, 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(pickRepo.update).not.toHaveBeenCalled();
  });
});

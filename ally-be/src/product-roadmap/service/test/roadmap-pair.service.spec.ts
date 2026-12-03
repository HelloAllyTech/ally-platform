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
    if (sql.includes('"chosenOpportunityId" IS NOT NULL')) {
      return options.picks ?? [];
    }
    if (sql.includes('FROM roadmap_pair_picks WHERE "userId"')) return [];
    if (sql.includes('user_groups')) {
      return [
        { userId: 2, email: 'Bea@Example.com ', name: ' Bea ' },
        { userId: 3, email: null, name: 'No email' },
      ];
    }
    if (sql.includes('GROUP BY "userId"')) {
      return [{ userId: 2, sent: '6', picked: '4' }];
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
      { chosenOpportunityId: 'a', pickedAt: NOW },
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
      { chosenOpportunityId: 'b', pickedAt: NOW },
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
      expect.objectContaining({ where: { userId: 7, dayKey: '2026-09-30' } }),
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

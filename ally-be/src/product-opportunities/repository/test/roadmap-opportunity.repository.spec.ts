import { DataSource } from 'typeorm';
import {
  RankContext,
  RoadmapOpportunityRepository,
} from '../roadmap-opportunity.repository';

/**
 * findOneWithScore backs create(), update() and the GET-by-id deep link. It must project
 * queueRank the same way projectedQuery does for listOpportunities — otherwise the queue position badge renders blank
 * until the next full list refresh, even though the opportunity has a real position.
 */
/** Neutral rank context: the ordering tests are about tiebreaks, not about the weighting. */
const TEST_RANK = {
  weights: {
    votesWeight: 1,
    votersWeight: 1,
    effortWeight: 1,
    goalImpactWeight: 1,
  },
  bases: { maxScore: 100, maxVoters: 10, totalGoals: 4 },
};

describe('RoadmapOpportunityRepository.findOneWithScore', () => {
  it('projects queueRank so the badge does not need a full list refresh to appear', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'opp-1' }]);
    const dataSource = {
      createEntityManager: jest.fn(),
      query,
    } as unknown as DataSource;

    const repository = new RoadmapOpportunityRepository(dataSource);
    await repository.findOneWithScore('opp-1', 7, '2026-08', TEST_RANK);

    const [sql] = query.mock.calls[0];
    expect(sql).toMatch(/"queueRank"/);
  });

  it('ranks by the daily pairs too: the preference score joins in, 50 when an idea has none', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'opp-1' }]);
    const dataSource = {
      createEntityManager: jest.fn(),
      query,
    } as unknown as DataSource;

    const repository = new RoadmapOpportunityRepository(dataSource);
    await repository.findOneWithScore('opp-1', 7, '2026-08', {
      ...TEST_RANK,
      weights: { ...TEST_RANK.weights, preferenceWeight: 3 },
    });

    const [sql, params] = query.mock.calls[0];
    // Both the card's composite and its queue position read the score.
    expect(sql).toMatch(/LEFT JOIN roadmap_preference_scores pref/);
    expect(sql).toMatch(/LEFT JOIN roadmap_preference_scores qp/);
    expect(sql).toMatch(/COALESCE\(pref\.score, 50\)/);
    expect(sql).toMatch(/COALESCE\(qp\.score, 50\)/);
    // $11 is the weight total, now including the preference weight; $12 is that weight.
    expect(params[10]).toBe(1 + 1 + 1 + 1 + 3);
    expect(params[11]).toBe(3);
  });

  it('leaves the preference factor out for callers that send no preference weight', async () => {
    const query = jest.fn().mockResolvedValue([{ id: 'opp-1' }]);
    const dataSource = {
      createEntityManager: jest.fn(),
      query,
    } as unknown as DataSource;

    const repository = new RoadmapOpportunityRepository(dataSource);
    await repository.findOneWithScore('opp-1', 7, '2026-08', TEST_RANK);

    const [, params] = query.mock.calls[0];
    expect(params[10]).toBe(4);
    expect(params[11]).toBe(0);
  });
});

/**
 * The Owner star was removed on 2026-12-03. The composite rank is built in three places — the
 * queue rank SQL, COMPOSITE_SCORE_SQL (named parameters, the list query) and findOneWithScore
 * (positional parameters) — and each must now be a function of the live factors only.
 *
 * A unit test cannot run the SQL, so "an idea scores the same whether or not it is starred" is
 * asserted the only way it can hold from here: the score expression never names the starred
 * column, and every placeholder it uses is supplied. The positional path is the dangerous one —
 * dropping $12 without renumbering $13 would leave a parameter hole Postgres rejects at run time.
 */
describe('composite rank without the Owner star', () => {
  const makeRepository = () => {
    const query = jest.fn().mockResolvedValue([{ id: 'opp-1' }]);
    const dataSource = {
      createEntityManager: jest.fn(),
      query,
    } as unknown as DataSource;
    return { repository: new RoadmapOpportunityRepository(dataSource), query };
  };

  /** Every SQL fragment and named parameter the list query's projection hands to the builder. */
  const namedProjection = (rank: RankContext) => {
    const { repository } = makeRepository();
    const sql: string[] = [];
    const params: Record<string, unknown> = {};
    const qb: Record<string, unknown> = {};
    const record =
      (...slots: number[]) =>
      (...args: unknown[]) => {
        for (const slot of slots) {
          if (typeof args[slot] === 'string') sql.push(args[slot] as string);
        }
        for (const arg of args) {
          if (arg && typeof arg === 'object') Object.assign(params, arg);
        }
        return qb;
      };
    qb.select = record(0);
    qb.addSelect = record(0);
    qb.where = record(0);
    qb.andWhere = record(0);
    qb.leftJoin = record(0, 2);
    qb.setParameters = record();
    qb.setParameter = (key: string, value: unknown) => {
      params[key] = value;
      return qb;
    };
    (repository as unknown as Record<string, unknown>).createQueryBuilder =
      () => qb;
    (
      repository as unknown as {
        projectedQuery: (u: number, p: string, r: unknown) => unknown;
      }
    ).projectedQuery(7, '2026-08', rank);
    return { sql: sql.join('\n'), params };
  };

  it('never names the starred column or the star weight in the list query', () => {
    const { sql, params } = namedProjection(TEST_RANK);

    expect(sql).not.toMatch(/directorStarred/);
    expect(sql).not.toMatch(/wStar/);
    expect(params).not.toHaveProperty('wStar');
    // Every named placeholder the SQL uses is supplied: no parameter hole. (`::` casts excluded.)
    const used = [...sql.matchAll(/(?<!:):([A-Za-z]\w*)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const name of new Set(used)) expect(params).toHaveProperty(name);
  });

  it('never names the starred column in the single-idea read, and its $n parameters line up', async () => {
    const { repository, query } = makeRepository();
    await repository.findOneWithScore('opp-1', 7, '2026-08', {
      ...TEST_RANK,
      weights: { ...TEST_RANK.weights, preferenceWeight: 3 },
    });

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).not.toMatch(/directorStarred/);
    expect(sql).not.toMatch(/starWeight/);
    const positions = [...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
    // $1..$n each used, none beyond the parameters supplied, none skipped.
    expect(Math.max(...positions)).toBe(params.length);
    for (let n = 1; n <= params.length; n++) expect(positions).toContain(n);
  });

  it('ignores a star weight an older caller still passes: it neither enters the total nor a parameter', async () => {
    const { repository, query } = makeRepository();
    const withStar = {
      ...TEST_RANK,
      weights: { ...TEST_RANK.weights, preferenceWeight: 2, starWeight: 9 },
    } as RankContext;
    await repository.findOneWithScore('opp-1', 7, '2026-08', withStar);
    await repository.findOneWithScore('opp-1', 7, '2026-08', {
      ...TEST_RANK,
      weights: { ...TEST_RANK.weights, preferenceWeight: 2 },
    });

    const [, starred] = query.mock.calls[0] as [string, unknown[]];
    const [, plain] = query.mock.calls[1] as [string, unknown[]];
    // Same parameters whether or not a star weight rode along, so an idea's score cannot depend
    // on one; the divisor is the five live weights only.
    expect(starred).toEqual(plain);
    expect(starred[10]).toBe(1 + 1 + 1 + 1 + 2);
    expect(starred).not.toContain(9);
  });

  it('keeps the divisor off zero when every live weight is zero', async () => {
    // A row saved before the star was removed can hold zeros on every remaining factor, because
    // the table's CHECK also counted the star weight. Dividing by 0 would fail every board load.
    const { repository, query } = makeRepository();
    await repository.findOneWithScore('opp-1', 7, '2026-08', {
      ...TEST_RANK,
      weights: {
        votesWeight: 0,
        votersWeight: 0,
        effortWeight: 0,
        goalImpactWeight: 0,
        preferenceWeight: 0,
      },
    });
    const [, params] = query.mock.calls[0] as [string, unknown[]];
    expect(params[10]).toBe(1);

    const { params: named } = namedProjection({
      ...TEST_RANK,
      weights: {
        votesWeight: 0,
        votersWeight: 0,
        effortWeight: 0,
        goalImpactWeight: 0,
      },
    });
    expect(named.weightTotal).toBe(1);
  });

  it('divides by the same total for every idea, so removing the star term cannot reorder unstarred ideas', () => {
    // Score = (Σ wᵢ·fᵢ) / total. The total is one number per request, so dropping a term from it
    // rescales every idea's score by the same factor and leaves their order as it was.
    const { params } = namedProjection({
      ...TEST_RANK,
      weights: { ...TEST_RANK.weights, preferenceWeight: 2 },
    });
    expect(params.weightTotal).toBe(1 + 1 + 1 + 1 + 2);
    expect(params.wPref).toBe(2);
  });
});

/**
 * The list ordering must be a mirror: the last row of one direction is the first row of the
 * other. That is not automatic, because the tiebreak is a second and third ORDER BY term and an
 * earlier version left them pinned to `createdAt DESC, id ASC` whichever way the primary column
 * ran. It looked harmless and was not: QUEUE_RANK_SQL numbers the queue with
 * `score DESC, createdAt DESC, id ASC`, and most rows score 0, so an ASC sort inverted the score
 * and then re-sorted the entire tie group back into ASCENDING rank order. "Bottom rank first"
 * opened on #41 out of 159 and buried the actual bottom in the middle of the feed.
 *
 * Asserted on the ORDER BY chain rather than on rows: the bug is in the shape of the query, and
 * a fixture small enough to unit-test would not have a tie group big enough to show it.
 */
describe('RoadmapOpportunityRepository.listOpportunities ordering', () => {
  const orderChainFor = async (order: 'ASC' | 'DESC') => {
    const chain: { column: string; direction: string }[] = [];
    const qb = {
      orderBy: (column: string, direction: string) => {
        chain.push({ column, direction });
        return qb;
      },
      addOrderBy: (column: string, direction: string) => {
        chain.push({ column, direction });
        return qb;
      },
      limit: () => qb,
      offset: () => qb,
      getCount: async () => 0,
      getRawMany: async () => [],
    };

    const dataSource = {
      createEntityManager: jest.fn(),
    } as unknown as DataSource;
    const repository = new RoadmapOpportunityRepository(dataSource);
    // The query builder and the filter/aggregate helpers are not what is under test here.
    (repository as unknown as Record<string, unknown>).projectedQuery = () =>
      qb;
    (repository as unknown as Record<string, unknown>).applyFilters = () =>
      undefined;
    repository.getMaxScore = async () => 0;

    await repository.listOpportunities({
      userId: 7,
      periodKey: '2026-08',
      order,
      rank: TEST_RANK,
    });
    return chain;
  };

  it('inverts the tiebreak with the primary direction, so ASC is the exact reverse of DESC', async () => {
    const desc = await orderChainFor('DESC');
    const asc = await orderChainFor('ASC');

    expect(desc.map((o) => o.direction)).toEqual(['DESC', 'DESC', 'ASC']);
    expect(asc.map((o) => o.direction)).toEqual(['ASC', 'ASC', 'DESC']);
    // Same columns in the same positions — only the directions flip.
    expect(asc.map((o) => o.column)).toEqual(desc.map((o) => o.column));
  });

  it('keeps a total order in both directions, so an offset page cannot repeat or skip a row', async () => {
    for (const order of ['ASC', 'DESC'] as const) {
      // id is unique, so including it makes the ordering total however the scores tie.
      expect(
        (await orderChainFor(order)).some((o) => o.column === 'opp.id'),
      ).toBe(true);
    }
  });
});

/**
 * A date range is stated in whole days, so its upper bound has to INCLUDE the day named.
 * Postgres casts a bare '2026-09-02' to midnight, so the plain `<=` dropped everything filed on
 * the 2nd — a range ending today came back missing exactly the newest rows, which reads as the
 * filter being broken rather than as an off-by-one.
 */
describe('RoadmapOpportunityRepository.applyFilters date bounds', () => {
  const paramsFor = (options: Record<string, unknown>) => {
    const params: Record<string, unknown> = {};
    const qb = {
      andWhere: (_sql: string, bound?: Record<string, unknown>) => {
        Object.assign(params, bound ?? {});
        return qb;
      },
    };

    const dataSource = {
      createEntityManager: jest.fn(),
    } as unknown as DataSource;
    const repository = new RoadmapOpportunityRepository(dataSource);
    (
      repository as unknown as {
        applyFilters: (qb: unknown, o: unknown) => void;
      }
    ).applyFilters(qb, options);

    return params;
  };

  it('extends a bare-date upper bound to the end of that day', () => {
    expect(paramsFor({ dateTo: '2026-09-02' }).dateTo).toBe(
      '2026-09-02T23:59:59.999',
    );
    expect(paramsFor({ releasedTo: '2026-09-02' }).releasedTo).toBe(
      '2026-09-02T23:59:59.999',
    );
  });

  it('leaves the lower bound at midnight, which already includes the whole day', () => {
    expect(paramsFor({ dateFrom: '2026-09-01' }).dateFrom).toBe('2026-09-01');
    expect(paramsFor({ releasedFrom: '2026-09-01' }).releasedFrom).toBe(
      '2026-09-01',
    );
  });

  it('passes a full timestamp through untouched', () => {
    // @IsISO8601 accepts an instant too, and a caller who sent one has already said where the
    // bound is — widening it to end-of-day there would filter differently than asked.
    expect(paramsFor({ dateTo: '2026-09-02T10:00:00.000Z' }).dateTo).toBe(
      '2026-09-02T10:00:00.000Z',
    );
  });
});

/**
 * "unsized" is a filter-only sentinel meaning `effort IS NULL`, not a value the column can hold —
 * so it must never reach the IN list. Three branches, because a NULL check cannot be expressed as
 * an IN member: sizes only, sentinel only, and both (where the two have to be OR'd or the query
 * asks for rows that are simultaneously sized and unsized, and returns nothing).
 */
describe('RoadmapOpportunityRepository.applyFilters effort', () => {
  const clausesFor = (options: Record<string, unknown>) => {
    const clauses: { sql: string; params?: Record<string, unknown> }[] = [];
    const qb = {
      andWhere: (sql: string, params?: Record<string, unknown>) => {
        clauses.push({ sql, params });
        return qb;
      },
    };

    const dataSource = {
      createEntityManager: jest.fn(),
    } as unknown as DataSource;
    const repository = new RoadmapOpportunityRepository(dataSource);
    (
      repository as unknown as {
        applyFilters: (qb: unknown, o: unknown) => void;
      }
    ).applyFilters(qb, options);

    return clauses.filter((c) => c.sql.includes('effort'));
  };

  it('matches sizes with a plain IN, which excludes unsized rows', () => {
    expect(clausesFor({ effort: ['s', 'm'] })).toEqual([
      { sql: 'opp."effort" IN (:...effort)', params: { effort: ['s', 'm'] } },
    ]);
  });

  it('translates the sentinel alone into a NULL check with no bound values', () => {
    expect(clausesFor({ effort: ['unsized'] })).toEqual([
      { sql: 'opp."effort" IS NULL', params: undefined },
    ]);
  });

  it('ORs the two together, and keeps the sentinel out of the IN list', () => {
    expect(clausesFor({ effort: ['m', 'unsized'] })).toEqual([
      {
        sql: '(opp."effort" IN (:...effort) OR opp."effort" IS NULL)',
        params: { effort: ['m'] },
      },
    ]);
  });

  it('adds no effort clause at all when nothing is selected', () => {
    expect(clausesFor({ effort: [] })).toEqual([]);
    expect(clausesFor({})).toEqual([]);
  });
});

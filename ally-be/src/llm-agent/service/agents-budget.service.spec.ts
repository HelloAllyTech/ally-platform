import {
  AgentsBudgetService,
  istMonthStartOf,
  roomUsd,
} from './agents-budget.service';

const NOW = new Date('2026-12-30T06:00:00Z');
const by = { hub: 0, pm: 0, strategy: 0 };

/** One million prompt tokens of a model no table knows: $5. */
const usage = (agent: string, millions: number) => ({
  agent,
  service: 'llm',
  provider: 'nobody',
  model: 'no-such-model',
  task: 't',
  prompt: String(millions * 1e6),
  completion: '0',
  total: '0',
  cached: '0',
  audio: '0',
  chars: '0',
});

const world = (o: {
  limit?: string | null;
  usage?: object[];
  other?: Record<string, number>;
}) => {
  const query = jest.fn(async (sql: string) =>
    sql.includes('sharedMonthlyUsd')
      ? [{ usd: o.limit ?? null }]
      : !sql.includes('hubRuns')
        ? (o.usage ?? [])
        : [
            {
              hubTools: 0,
              hubHeld: 0,
              hubRuns: 0,
              watchFees: 0,
              pmHeld: 0,
              strategyOther: 0,
              ...o.other,
            },
          ],
  );
  return { query, budget: new AgentsBudgetService({ query } as never) };
};

describe('One budget for every agent (12-30)', () => {
  it('keeps the last fifth for writing PRDs and for answers', () => {
    const s = { limitUsd: 200, committedUsd: 170, by };
    expect(roomUsd(s, 'main')).toBe(30);
    expect(roomUsd(s, 'background')).toBe(0);
    expect(roomUsd({ ...s, committedUsd: 100 }, 'background')).toBe(60);
    expect(roomUsd({ ...s, committedUsd: 250 }, 'main')).toBe(0);
    expect(roomUsd({ ...s, limitUsd: null }, 'main')).toBeNull();
  });

  it.each([null, '0', 'x'])(
    'with no total (%s), says so and sums nothing',
    async (limit) => {
      const w = world({ limit });
      expect(await w.budget.room('main', NOW)).toBeNull();
      expect(w.query).toHaveBeenCalledTimes(1);
    },
  );

  it('adds up every agent, never pricing an unknown model at nothing', async () => {
    const w = world({
      limit: '200',
      usage: [usage('hub', 2), usage('pm', 1), usage('strategy', 1)],
      other: {
        hubTools: 1,
        hubHeld: 2,
        hubRuns: 4,
        pmHeld: 3,
        strategyOther: 0.5,
      },
    });
    expect(await w.budget.spend(NOW)).toEqual({
      limitUsd: 200,
      by: { hub: 13, pm: 8, strategy: 5.5 },
      committedUsd: 26.5,
    });
    expect(await w.budget.room('main', NOW)).toBe(173.5);
  });

  it("counts a Hub run's own figure when its calls were not recorded", async () => {
    const w = world({ usage: [usage('hub', 1)], other: { hubRuns: 9 } });
    expect((await w.budget.spend(NOW)).by.hub).toBe(9);
  });

  it('reads again for a run, and reuses a fresh figure for a page', async () => {
    const w = world({ limit: '200' });
    await w.budget.shownSpend(NOW);
    const reads = w.query.mock.calls.length;
    await w.budget.shownSpend(new Date(+NOW + 10_000));
    expect(w.query).toHaveBeenCalledTimes(reads);
    await w.budget.shownSpend(new Date(+NOW + 40_000));
    expect(w.query.mock.calls.length).toBeGreaterThan(reads);
  });

  it('starts the month at midnight in India', () => {
    expect(istMonthStartOf(NOW).toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(
      istMonthStartOf(new Date('2026-11-30T18:45:00Z')).toISOString(),
    ).toBe('2026-11-30T18:30:00.000Z');
  });
});

import {
  cleanReading,
  tidy,
  weeksBefore,
  type MetricReading,
} from '../shelf/metric-readings.rules';
import { HubMetricReadingsService } from '../shelf/metric-readings.service';

const NOW = new Date('2026-12-30T06:00:00Z'); // a Wednesday
const rule = { key: 'active_orgs', share: 5, people: 2, weeks: 1, of: 2 };

describe('Metrics Ally reads by itself (12-30)', () => {
  it('takes only a known number, and a whole rule for when an organisation counts', () => {
    expect(cleanReading({ key: 'practice_cost', share: 9 })).toEqual({
      key: 'practice_cost',
    });
    expect(cleanReading(rule)).toEqual(rule);
    expect(cleanReading({ key: 'mood' })).toHaveProperty('problem');
    expect(cleanReading({ key: 'active_orgs' })).toHaveProperty('problem');
    expect(cleanReading({ ...rule, share: 101 })).toHaveProperty('problem');
    expect(cleanReading({ ...rule, people: 1.5 })).toHaveProperty('problem');
    expect(cleanReading({ ...rule, weeks: 3 })).toEqual({
      problem: 'There are only 2 weeks to count.',
    });
  });

  it('counts full weeks only, Monday to Sunday', () => {
    expect(weeksBefore(NOW, 2)).toEqual({
      start: new Date('2026-12-14T00:00:00Z'),
      end: new Date('2026-12-28T00:00:00Z'),
    });
  });

  it('keeps small amounts readable', () => {
    expect([tidy(10.68), tidy(0.27123), tidy(0.01424), tidy(0)]).toEqual([
      10.7, 0.2712, 0.0142, 0,
    ]);
  });

  const world = () => {
    const store = {
      claimDue: jest.fn(async () => [] as { id: string; reading: any }[]),
      done: jest.fn(async () => undefined),
      activeOrgs: jest.fn(async () => 3),
    };
    const addValue = jest.fn(async () => true);
    const trend = { improvingPct: 12.5 as number | null };
    const rated = [
      { ratingsCount90d: 40, ratingsAverage90d: 4 },
      { ratingsCount90d: 10, ratingsAverage90d: 3 },
      { ratingsCount90d: 9, ratingsAverage90d: 1 },
    ];
    const overall = { sessions: 20, costPerSessionUsd: 0.3 as number | null };
    const unit = { customerConversations: 19, costPerConversation: 0.01 };
    const service = new HubMetricReadingsService(
      store,
      { addValue },
      { getFunnel: jest.fn(async () => ({ trend })) } as never,
      { getRoleplaySessionCost: jest.fn(async () => ({ overall })) } as never,
      { getExtras: jest.fn(async () => rated) } as never,
      { perUnit: jest.fn(async () => unit) } as never,
    );
    const read = (reading: MetricReading) => service.read('m', reading, NOW);
    return { store, addValue, trend, rated, overall, unit, service, read };
  };

  it.each([
    [rule as MetricReading, 3],
    [{ key: 'learners_improving' } as const, 12.5],
    // Each organisation once, whatever its size, and only with enough ratings.
    [{ key: 'practice_rating' } as const, 3.5],
    [{ key: 'practice_cost' } as const, 0.3],
  ])('reads %j and dates it today, by nobody', async (reading, value) => {
    const w = world();
    await w.read(reading);
    expect(w.addValue).toHaveBeenCalledWith(
      'm',
      { value, measuredOn: '2026-12-30' },
      null,
    );
    expect(w.store.done).toHaveBeenCalledWith('m', NOW, null);
  });

  it('gives no value when too few people or uses are behind it, and says so', async () => {
    const w = world();
    w.trend.improvingPct = null;
    w.overall.sessions = 19;
    w.rated.splice(0, 2);
    for (const key of [
      'learners_improving',
      'practice_rating',
      'practice_cost',
      'bot_chat_cost',
    ] as const)
      await w.read({ key });
    expect(w.addValue).not.toHaveBeenCalled();
    expect(w.store.done.mock.calls.map((c: unknown[]) => c[2])).toEqual(
      Array(4).fill('too_few'),
    );
  });

  it('no active organisation is a real nought', async () => {
    const w = world();
    w.store.activeOrgs.mockResolvedValue(0);
    await w.read(rule as MetricReading);
    expect(w.addValue.mock.calls[0]).toContainEqual({
      value: 0,
      measuredOn: '2026-12-30',
    });
  });

  it('says what a value is made of, without a name, and nothing when it breaks', async () => {
    const w = world();
    Object.assign(w.trend, { improving: 1, classifiable: 8 });
    expect(await w.service.madeOf({ key: 'practice_rating' }, NOW)).toBe(
      'The plain average of 2 organisations, each counted once: 4.0 (40 ratings), 3.0 (10 ratings). One organisation rising by 1 moves it by 0.50.',
    );
    expect(await w.service.madeOf({ key: 'learners_improving' }, NOW)).toBe(
      '1 of 8 learners. One more learner moves it by 12.5 points.',
    );
    expect(await w.service.madeOf({ key: 'practice_cost' }, NOW)).toBe('');
    w.rated.splice(0, 3);
    expect(await w.service.madeOf({ key: 'practice_rating' }, NOW)).toBe('');
    Object.defineProperty(w.trend, 'classifiable', {
      get: () => {
        throw new Error('db');
      },
    });
    expect(await w.service.madeOf({ key: 'learners_improving' }, NOW)).toBe('');
  });

  it('one that breaks is said, and does not stop the next', async () => {
    const w = world();
    w.store.activeOrgs.mockRejectedValue(new Error('db'));
    w.store.claimDue.mockResolvedValue([
      { id: 'a', reading: rule },
      { id: 'b', reading: { key: 'practice_cost' } },
    ]);
    await w.service.advance(NOW);
    expect(w.store.done.mock.calls).toEqual([
      ['a', NOW, 'failed'],
      ['b', NOW, null],
    ]);
  });
});

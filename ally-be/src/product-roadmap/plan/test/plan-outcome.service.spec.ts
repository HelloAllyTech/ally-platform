import { ForbiddenException } from '@nestjs/common';
import { PlanOutcomeService } from '../plan-outcome.service';

function build(opts: { roadmapOn?: boolean; reminded?: string[] } = {}) {
  const plan = {
    id: 's-1',
    title: 'Streak reminders',
    createdBy: 3,
    leadUserId: 7,
    plan: {
      opportunityId: 'o-1',
      successMeasure: {
        metric: 'Return',
        target: '52%',
        method: { kind: 'manual', spec: 'Count by hand' },
        reviewAfterDays: [14],
      },
      reviews: {
        dueDates: ['2026-11-20'],
        done: 0,
        ...(opts.reminded ? { reminded: opts.reminded } : {}),
      },
    },
  };
  const chain: any = {
    addSelect: () => chain,
    where: () => chain,
    andWhere: () => chain,
    take: () => chain,
    getMany: jest.fn(async () => [plan]),
  };
  const store = {
    repository: { createQueryBuilder: () => chain },
    get: jest.fn(async () => JSON.parse(JSON.stringify(plan))),
    patchPlan: jest.fn(async () => undefined),
  };
  const notifications = { notify: jest.fn(async () => undefined) };
  const settings = {
    get: jest.fn(async () => ({ enabled: false })),
    getRoadmapV2: jest.fn(async () => ({ enabled: opts.roadmapOn ?? true })),
  };
  const reviews = {
    findOne: jest.fn(async () => null),
    find: jest.fn(),
    count: jest.fn(async () => 0),
  };
  const service = new PlanOutcomeService(
    store as never,
    { sync: jest.fn() } as never,
    { json: jest.fn() } as never,
    { analyticsAsk: jest.fn() } as never,
    { writeAgentChunk: jest.fn() } as never,
    { record: jest.fn() } as never,
    notifications as never,
    settings as never,
    reviews as never,
    { findOne: jest.fn() } as never,
  );
  return { service, store, notifications, settings };
}

describe('PlanOutcomeService (US-39)', () => {
  const now = new Date('2026-11-28T00:00:00Z');

  it('runs while the Roadmap is on, even with the old planning flag off', async () => {
    const { service, notifications } = build();
    await service.sweep(now);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
  });

  it('does nothing while the Roadmap is off', async () => {
    const { service, notifications } = build({ roadmapOn: false });
    await expect(service.sweep(now)).resolves.toEqual({
      scheduled: 0,
      reviewed: 0,
    });
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it('reminds a manual measure once per due date, not every day', async () => {
    const first = build();
    await first.service.sweep(now);
    expect(first.store.patchPlan).toHaveBeenCalledWith('s-1', {
      reviews: { dueDates: ['2026-11-20'], done: 0, reminded: ['2026-11-20'] },
    });
    const nextDay = build({ reminded: ['2026-11-20'] });
    await nextDay.service.sweep(now);
    expect(nextDay.notifications.notify).not.toHaveBeenCalled();
  });

  it('records an observation only for the builder unless the caller already checked the capability', async () => {
    const { service } = build();
    await expect(
      service.recordObservation('s-1', 9, '2026-11-20', 'Return is 54%'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

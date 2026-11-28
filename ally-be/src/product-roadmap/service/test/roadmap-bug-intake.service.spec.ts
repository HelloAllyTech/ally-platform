import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { RoadmapBugIntakeService } from '../roadmap-bug-intake.service';

type Row = Record<string, any>;

function build(opts: { unqueued?: Row[]; present?: boolean } = {}) {
  const queries: { sql: string; params: any[] }[] = [];
  const dataSource = {
    query: jest.fn(async (sql: string, params: any[] = []) => {
      queries.push({ sql, params });
      if (sql.includes(`"bugHunterQueuedAt" IS NULL AND "deletedAt"`)) {
        return opts.unqueued ?? [];
      }
      if (sql.includes("to_regclass('bughunter.bugs')")) {
        return [{ present: opts.present ?? true }];
      }
      if (sql.includes('FROM bughunter.bugs')) {
        return [
          {
            signal_key: 'reported:opp-1',
            status: 'pr_open',
            dismissed_reason: null,
          },
          {
            signal_key: 'reported:opp-2',
            status: 'done',
            dismissed_reason: 'duplicate',
          },
        ];
      }
      if (sql.includes('FROM "roadmap_opportunities" o')) {
        return [
          {
            id: 'opp-1',
            description: 'Save does nothing\nsteps...',
            createdAt: new Date('2026-11-20T10:00:00Z'),
            bugHunterQueuedAt: new Date(),
          },
          {
            id: 'opp-2',
            description: 'Dup',
            createdAt: new Date('2026-11-19T10:00:00Z'),
            bugHunterQueuedAt: new Date(),
          },
          {
            id: 'opp-3',
            description: 'Never reached the queue',
            createdAt: new Date('2026-11-18T10:00:00Z'),
            bugHunterQueuedAt: null,
          },
        ];
      }
      return [];
    }),
  };
  const bugHunter = { enqueueReported: jest.fn(async () => true) };
  const service = new RoadmapBugIntakeService(
    dataSource as never,
    bugHunter as never,
  );
  return { service, dataSource, bugHunter, queries };
}

describe('RoadmapBugIntakeService (US-12)', () => {
  it('registers an hourly retry', () => {
    const register = jest.spyOn(scheduledTaskRegistry, 'register');
    build().service.onModuleInit();
    expect(register).toHaveBeenCalledWith(
      'hourly',
      'roadmap-bug-intake-retry',
      expect.any(Function),
    );
    register.mockRestore();
  });

  it('re-queues a report Bug Hunter never got, with its reporter, and marks it queued', async () => {
    const { service, bugHunter, queries } = build({
      unqueued: [
        {
          id: 'opp-9',
          description: 'Crash on save',
          createdBy: 42,
          reporterContext: { surface: 'admin_dashboard' },
        },
      ],
    });
    const result = await service.retryUnqueued();
    expect(result).toEqual({ retried: 1, stillFailing: 0 });
    expect(bugHunter.enqueueReported).toHaveBeenCalledWith(
      expect.objectContaining({
        opportunityId: 'opp-9',
        reporterUserId: 42,
      }),
    );
    expect(
      queries.some(
        (q) =>
          q.sql.includes('SET "bugHunterQueuedAt" = now()') &&
          q.params[0] === 'opp-9',
      ),
    ).toBe(true);
  });

  it('a report that still cannot be queued stays unmarked, so the next sweep tries it again', async () => {
    const { service, bugHunter, queries } = build({
      unqueued: [
        { id: 'opp-9', description: 'x', createdBy: 1, reporterContext: null },
      ],
    });
    bugHunter.enqueueReported.mockResolvedValue(false as never);
    const result = await service.retryUnqueued();
    expect(result).toEqual({ retried: 0, stillFailing: 1 });
    expect(queries.some((q) => q.sql.includes('SET "bugHunterQueuedAt"'))).toBe(
      false,
    );
  });

  it('only reaches back a limited time and never into the first minutes of a report', async () => {
    const { service, queries } = build();
    await service.retryUnqueued();
    const sweep = queries.find((q) =>
      q.sql.includes('"bugHunterQueuedAt" IS NULL'),
    );
    expect(sweep?.params).toEqual([5, 14, 50]);
  });

  it('does nothing when Bug Hunter v2 is not wired', async () => {
    const service = new RoadmapBugIntakeService({ query: jest.fn() } as never);
    expect(await service.retryUnqueued()).toEqual({
      retried: 0,
      stillFailing: 0,
    });
  });

  it('shows a reporter only their own reports, each with one plain status', async () => {
    const { service, queries } = build();
    const reports = await service.myReports(7);
    const own = queries.find((q) => q.sql.includes('o."createdBy" = $1'));
    expect(own?.params).toEqual([7]);
    expect(reports.map((r) => [r.id, r.status.key, r.title])).toEqual([
      ['opp-1', 'fix_in_review', 'Save does nothing'],
      ['opp-2', 'closed', 'Dup'],
      ['opp-3', 'received', 'Never reached the queue'],
    ]);
    expect(reports[1].status.label).toBe('Closed: already reported');
  });

  it('still lists reports before Bug Hunter v2 exists', async () => {
    const { service } = build({ present: false });
    const reports = await service.myReports(7);
    expect(reports.every((r) => r.status.key === 'received')).toBe(true);
  });
});

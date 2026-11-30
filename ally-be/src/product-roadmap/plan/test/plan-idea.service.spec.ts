import { BadRequestException } from '@nestjs/common';
import { BuilderSessionVisibility } from 'src/builder/enum/builder.enum';
import { PlanStage } from 'src/product-planning/enum/product-planning.enum';
import { PlanIdeaService } from '../plan-idea.service';

const DAY = 24 * 60 * 60 * 1000;

function build(over: Record<string, any> = {}) {
  const plan: any = {
    id: 'p1',
    title: 'Idea',
    createdBy: 7,
    visibility: BuilderSessionVisibility.PRIVATE,
    archivedAt: null,
    createdAt: new Date('2026-01-01'),
    plan: {},
    ...over.plan,
  };
  const deps: Record<string, any> = {
    store: {
      get: jest.fn(async () => plan),
      find: jest.fn(async () => plan),
      patchPlan: jest.fn(),
      update: jest.fn(),
      repository: {
        update: jest.fn(),
        delete: jest.fn(),
        createQueryBuilder: jest.fn(() => {
          const qb: any = {};
          for (const m of ['addSelect', 'where', 'andWhere', 'orderBy', 'take'])
            qb[m] = () => qb;
          qb.getMany = async () => over.drafts ?? [];
          return qb;
        }),
      },
    },
    view: { render: jest.fn(async (p: any) => ({ id: p.id })) },
    stage: { sync: jest.fn() },
    builderSessions: {
      createSession: jest.fn(async () => ({ id: 'new' })),
      attachHandoffContext: jest.fn(),
    },
    messages: {
      appendMessage: jest.fn(),
      listBySession: jest.fn(async () => [
        { role: 'user', content: 'my idea', metadata: { planStage: 'idea' } },
      ]),
    },
    copilot: {
      takeTurn: jest.fn(async () => ({
        reply: 'Who does this help?',
        gates: [{ id: 'who_it_affects', met: false, note: '' }],
        draft: null,
        readinessToken: null,
        brief: { x: 1 },
      })),
    },
    opportunityService: { create: jest.fn(async () => ({ id: 'opp1' })) },
    roadmapBuilder: {
      handoffTextForOpportunity: jest.fn(async () => 'handoff'),
    },
    access: {
      assertIdeas: jest.fn(),
      canRead: jest.fn(async () => true),
      canEdit: jest.fn(async () => true),
    },
    settings: {
      assertEnabled: jest.fn(),
      get: jest.fn(async () => ({ enabled: true })),
    },
    spend: {
      checkCeiling: jest.fn(async () => ({ state: 'ok' })),
      record: jest.fn(),
    },
    events: { record: jest.fn() },
    notifications: { notify: jest.fn() },
    dataSource: { query: jest.fn(async () => [{ id: 'p1' }]) },
    opportunities: { update: jest.fn() },
    ...over.deps,
  };
  const service = new PlanIdeaService(
    deps.store,
    deps.view,
    deps.builderSessions,
    deps.messages,
    deps.access,
    deps.settings,
    deps.events,
    deps.notifications,
    deps.dataSource,
  );
  return { service, deps, plan };
}

describe('PlanIdeaService', () => {
  it('parks an idea as a private plan session with no AI', async () => {
    const { service, deps } = build();
    await service.start(7, {
      text: 'Learners drop off after a missed week',
      park: true,
    });
    expect(deps.access.assertIdeas).toHaveBeenCalledWith(7);
    expect(deps.store.repository.update).toHaveBeenCalledWith(
      { id: 'new' },
      expect.objectContaining({
        kind: 'plan',
        visibility: 'private',
        planStage: PlanStage.IDEA,
      }),
    );
    expect(deps.copilot.takeTurn).not.toHaveBeenCalled();
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'parked' }),
    );
  });

  it('archives a quiet draft at 30 days and warns 7 days before', async () => {
    const now = new Date('2026-03-01T00:00:00Z');
    const quiet = {
      id: 'q',
      title: 'Quiet',
      createdBy: 7,
      createdAt: now,
      archivedAt: null,
      plan: { lastActiveAt: new Date(now.getTime() - 31 * DAY).toISOString() },
    };
    const soon = {
      id: 's',
      title: 'Soon',
      createdBy: 7,
      createdAt: now,
      archivedAt: null,
      plan: { lastActiveAt: new Date(now.getTime() - 24 * DAY).toISOString() },
    };
    const { service, deps } = build({ drafts: [quiet, soon] });
    const result = await service.sweepExpiry(now);
    expect(result.archived).toBe(1);
    expect(deps.store.update).toHaveBeenCalledWith('q', { archivedAt: now });
    expect(deps.notifications.notify).toHaveBeenCalledWith(
      7,
      's',
      'archive_soon',
      expect.any(String),
    );
  });

  it('purges an archived draft 60 days later, re-checking inside the DELETE', async () => {
    const now = new Date('2026-06-01T00:00:00Z');
    const old = {
      id: 'o',
      title: 'Old',
      createdBy: 7,
      createdAt: now,
      archivedAt: new Date(now.getTime() - 61 * DAY),
      plan: {},
    };
    const { service, deps } = build({
      drafts: [old],
      deps: { dataSource: { query: jest.fn(async () => [[], 1]) } },
    });
    const result = await service.sweepExpiry(now);
    expect(result.purged).toBe(1);
    expect(deps.dataSource.query.mock.calls[0][0]).toMatch(
      /DELETE FROM "builder_sessions"[\s\S]*"archivedAt" <= \$2/,
    );
  });

  it('does nothing while planning and roadmap_v2 are both switched off', async () => {
    const { service, deps } = build({
      deps: {
        settings: {
          get: jest.fn(async () => ({ enabled: false })),
          getRoadmapV2: jest.fn(async () => ({ enabled: false })),
          assertEnabled: jest.fn(),
        },
      },
    });
    expect(await service.sweepExpiry()).toEqual({ archived: 0, purged: 0 });
    expect(deps.store.repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('sweeps drafts while roadmap_v2 is on even with planning off', async () => {
    const { service, deps } = build({
      deps: {
        settings: {
          get: jest.fn(async () => ({ enabled: false })),
          getRoadmapV2: jest.fn(async () => ({ enabled: true })),
          assertEnabled: jest.fn(),
        },
      },
    });
    await service.sweepExpiry();
    expect(deps.store.repository.createQueryBuilder).toHaveBeenCalled();
  });

  it('rejects an empty idea', async () => {
    const { service } = build();
    await expect(service.start(7, { text: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

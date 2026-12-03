import { BadRequestException } from '@nestjs/common';
import { BuilderSessionVisibility } from 'src/builder/enum/builder.enum';
import { PlanStage } from 'src/product-planning/enum/product-planning.enum';
import { PlanIdeaService } from '../plan-idea.service';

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

  it('rejects an empty idea', async () => {
    const { service } = build();
    await expect(service.start(7, { text: '   ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

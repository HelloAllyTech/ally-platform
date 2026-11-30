import { ForbiddenException } from '@nestjs/common';
import { BuilderSessionVisibility } from 'src/builder/enum/builder.enum';
import { PLAN_CLAIM_IDLE_DAYS, PlanLeadService } from '../plan-lead.service';

const DAY = 24 * 60 * 60 * 1000;

function build(
  planOver: Record<string, any> = {},
  depsOver: Record<string, any> = {},
) {
  let plan: any = {
    id: 'p1',
    title: 'Plan',
    createdBy: 7,
    leadUserId: null,
    visibility: BuilderSessionVisibility.SHARED,
    status: 'INTERVIEWING',
    updatedAt: new Date(),
    plan: { opportunityId: 'opp1' },
    ...planOver,
  };
  const deps: Record<string, any> = {
    store: {
      find: jest.fn(async () => plan),
      get: jest.fn(async () => plan),
      patchPlan: jest.fn(async (_id: string, patch: any) => {
        plan = { ...plan, plan: { ...plan.plan, ...patch } };
      }),
      repository: {
        update: jest.fn(async () => ({ affected: 1 })),
        createQueryBuilder: jest.fn(() => {
          const qb: any = {};
          for (const m of ['addSelect', 'where', 'andWhere', 'take'])
            qb[m] = () => qb;
          qb.getMany = async () => depsOver.led ?? [];
          return qb;
        }),
      },
    },
    view: { render: jest.fn(async (p: any) => ({ id: p.id })) },
    stage: { sync: jest.fn() },
    readiness: { assess: jest.fn() },
    checks: {
      list: jest.fn(async () => []),
      run: jest.fn(),
      resolve: jest.fn(),
    },
    builderSessions: { getSessionDetail: jest.fn() },
    messages: {
      appendMessage: jest.fn(),
      listBySession: jest.fn(async () => []),
    },
    access: {
      assertLead: jest.fn(),
      assertOwner: jest.fn(),
      isOwner: jest.fn(async () => true),
      canLead: jest.fn(async () => true),
      canRead: jest.fn(async () => true),
    },
    events: { record: jest.fn() },
    notifications: { notify: jest.fn() },
    spend: { summarize: jest.fn(async () => ({ totalUsd: 0 })) },
    dataSource: {
      query: jest.fn(async () => [{ opportunityId: 'opp1', votes: '3' }]),
    },
    ...depsOver,
  };
  const service = new PlanLeadService(
    deps.store,
    deps.view,
    deps.stage,
    deps.checks,
    deps.builderSessions,
    deps.access,
    deps.events,
    deps.notifications,
    deps.dataSource,
  );
  return { service, deps, plan: () => plan };
}

describe('PlanLeadService', () => {
  it('nudges after 7 quiet days but never hands a plan back (D11), and skips a live build', async () => {
    const now = new Date('2026-11-17T00:00:00Z');
    const plan = (id: string, days: number, status = 'PRD_READY') => ({
      id,
      title: id,
      createdBy: 1,
      leadUserId: 4,
      status,
      updatedAt: new Date(now.getTime() - days * DAY),
      plan: {},
    });
    const { service, deps } = build(
      {},
      {
        led: [plan('a', 8), plan('b', 15), plan('c', 30, 'BUILDING')],
      },
    );
    deps.access.canLead.mockResolvedValue(false);
    const result = await service.sweepLeads(now);
    expect(result).toEqual({ nudged: 2 });
    expect(deps.events.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'auto_released' }),
    );
    expect(deps.notifications.notify).toHaveBeenCalledWith(
      4,
      'a',
      'nudge',
      expect.stringContaining('another builder'),
    );
    expect(deps.notifications.notify).not.toHaveBeenCalledWith(
      4,
      'c',
      'nudge',
      expect.any(String),
    );
  });

  it('refuses to change a frozen success measure without a reason', async () => {
    const { service } = build({
      leadUserId: 4,
      plan: { opportunityId: 'opp1', measureFrozenAt: 'x' },
    });
    const measure: any = {
      metric: 'm',
      baseline: null,
      target: 't',
      guardrails: ['g'],
      method: { kind: 'manual', spec: 's' },
      reviewAfterDays: [14],
    };
    await expect(service.setSuccessMeasure('p1', 4, measure)).rejects.toThrow(
      /frozen/,
    );
  });

  describe('the holder works the plan whatever their role (US-27)', () => {
    it('lets an author holding the interview resolve a finding without the Builder role', async () => {
      const { service, deps } = build({
        plan: {
          opportunityId: 'opp1',
          planClaim: { userId: 7, as: 'author', at: 'x' },
        },
      });
      deps.access.assertLead.mockRejectedValue(new ForbiddenException('no'));
      deps.access.isOwner.mockResolvedValue(false);
      await service.resolveFinding('p1', 7, 'safety', 'f1', {
        kind: 'dismissed',
        reason: 'Not relevant here.',
      });
      expect(deps.checks.resolve).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'p1' }),
        7,
        'safety',
        'f1',
        { kind: 'dismissed', reason: 'Not relevant here.' },
        { authorised: true },
      );
    });

    it('still refuses someone who neither holds it, leads it nor owns', async () => {
      const { service, deps } = build({
        plan: {
          opportunityId: 'opp1',
          planClaim: { userId: 7, as: 'author', at: 'x' },
        },
      });
      deps.access.isOwner.mockResolvedValue(false);
      await expect(
        service.resolveFinding('p1', 8, 'safety', 'f1', {
          kind: 'fixed',
          reason: 'Done.',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('idle plan claims are freed (US-27)', () => {
    const now = new Date('2026-11-28T00:00:00.000Z');

    it('frees a claim with no activity for PLAN_CLAIM_IDLE_DAYS, records it and tells the holder', async () => {
      const { service, deps } = build();
      deps.dataSource.query.mockImplementation(async (sql: string) => {
        if (sql.includes('UPDATE')) return [{ id: 'p1' }];
        return [
          {
            id: 'p1',
            title: 'Plan',
            holder: '7',
            lastActive: new Date(now.getTime() - 8 * DAY),
          },
          {
            id: 'p2',
            title: 'Busy plan',
            holder: '9',
            lastActive: new Date(now.getTime() - 2 * DAY),
          },
        ];
      });
      const out = await service.sweepIdleClaims(now);
      expect(out).toEqual({ released: 1 });
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: 'p1',
          kind: 'plan_released',
          detail: { auto: true, idleDays: PLAN_CLAIM_IDLE_DAYS, from: 7 },
        }),
      );
      expect(deps.notifications.notify).toHaveBeenCalledWith(
        7,
        'p1',
        'auto_released',
        expect.stringContaining('handed back'),
      );
    });
  });
});

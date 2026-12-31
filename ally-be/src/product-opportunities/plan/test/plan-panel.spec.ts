import {
  BadRequestException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PlanCheckService } from '../plan-check.service';
import { PlanPanelService } from '../plan-panel.service';
import {
  CHECK_STOPPED_ERROR,
  panelCheck,
  planReadinessView,
} from '../plan-panel.util';
import { adaptLinkedInterview, PlanSessionStore } from '../plan-session.store';

const fullMeasure = {
  metric: 'Weekly active planners',
  baseline: null,
  target: '+20%',
  guardrails: ['Error rate'],
  method: { kind: 'manual', spec: 'Count in the admin' },
  reviewAfterDays: [30],
};

describe('US-21: an idea planned in a Builder interview is found as its plan', () => {
  const store = (row: Record<string, unknown> | null, ideas: unknown[]) => {
    const qb: Record<string, unknown> = {};
    for (const m of ['addSelect', 'where', 'andWhere']) qb[m] = () => qb;
    qb.getOne = async () => row;
    const dataSource = { query: jest.fn(async () => ideas) };
    return {
      store: new PlanSessionStore(
        { createQueryBuilder: () => qb } as never,
        dataSource as never,
      ),
      dataSource,
    };
  };

  it('reads a linked Builder interview as a started plan of its idea', async () => {
    const { store: s } = store({ id: 'b1', kind: 'build', plan: null }, [
      { id: 'opp1', reviewState: 'accepted' },
    ]);
    const plan = await s.find('b1');
    expect(plan?.plan).toEqual({
      opportunityId: 'opp1',
      planningStarted: true,
    });
    // Run reviews, the checks and the brief all read through `find`; `findLinked` is the same.
    expect((await s.findLinked('b1'))?.plan.opportunityId).toBe('opp1');
  });

  it('leaves a plan session as it is, without a second query', async () => {
    const { store: s, dataSource } = store(
      { id: 'p1', kind: 'plan', plan: { opportunityId: 'o' } },
      [],
    );
    expect((await s.find('p1'))?.plan).toEqual({ opportunityId: 'o' });
    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('finds nothing for a session no idea links to', async () => {
    const { store: s } = store(null, []);
    expect(await s.find('x')).toBeNull();
  });

  it('never marks an interview of an idea still awaiting review as started, and stored facts win', () => {
    const base = { id: 'b1', kind: 'build' } as never;
    expect(
      adaptLinkedInterview({ ...(base as object), plan: {} } as never, {
        id: 'o',
        reviewState: 'pending',
      }).plan,
    ).toEqual({ opportunityId: 'o' });
    expect(
      adaptLinkedInterview(
        { ...(base as object), plan: { planningStarted: false } } as never,
        { id: 'o', reviewState: null },
      ).plan.planningStarted,
    ).toBe(false);
  });
});

describe('the plan panel util', () => {
  const row = (over: Record<string, unknown> = {}) =>
    ({
      kind: 'safety',
      status: 'findings',
      mode: 'live',
      error: null,
      updatedAt: new Date('2026-11-28T10:00:00.000Z'),
      findings: [
        {
          id: 'f1',
          severity: 'high',
          title: 'T',
          detail: 'D',
          resolution: null,
        },
        {
          id: 'f2',
          severity: 'low',
          title: 'T2',
          detail: 'D2',
          resolution: { kind: 'fixed', reason: 'r', by: 1, at: 'x' },
        },
      ],
      ...over,
    }) as never;

  it('counts open findings and blocks only for a live reviewer', () => {
    expect(panelCheck(row())).toMatchObject({
      label: 'Safety',
      openFindings: 1,
      blocking: true,
    });
    expect(panelCheck(row({ mode: 'shadow' })).blocking).toBe(false);
  });

  it('shows a review stuck running as failed, with a reason (US-25)', () => {
    const stuck = panelCheck(
      row({ status: 'running' }),
      new Date('2026-11-28T10:30:00.000Z'),
    );
    expect(stuck.status).toBe('failed');
    expect(stuck.error).toBe(CHECK_STOPPED_ERROR);
    const fresh = panelCheck(
      row({ status: 'running' }),
      new Date('2026-11-28T10:01:00.000Z'),
    );
    expect(fresh.status).toBe('running');
  });

  it('sorts the gate into one readiness answer with who and where', () => {
    const view = planReadinessView(
      {
        ready: false,
        prdEmpty: false,
        blockers: [
          { kind: 'prd', text: 'Write the problem.' },
          { kind: 'prd', text: "Resolve the safety check's findings." },
          { kind: 'prd', text: 'Name the metric that should move.' },
          { kind: 'design', text: 'Approve the technical design.' },
        ],
      },
      { ...fullMeasure, metric: '' } as never,
    );
    expect(view.ready).toBe(false);
    // US-02: one Readiness object, a sentence that names the next step, who and where.
    expect(view.subject).toBe('plan');
    expect(view.metCount).toBe(1);
    expect(view.total).toBe(5);
    expect(view.summary).toMatch(/^1 of 5 in place\. Next: /);
    expect(view.blocker).toMatchObject({ code: 'prd', who: 'agent' });
    expect(view.items.find((i) => i.id === 'design')?.fix).toMatch(
      /Approve the technical design\..*Design tab/,
    );
    expect(view.items.find((i) => i.id === 'answers')?.fix).toBeNull();
    expect(
      Object.fromEntries(view.items.map((i) => [i.id, [i.met, i.where]])),
    ).toEqual({
      prd: [false, 'conversation'],
      measure: [false, 'measure'],
      checks: [false, 'checks'],
      design: [false, 'design'],
      answers: [true, 'answers'],
    });
  });
});

describe('PlanPanelService', () => {
  const build = (can: Record<string, boolean>, planOver = {}) => {
    const plan = {
      id: 's1',
      createdBy: 2,
      plan: { opportunityId: 'o1', ...planOver },
    };
    const deps = {
      reader: {
        detail: jest.fn(async () => ({
          code: 'OPP-1',
          sessionId: 's1',
          can,
        })),
      },
      lookup: { get: jest.fn(async () => ({ builderSessionId: 's1' })) },
      store: { find: jest.fn(async () => plan) },
      leads: {
        startChecks: jest.fn(async () => ({
          started: ['safety'],
          checks: [],
        })),
        resolveFinding: jest.fn(async () => []),
        setSuccessMeasure: jest.fn(),
      },
      checks: { list: jest.fn(async () => []) },
      closeReadiness: {
        assess: jest.fn(async () => ({
          ready: true,
          prdEmpty: false,
          blockers: [],
        })),
      },
      spend: {
        summarize: jest.fn(async () => ({
          totalUsd: 3,
          bySpecialist: [
            { key: 'safety_reviewer', costUsd: 0.5 },
            { key: 'privacy_reviewer', costUsd: 0.25 },
            { key: null, costUsd: 2 },
          ],
        })),
      },
      ceiling: {
        state: jest.fn(async () => ({ spentUsd: 100, ceilingUsd: 100 })),
      },
      redis: { get: jest.fn(async () => '1') },
    };
    const service = new PlanPanelService(
      deps.reader as never,
      deps.lookup as never,
      deps.store as never,
      deps.leads as never,
      deps.checks as never,
      deps.closeReadiness as never,
      deps.spend as never,
      deps.ceiling as never,
      deps.redis as never,
    );
    return { service, deps };
  };

  it('shows the agent working from its turn lock, the ceiling and what reviewers cost (US-24)', async () => {
    const { service } = build({ workPlan: true, raiseCeiling: true });
    const state = await service.state(1, 'OPP-1');
    expect(state.agentWorking).toBe(true);
    expect(state.spend).toEqual({
      spentUsd: 100,
      ceilingUsd: 100,
      reviewersUsd: 0.75,
      exceeded: true,
    });
    expect(state.can).toEqual({
      resolveFindings: true,
      runChecks: true,
      editMeasure: true,
      raiseCeiling: true,
    });
  });

  it('runs reviews in the background through the lead workflow (US-25)', async () => {
    const { service, deps } = build({ workPlan: true });
    const out = await service.runChecks(1, 'OPP-1', 'privacy');
    expect(deps.leads.startChecks).toHaveBeenCalledWith('s1', 1, 'privacy');
    expect(out.started).toEqual(['safety']);
  });

  it('refuses findings, reviews and the measure to someone not planning it (US-22)', async () => {
    const { service } = build({ workPlan: false, reopenPlan: false });
    await expect(service.runChecks(1, 'OPP-1')).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.resolveFinding(1, 'OPP-1', 'safety', 'f1', {
        resolution: 'dismissed',
        reason: 'Not here',
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.setSuccessMeasure(1, 'OPP-1', fullMeasure),
    ).rejects.toThrow(ForbiddenException);
  });

  it('dismisses a finding only with a reason', async () => {
    const { service, deps } = build({ workPlan: true });
    await expect(
      service.resolveFinding(1, 'OPP-1', 'safety', 'f1', {
        resolution: 'dismissed',
        reason: '  ',
      }),
    ).rejects.toThrow(BadRequestException);
    await service.resolveFinding(1, 'OPP-1', 'safety', 'f1', {
      resolution: 'dismissed',
      reason: 'The PRD keeps no personal data.',
    });
    expect(deps.leads.resolveFinding).toHaveBeenCalledWith(
      's1',
      1,
      'safety',
      'f1',
      { kind: 'dismissed', reason: 'The PRD keeps no personal data.' },
    );
  });

  it('changes a frozen measure only with a reason, which goes on record (US-23)', async () => {
    const { service, deps } = build(
      { workPlan: false, reopenPlan: true },
      { measureFrozenAt: '2026-11-20T00:00:00.000Z' },
    );
    await expect(
      service.setSuccessMeasure(1, 'OPP-1', fullMeasure),
    ).rejects.toThrow(BadRequestException);
    await service.setSuccessMeasure(
      1,
      'OPP-1',
      fullMeasure,
      'The baseline came in lower.',
    );
    expect(deps.leads.setSuccessMeasure).toHaveBeenCalledWith(
      's1',
      1,
      expect.objectContaining({ metric: 'Weekly active planners' }),
      'The baseline came in lower.',
    );
  });

  it('refuses a measure without its metric or target', async () => {
    const { service } = build({ workPlan: true });
    await expect(
      service.setSuccessMeasure(1, 'OPP-1', { ...fullMeasure, target: '' }),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});

describe('PlanCheckService.start (US-25)', () => {
  it('marks the reviews running first, then runs them in the background', async () => {
    const saved: { kind: string; status: string }[] = [];
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const repo = {
      find: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      create: jest.fn((row: Record<string, unknown>) => ({ ...row })),
      save: jest.fn(async (row: { kind: string; status: string }) => {
        saved.push({ kind: row.kind, status: row.status });
        return row;
      }),
    };
    const ai = {
      json: jest.fn(async () => {
        await gate;
        return { findings: [] };
      }),
    };
    const service = new PlanCheckService(
      repo as never,
      ai as never,
      { record: jest.fn() } as never,
      { notify: jest.fn() } as never,
    );
    const onDone = jest.fn(async () => undefined);
    const out = await service.start(
      {
        id: 's1',
        title: 'Plan',
        leadUserId: null,
        plan: {
          impactTags: [{ id: 'crisis_or_helpline_path', source: 'lead' }],
        },
      } as never,
      { text: 'ally-be/src/roleplay/x.ts' },
      1,
      undefined,
      onDone,
    );
    expect(out.started.length).toBeGreaterThan(0);
    expect(saved.every((s) => s.status === 'running')).toBe(true);
    expect(onDone).not.toHaveBeenCalled();
    release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onDone).toHaveBeenCalled();
  });
});

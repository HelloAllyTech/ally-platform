import { ForbiddenException } from '@nestjs/common';
import {
  outcomeDueSince,
  RoadmapItemReadService,
} from '../roadmap-item-read.service';
import { parseItemQuery } from '../roadmap-item-query.util';

/**
 * The read model against a fake DataSource that answers by SQL shape. The
 * board's projection and the v2 facts are both stubbed; what is under test is
 * the assembly: stages, sections, why-here, role checks and what each role
 * may read.
 */

const ME = 5;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

interface Fixture {
  base: Record<string, unknown>;
  facts: Record<string, unknown>;
}

const item = (
  n: number,
  base: Record<string, unknown> = {},
  facts: Record<string, unknown> = {},
): Fixture => {
  const id = `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
  return {
    base: {
      id,
      code: `OPP-${String(n).padStart(4, '0')}`,
      description: `Idea ${n}\n\nWhy it matters ${n}`,
      type: 'idea',
      createdBy: 1,
      stage: 'new',
      createdAt: ago(30),
      updatedAt: ago(20),
      releasedAt: null,
      priorityScore: n,
      voterCount: 1,
      goalsHelped: 0,
      goalsAssessed: 0,
      compositeScore: 10 * n,
      queueRank: n,
      plannedMonth: null,
      referenceImages: [],
      productGoal: 'Growth',
      builderSessionId: null,
      brief: null,
      ...base,
    },
    facts: {
      id,
      reviewState: 'accepted',
      reviewedBy: 9,
      reviewedAt: ago(25),
      declineReason: null,
      goalId: 'g1',
      goalName: 'Growth',
      sessionId: null,
      watchLevel: null,
      lastSeenAt: null,
      votedByMe: false,
      lastCommentAt: null,
      ...facts,
    },
  };
};

const planSession = (id: string, over: Record<string, unknown> = {}) => ({
  sessionId: id,
  sessionKind: 'plan',
  sessionStatus: 'INTERVIEWING',
  sessionVisibility: 'shared',
  sessionCreatedBy: 1,
  leadUserId: null,
  sessionPlanStage: 'filed',
  sessionPlanStageAt: ago(10),
  sessionUpdatedAt: ago(10),
  lastRunSequence: 0,
  sessionRepos: [],
  totalCostUsd: '0',
  budgetUsd: null,
  planClosed: null,
  launchedAt: null,
  planReviews: null,
  externalBuild: null,
  planningStarted: null,
  ...over,
});

function build(
  fixtures: Fixture[],
  opts: {
    roles?: Record<number, string>;
    decisions?: Record<string, unknown>[];
    reads?: { itemId: string }[];
    events?: Record<string, unknown>[];
    origin?: Record<string, unknown>;
    /** Unread notices for the caller: { itemId, kind, createdAt, byUserId }. */
    notices?: Record<string, unknown>[];
  } = {},
) {
  const roleOf = jest.fn(
    async (id: number) => opts.roles?.[id] ?? (id === ME ? 'idea' : 'builder'),
  );
  const dataSource = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('FROM "roadmap_opportunities" o')) {
        return fixtures.map((f) => f.facts);
      }
      if (sql.includes('FROM "users"')) {
        return [1, 2, 3, 9, ME].map((id) => ({ id, name: `Person ${id}` }));
      }
      if (sql.includes('FROM "roadmap_item_reads"')) return opts.reads ?? [];
      if (sql.includes('FROM "roadmap_notifications"'))
        return opts.notices ?? [];
      if (sql.includes('FROM "plan_events"')) return opts.events ?? [];
      if (sql.includes(`plan->>'draftText'`)) {
        return opts.origin ? [opts.origin] : [];
      }
      if (sql.includes('AS shipped')) return [{ userId: 1, shipped: '3' }];
      if (sql.includes('SELECT "createdBy" FROM "builder_sessions"')) {
        return [{ createdBy: 1 }];
      }
      return [];
    }),
  };
  const opportunities = {
    listOpportunities: jest.fn(async () => ({
      items: fixtures.map((f) => f.base),
      count: fixtures.length,
      maxScore: 0,
    })),
    findOneWithScore: jest.fn(
      async (id: string) => fixtures.find((f) => f.base.id === id)?.base,
    ),
  };
  const decisions = {
    listPending: jest.fn(async () => opts.decisions ?? []),
    listPendingForSession: jest.fn(async (sessionId: string) =>
      (opts.decisions ?? []).filter((d) => d.sessionId === sessionId),
    ),
  };
  const builderSessions = {
    getSessionDetail: jest.fn(async () => ({
      readiness: { score: 70 },
      prdVersionNumber: 3,
      prd: { technicalDesign: { status: 'review' } },
      designReadiness: { stale: false },
    })),
  };
  const ceiling = {
    state: jest.fn(async () => ({ spentUsd: 6.5, ceilingUsd: 100 })),
  };
  const lookup = {
    get: jest.fn(async (code: string) => {
      const f = fixtures.find((x) => x.base.code === code);
      return {
        id: f?.base.id,
        code,
        createdBy: 1,
        builderSessionId: f?.base.builderSessionId ?? null,
      };
    }),
  };
  const service = new RoadmapItemReadService(
    dataSource as never,
    opportunities as never,
    { getRankContext: jest.fn(async () => ({})) } as never,
    { roleOf } as never,
    decisions as never,
    builderSessions as never,
    { find: jest.fn(async () => null) } as never,
    { facts: jest.fn() } as never,
    ceiling as never,
    lookup as never,
  );
  return { service, dataSource, decisions, roleOf };
}

describe('RoadmapItemReadService.list', () => {
  it('checks the role per view', async () => {
    const { service } = build([item(1)]);
    await expect(
      service.list(ME, parseItemQuery({ view: 'leading' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const builder = build([item(1)], { roles: { [ME]: 'builder' } });
    await expect(
      builder.service.list(ME, parseItemQuery({ view: 'to-triage' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const none = build([item(1)], { roles: { [ME]: 'none' } });
    await expect(
      none.service.list(ME, parseItemQuery({ view: 'all' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('pages All ideas by rank with a cursor and a total', async () => {
    const fixtures = [item(3), item(1), item(2)];
    const { service } = build(fixtures);
    const first = (await service.list(
      ME,
      parseItemQuery({ view: 'all', limit: '2' }),
    )) as { rows: { code: string }[]; nextCursor?: string; total: number };
    expect(first.rows.map((r) => r.code)).toEqual(['OPP-0001', 'OPP-0002']);
    expect(first.total).toBe(3);
    const second = (await service.list(
      ME,
      parseItemQuery({ view: 'all', limit: '2', cursor: first.nextCursor }),
    )) as { rows: { code: string }[]; nextCursor?: string };
    expect(second.rows.map((r) => r.code)).toEqual(['OPP-0003']);
    expect(second.nextCursor).toBeUndefined();
  });

  it('builds For you: the lead’s decision, own ideas, watched ideas, recent ships', async () => {
    const led = item(
      1,
      { builderSessionId: 's1' },
      planSession('s1', {
        leadUserId: ME,
        sessionPlanStage: 'building',
        lastRunSequence: 1,
      }),
    );
    const mine = item(2, { createdBy: ME });
    const voted = item(3, {}, { votedByMe: true });
    const shipped = item(4, { stage: 'released', releasedAt: ago(2) });
    const oldShip = item(5, { stage: 'released', releasedAt: ago(40) });
    const unrelated = item(6);
    const { service } = build([led, mine, voted, shipped, oldShip, unrelated], {
      roles: { [ME]: 'builder' },
      decisions: [
        {
          sessionId: 's1',
          kind: 'pr_merge',
          waitingSince: ago(1),
          prompt: 'Merge?',
        },
      ],
    });
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'for-you' }),
    )) as unknown as {
      sections: Record<string, { code: string; whyHere?: unknown }[]>;
    };
    const codes = (k: string) => result.sections[k].map((r) => r.code);
    expect(codes('needsYou')).toEqual(['OPP-0001']);
    expect(result.sections.needsYou[0].whyHere).toMatchObject({
      kind: 'decision',
      decision: 'merge',
    });
    expect(codes('yourIdeas')).toEqual(['OPP-0002']);
    expect(codes('watching')).toEqual(['OPP-0003']);
    expect(codes('recentlyShipped')).toEqual(['OPP-0004']);
  });

  it('puts an agent question on a watched-on-All idea in Needs you, with a preview', async () => {
    const watched = item(
      1,
      { builderSessionId: 's1' },
      {
        ...planSession('s1', { leadUserId: 2, sessionPlanStage: 'prd' }),
        watchLevel: 'all',
      },
    );
    const { service } = build([watched], {
      decisions: [
        {
          sessionId: 's1',
          kind: 'question',
          waitingSince: ago(3),
          prompt: 'Which learners see the streak first?',
        },
      ],
    });
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'for-you' }),
    )) as unknown as {
      sections: Record<string, { whyHere?: unknown; statusParts: unknown }[]>;
    };
    expect(result.sections.needsYou[0].whyHere).toMatchObject({
      kind: 'agentQuestion',
      phase: 'plan',
      questionPreview: 'Which learners see the streak first?',
    });
    expect(result.sections.needsYou[0].statusParts).toMatchObject({
      stage: 'planning',
      openQuestions: 1,
    });
  });

  describe('Needs you after the idea-to-plan audit (recs 8 and 10)', () => {
    type Sections = {
      sections: Record<string, { code: string; whyHere?: unknown }[]>;
    };
    const needsYou = async (
      service: RoadmapItemReadService,
      userId: number,
    ): Promise<{ code: string; whyHere?: unknown }[]> =>
      (
        (await service.list(
          userId,
          parseItemQuery({ view: 'for-you' }),
        )) as unknown as Sections
      ).sections.needsYou;
    const PLANNER = 3;
    const planned = (over: Record<string, unknown> = {}) =>
      item(
        1,
        { builderSessionId: 's1' },
        {
          ...planSession('s1', {
            sessionPlanStage: 'prd',
            planningStarted: true,
          }),
          planningStartedBy: String(PLANNER),
          ...over,
        },
      );
    const question = (over: Record<string, unknown> = {}) => ({
      sessionId: 's1',
      kind: 'question',
      waitingSince: ago(1),
      prompt: 'Which tab should it live on?',
      ...over,
    });

    it('gives the Owner who started planning the open question, as the lead would get it', async () => {
      const { service } = build([planned()], {
        decisions: [question()],
        roles: { [PLANNER]: 'owner' },
      });
      expect((await needsYou(service, PLANNER)).map((r) => r.code)).toEqual([
        'OPP-0001',
      ]);
    });

    it('keeps a scope question off the author’s list while someone plans the idea', async () => {
      const { service } = build([planned()], {
        decisions: [question()],
        roles: { 1: 'idea' },
      });
      expect(await needsYou(service, 1)).toEqual([]);
    });

    it('sends a problem-or-user question to the author, marked as theirs', async () => {
      const { service } = build([planned()], {
        decisions: [
          question({ forAuthor: true, prompt: 'Who hits this most?' }),
        ],
        roles: { 1: 'idea' },
      });
      const [row] = await needsYou(service, 1);
      expect(row.whyHere).toMatchObject({
        kind: 'agentQuestion',
        forAuthor: true,
      });
    });

    it('counts ideas awaiting review on an Owner’s list, so the badge moves', async () => {
      const pending = item(2, {}, { reviewState: 'pending' });
      const { service } = build([pending], { roles: { [PLANNER]: 'owner' } });
      const [row] = await needsYou(service, PLANNER);
      expect(row.whyHere).toMatchObject({ kind: 'awaitingReview' });
      const { service: asIdea } = build([pending]);
      expect(await needsYou(asIdea, ME)).toEqual([]);
    });

    it('asks the settler to choose while answers conflict, whatever the notices say', async () => {
      const { service } = build([planned({ openConflicts: '1' })], {
        roles: { [PLANNER]: 'owner' },
      });
      const [row] = await needsYou(service, PLANNER);
      expect(row.whyHere).toMatchObject({
        kind: 'decision',
        decision: 'settleAnswer',
      });
    });
  });

  describe('Needs you after the plan-interview claim notices', () => {
    type Sections = {
      sections: Record<string, { code: string; whyHere?: unknown }[]>;
    };
    const needsYou = async (service: RoadmapItemReadService, userId: number) =>
      (
        (await service.list(
          userId,
          parseItemQuery({ view: 'for-you' }),
        )) as unknown as Sections
      ).sections.needsYou;
    const ITEM = '00000000-0000-0000-0000-000000000001';
    const AUTHOR = ME;
    const OWNER = 7;
    const notice = (kind: string, byUserId: string | null = null) => ({
      itemId: ITEM,
      kind,
      createdAt: ago(1),
      byUserId,
    });
    const filed = (over: Record<string, unknown> = {}) =>
      item(
        1,
        { createdBy: AUTHOR, builderSessionId: 's1' },
        {
          ...planSession('s1', over),
          reviewState: 'accepted',
        },
      );

    it('shows the author the offer to plan their own idea', async () => {
      const { service } = build([filed()], {
        notices: [notice('plan_offered')],
      });
      const [row] = await needsYou(service, AUTHOR);
      expect(row.whyHere).toMatchObject({
        kind: 'notice',
        notice: 'planOffered',
      });
    });

    it('holds the offer until an Owner accepts the idea (US-14)', async () => {
      const pending = item(
        1,
        { createdBy: AUTHOR, builderSessionId: 's1' },
        { ...planSession('s1'), reviewState: 'pending' },
      );
      const { service } = build([pending], {
        notices: [notice('plan_offered')],
      });
      const rows = await needsYou(service, AUTHOR);
      expect(rows.map((r) => r.whyHere)).not.toContainEqual(
        expect.objectContaining({ notice: 'planOffered' }),
      );
    });

    it('drops the offer once planning has started', async () => {
      const { service } = build(
        [filed({ sessionPlanStage: 'prd', planningStarted: true })],
        { notices: [notice('plan_offered')] },
      );
      const rows = await needsYou(service, AUTHOR);
      expect(rows.map((r) => r.whyHere)).not.toContainEqual(
        expect.objectContaining({ notice: 'planOffered' }),
      );
    });

    it('drops the offer once the author has passed it to the Owners', async () => {
      const { service } = build([filed()], {
        notices: [notice('plan_offered')],
      });
      const { service: passed } = build([filed({ authorPassed: true })], {
        notices: [notice('plan_offered')],
      });
      expect((await needsYou(service, AUTHOR)).length).toBe(1);
      const rows = await needsYou(passed, AUTHOR);
      expect(rows.map((r) => r.whyHere)).not.toContainEqual(
        expect.objectContaining({ notice: 'planOffered' }),
      );
    });

    it('tells an Owner the interview was handed over, and by whom', async () => {
      const { service } = build([filed()], {
        roles: { [OWNER]: 'owner' },
        notices: [notice('plan_handed_over', String(AUTHOR))],
      });
      const [row] = await needsYou(service, OWNER);
      expect(row.whyHere).toMatchObject({
        kind: 'notice',
        notice: 'planHandedOver',
        by: { id: AUTHOR },
      });
    });

    it('stops telling Owners once someone holds the interview again', async () => {
      const { service } = build(
        [
          filed({
            sessionPlanStage: 'prd',
            planningStarted: true,
            planClaimSet: true,
            planClaim: { userId: 3, as: 'owner' },
          }),
        ],
        {
          roles: { [OWNER]: 'owner' },
          notices: [notice('plan_handed_over', String(AUTHOR))],
        },
      );
      const rows = await needsYou(service, OWNER);
      expect(rows.map((r) => r.whyHere)).not.toContainEqual(
        expect.objectContaining({ notice: 'planHandedOver' }),
      );
    });
  });

  it('builds To triage for an Owner: one Backlog list, never an idea someone leads', async () => {
    const pending = item(1, {}, { reviewState: 'pending' });
    const noLead = item(2, { builderSessionId: 's2' }, planSession('s2'));
    const idle = item(
      3,
      { builderSessionId: 's3' },
      planSession('s3', {
        leadUserId: 2,
        sessionPlanStage: 'prd',
        sessionUpdatedAt: ago(9),
      }),
    );
    const busy = item(
      4,
      { builderSessionId: 's4' },
      planSession('s4', {
        leadUserId: 2,
        sessionPlanStage: 'prd',
        sessionUpdatedAt: ago(1),
      }),
    );
    const { service } = build([pending, noLead, idle, busy], {
      roles: { [ME]: 'owner' },
    });
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'to-triage' }),
    )) as unknown as {
      sections: Record<string, { code: string; whyHere?: any }[]>;
    };
    // One Backlog list: the unreviewed idea and the accepted one with no lead. The led ideas
    // (idle or busy) are Being built: Leading shows them, To triage does not.
    expect(Object.keys(result.sections)).toEqual(['backlog']);
    expect(result.sections.backlog.map((r) => r.code).sort()).toEqual([
      'OPP-0001',
      'OPP-0002',
    ]);
    const why = Object.fromEntries(
      result.sections.backlog.map((r) => [r.code, r.whyHere?.kind]),
    );
    expect(why).toEqual({
      'OPP-0001': 'awaitingReview',
      'OPP-0002': 'needsLead',
    });
  });

  it('filters to the ideas the person leads, wrote, or that wait on them', async () => {
    const mineAuthored = item(1, { createdBy: ME });
    const ledByMe = item(
      2,
      { builderSessionId: 's2' },
      planSession('s2', { leadUserId: ME, sessionPlanStage: 'prd' }),
    );
    const other = item(3);
    const waiting = item(
      4,
      { builderSessionId: 's4' },
      planSession('s4', { leadUserId: ME, sessionPlanStage: 'prd' }),
    );
    const { service } = build([mineAuthored, ledByMe, other, waiting], {
      decisions: [
        {
          sessionId: 's4',
          kind: 'question',
          waitingSince: ago(1),
          prompt: 'Which learners first?',
        },
      ],
    });
    const codes = async (q: Record<string, string>) =>
      (
        (await service.list(ME, parseItemQuery({ view: 'all', ...q }))) as {
          rows: { code: string }[];
        }
      ).rows
        .map((r) => r.code)
        .sort();
    expect(await codes({ wroteByMe: '1' })).toEqual(['OPP-0001']);
    expect(await codes({ ledByMe: '1' })).toEqual(['OPP-0002', 'OPP-0004']);
    expect(await codes({ needsYou: '1' })).toEqual(['OPP-0004']);
  });

  describe('Needs you covers every hand-off (US-40)', () => {
    type Sections = {
      sections: Record<string, { code: string; whyHere?: any }[]>;
    };
    const needsYou = async (service: RoadmapItemReadService, userId: number) =>
      (
        (await service.list(
          userId,
          parseItemQuery({ view: 'for-you' }),
        )) as unknown as Sections
      ).sections.needsYou;
    const ITEM = '00000000-0000-0000-0000-000000000001';
    const OWNER = 7;
    const BUILDER = 8;
    const closed = { byUserId: OWNER, at: ago(2) };
    const planned = (over: Record<string, unknown> = {}) =>
      item(
        1,
        { builderSessionId: 's1' },
        {
          ...planSession('s1', {
            sessionPlanStage: 'prd',
            planningStarted: true,
            planningStartedBy: String(OWNER),
            planClosedStamp: closed,
            ...over,
          }),
          reviewState: 'accepted',
        },
      );

    it('Plan is ready and nobody builds it: the Owner picks a builder', async () => {
      const { service } = build([planned()], { roles: { [OWNER]: 'owner' } });
      const [row] = await needsYou(service, OWNER);
      expect(row.whyHere).toMatchObject({
        kind: 'decision',
        decision: 'pickBuilder',
        since: closed.at,
      });
    });

    it('the assigned builder is asked to start the work', async () => {
      const { service } = build([planned({ leadUserId: BUILDER })], {
        roles: { [OWNER]: 'owner', [BUILDER]: 'builder' },
      });
      const [row] = await needsYou(service, BUILDER);
      expect(row.whyHere).toMatchObject({
        kind: 'decision',
        decision: 'startWork',
      });
      // Once a builder has it, the Owner no longer does.
      expect(await needsYou(service, OWNER)).toEqual([]);
    });

    it('an accepted idea nobody has started planning waits for an Owner', async () => {
      const accepted = item(
        1,
        { builderSessionId: 's1' },
        { ...planSession('s1'), reviewState: 'accepted' },
      );
      const { service } = build([accepted], { roles: { [OWNER]: 'owner' } });
      const [row] = await needsYou(service, OWNER);
      expect(row.whyHere).toMatchObject({
        kind: 'decision',
        decision: 'startPlanning',
      });
    });

    it('a plan interview nobody holds any more (idle or handed back) waits for an Owner', async () => {
      const freed = planned({
        planClosedStamp: null,
        planClaim: null,
        planClaimSet: true,
      });
      const { service } = build([freed], { roles: { [OWNER]: 'owner' } });
      const [row] = await needsYou(service, OWNER);
      expect(row.whyHere).toMatchObject({
        kind: 'decision',
        decision: 'continuePlanning',
      });
    });

    it('a builder whose work a decline stopped sees it, though the idea is not pursued', async () => {
      const declined = item(
        1,
        { builderSessionId: 's1' },
        { ...planSession('s1'), reviewState: 'declined' },
      );
      const { service } = build([declined], {
        roles: { [BUILDER]: 'builder' },
        notices: [
          {
            itemId: ITEM,
            kind: 'declined',
            createdAt: ago(1),
            byUserId: null,
            toBuilder: 'true',
          },
        ],
      });
      const [row] = await needsYou(service, BUILDER);
      expect(row.whyHere).toMatchObject({
        kind: 'alert',
        alert: 'workStopped',
      });
    });

    it('the former plan holder is told an Owner took over, by name', async () => {
      const { service } = build(
        [planned({ planClosedStamp: null, planClaim: { userId: OWNER } })],
        {
          roles: { [OWNER]: 'owner' },
          notices: [
            {
              itemId: ITEM,
              kind: 'activity',
              createdAt: ago(1),
              byUserId: String(OWNER),
              sourceKind: 'plan_taken_over',
            },
          ],
        },
      );
      const [row] = await needsYou(service, ME);
      expect(row.whyHere).toMatchObject({
        kind: 'alert',
        alert: 'planTakenOver',
        by: { id: OWNER },
      });
    });

    it('a turn the planning agent did not run waits for whoever sent it (US-24)', async () => {
      const { service } = build(
        [planned({ planClosedStamp: null, planClaim: { userId: ME } })],
        {
          notices: [
            {
              itemId: ITEM,
              kind: 'activity',
              createdAt: ago(1),
              byUserId: null,
              sourceKind: 'turn_not_run',
            },
          ],
        },
      );
      const [row] = await needsYou(service, ME);
      expect(row.whyHere).toMatchObject({
        kind: 'alert',
        alert: 'agentStopped',
      });
    });

    it('needsYou() returns the same rows, oldest wait first', async () => {
      const { service } = build(
        [
          planned(),
          item(
            2,
            { builderSessionId: 's2' },
            {
              ...planSession('s2'),
              id: '00000000-0000-0000-0000-000000000002',
              reviewState: 'pending',
            },
          ),
        ],
        { roles: { [OWNER]: 'owner' } },
      );
      const rows = await service.needsYou(OWNER);
      expect(rows.map((r) => r.whyHere?.kind)).toEqual(
        expect.arrayContaining(['decision', 'awaitingReview']),
      );
      expect(rows).toHaveLength(2);
    });
  });

  describe('outcomeDueSince (US-40)', () => {
    it('is the oldest check still owed, or null', () => {
      const now = Date.parse('2026-11-28T00:00:00Z');
      const d1 = '2026-11-01T00:00:00.000Z';
      const d2 = '2026-11-20T00:00:00.000Z';
      const future = '2026-12-20T00:00:00.000Z';
      expect(outcomeDueSince(null, now)).toBeNull();
      expect(
        outcomeDueSince({ reviews: { dueDates: [d2, d1], done: 0 } }, now),
      ).toBe(d1);
      expect(
        outcomeDueSince({ reviews: { dueDates: [d1, d2], done: 1 } }, now),
      ).toBe(d2);
      expect(
        outcomeDueSince({ reviews: { dueDates: [d1], done: 1 } }, now),
      ).toBeNull();
      expect(
        outcomeDueSince({ reviews: { dueDates: [future], done: 0 } }, now),
      ).toBeNull();
    });
  });

  describe('agent-filed ideas (US-51)', () => {
    const fromAgent = (n: number, source: string) =>
      item(n, { createdBy: ME, acceptedBy: ME, source });

    it('shows the PM Agent as author, names the accepter apart, and leaves them out of "Submitted by me"', async () => {
      const { service } = build([
        fromAgent(1, 'pm_agent'),
        item(2, { createdBy: ME, source: 'staff' }),
      ]);
      const list = (await service.list(
        ME,
        parseItemQuery({ view: 'all' }),
      )) as {
        rows: {
          code: string;
          source: string;
          author: { name: string };
          acceptedBy?: { id: number };
        }[];
      };
      const pm = list.rows.find((r) => r.code === 'OPP-0001')!;
      expect(pm.source).toBe('pm_agent');
      expect(pm.author.name).toBe('Product Manager Agent');
      expect(pm.acceptedBy?.id).toBe(ME);
      const mine = (await service.list(
        ME,
        parseItemQuery({ view: 'all', wroteByMe: '1' }),
      )) as { rows: { code: string }[] };
      expect(mine.rows.map((r) => r.code)).toEqual(['OPP-0002']);
    });

    it('does not make the accepter its author on the idea page, and filters by source', async () => {
      const { service } = build([
        fromAgent(1, 'pm_agent'),
        fromAgent(3, 'debrief'),
        item(2),
      ]);
      const detail = await service.detail(ME, 'OPP-0001');
      expect(detail.author.name).toBe('Product Manager Agent');
      // Its history says the agent submitted it, not "Someone" or the accepter (US-51).
      expect(detail.timeline[0]).toMatchObject({
        kind: 'submitted',
        actor: { name: 'Product Manager Agent' },
      });
      // The accepter gets exactly what a non-author gets on an ordinary idea at the same stage.
      const plain = await service.detail(ME, 'OPP-0002');
      expect(detail.can).toEqual(plain.can);
      const debrief = (await service.detail(ME, 'OPP-0003')) as {
        author: { name: string };
      };
      expect(debrief.author.name).toBe('Debrief agent');
      const codes = async (source: string) =>
        (
          (await service.list(ME, parseItemQuery({ view: 'all', source }))) as {
            rows: { code: string }[];
          }
        ).rows.map((r) => r.code);
      expect(await codes('pm_agent')).toEqual(['OPP-0001']);
      expect(await codes('debrief,pm_agent')).toEqual(
        expect.arrayContaining(['OPP-0001', 'OPP-0003']),
      );
    });
  });

  it('marks a row unread only when something happened since it was opened', async () => {
    const seenThenChanged = item(
      1,
      { updatedAt: ago(1) },
      { lastSeenAt: ago(2) },
    );
    const seen = item(2, { updatedAt: ago(5) }, { lastSeenAt: ago(2) });
    const neverOpened = item(3);
    const { service } = build([seenThenChanged, seen, neverOpened]);
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'all' }),
    )) as {
      rows: { code: string; unread: boolean }[];
    };
    expect(
      Object.fromEntries(result.rows.map((r) => [r.code, r.unread])),
    ).toEqual({ 'OPP-0001': true, 'OPP-0002': false, 'OPP-0003': false });
  });

  it('names people with their role, never a bare id', async () => {
    const { service } = build([
      item(
        1,
        { builderSessionId: 's1' },
        planSession('s1', {
          leadUserId: 2,
          sessionPlanStage: 'prd',
        }),
      ),
    ]);
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'all' }),
    )) as {
      rows: { author: unknown; lead: unknown }[];
    };
    expect(result.rows[0].author).toEqual({
      id: 1,
      name: 'Person 1',
      role: 'builder',
      relation: 'author',
      // Released ideas they filed (§4.14), counted once for the page.
      ideasShipped: 3,
    });
    expect(result.rows[0].lead).toMatchObject({
      id: 2,
      relation: 'lead',
      ideasShipped: 0,
    });
  });

  it('gives every card its score, when it was created, and its pending hand-over or claim', async () => {
    const created = ago(30);
    const fixtures = [
      item(1, { compositeScore: 41.6, createdAt: created }),
      item(2, { compositeScore: null, queueRank: null }),
    ];
    const { service, dataSource } = build(fixtures);
    const fallback = dataSource.query.getMockImplementation()!;
    dataSource.query.mockImplementation(async (sql: string) =>
      sql.includes('FROM "roadmap_transfers"')
        ? [
            {
              id: '11111111-1111-1111-1111-111111111111',
              subject: 'card',
              opportunityId: fixtures[0].base.id,
              sessionId: null,
              code: 'OPP-0001',
              kind: 'claim',
              fromUserId: null,
              toUserId: ME,
              requestedBy: ME,
              recipientId: 2,
              status: 'pending',
              createdAt: created,
              decidedAt: null,
              decidedBy: null,
            },
          ]
        : fallback(sql),
    );
    const result = (await service.list(
      ME,
      parseItemQuery({ view: 'all' }),
    )) as {
      rows: {
        code: string;
        score: number | null;
        createdAt: string;
        pendingTransfer?: Record<string, unknown>;
      }[];
    };
    const [one, two] = result.rows;
    expect(one.code).toBe('OPP-0001');
    expect(one.score).toBe(42);
    expect(one.createdAt).toBe(created);
    expect(one.pendingTransfer).toMatchObject({
      code: 'OPP-0001',
      kind: 'claim',
      status: 'pending',
      requestedBy: { id: ME },
      recipient: { id: 2, name: 'Person 2' },
    });
    expect(two.score).toBeNull();
    expect(two.pendingTransfer).toBeUndefined();
    // One query loads the pending transfers of every row.
    expect(
      dataSource.query.mock.calls.filter(([sql]: [string]) =>
        sql.includes('FROM "roadmap_transfers"'),
      ),
    ).toHaveLength(1);
  });
});

describe('RoadmapItemReadService.detail', () => {
  const planned = () =>
    item(
      1,
      { builderSessionId: 's1' },
      planSession('s1', { leadUserId: 2, sessionPlanStage: 'design' }),
    );

  it('returns the whole page for the Idea role: PRD, design, spend, can{}', async () => {
    const { service } = build([planned()]);
    const detail = await service.detail(ME, 'OPP-0001');
    expect(detail).toMatchObject({
      code: 'OPP-0001',
      title: 'Idea 1',
      shownStage: 'planning',
      sessionId: 's1',
      prd: { readinessPct: 70, versionNumber: 3 },
      design: { state: 'awaitingApproval' },
      spend: { spentUsd: 6.5, ceilingUsd: 100 },
      summary: { problem: 'Why it matters 1' },
      reviewState: 'accepted',
      watchLevel: 'none',
    });
    expect(detail.can).toMatchObject({
      // It has a builder, so its votes are locked (they lock once it leaves To do).
      vote: false,
      answer: true,
      approveDesign: false,
      editTitle: false,
      editLead: false,
    });
    expect(detail.people.map((p) => p.relation)).toEqual([
      'author',
      'lead',
      'owner',
    ]);
  });

  it('shows no star anywhere, even when the stored row still says an Owner starred it (removed 2026-12-03)', async () => {
    const starred = () =>
      item(1, { directorStarred: true }, { starredByUserId: 2 });
    const { service } = build([starred()]);

    const detail = await service.detail(ME, 'OPP-0001');
    expect(detail).not.toHaveProperty('starred');
    expect(detail).not.toHaveProperty('starredBy');
    expect(
      (detail.summary as { whyRanks: object }).whyRanks,
    ).not.toHaveProperty('starred');
    expect(detail.can).not.toHaveProperty('star');
    // The starrer is no longer looked up and named on the page.
    expect(detail.people.map((p) => p.id)).not.toContain(2);

    const listed = (await build([starred()]).service.list(
      ME,
      parseItemQuery({ view: 'all' }),
    )) as { rows: object[] };
    expect(listed.rows[0]).not.toHaveProperty('starred');
    expect(listed.rows[0]).not.toHaveProperty('starredBy');
  });

  it('gives the assigned builder the design approval, but no edits: only an Owner edits a submitted idea', async () => {
    const { service } = build([planned()], { roles: { [ME]: 'builder' } });
    const fixtures = [
      item(
        1,
        { builderSessionId: 's1' },
        planSession('s1', { leadUserId: ME, sessionPlanStage: 'design' }),
      ),
    ];
    const lead = build(fixtures, { roles: { [ME]: 'builder' } });
    const detail = await lead.service.detail(ME, 'OPP-0001');
    expect(detail.can).toMatchObject({
      approveDesign: true,
      editTitle: false,
      editSummary: false,
      editLead: false,
      editMonth: false,
    });
    expect((await service.detail(ME, 'OPP-0001')).can.editTitle).toBe(false);
  });

  it('gives one history: where it started and every milestone, oldest first', async () => {
    const fixtures = [
      item(
        1,
        { builderSessionId: 's1' },
        planSession('s1', { leadUserId: 9, sessionPlanStage: 'building' }),
      ),
    ];
    const { service } = build(fixtures, {
      origin: {
        createdAt: '2026-11-01T09:00:00Z',
        createdBy: 1,
        captureMode: 'voice',
        draftText: 'Learners lose their place after a break',
      },
      events: [
        {
          kind: 'lead_assigned',
          actorUserId: 2,
          detail: { from: 3, to: 9 },
          at: '2026-11-05T10:00:00Z',
        },
        {
          kind: 'filed',
          actorUserId: 1,
          detail: null,
          at: '2026-11-02T09:00:00Z',
        },
        // A session made later for comments: not the submission, so not shown.
        {
          kind: 'filed',
          actorUserId: 9,
          detail: { by: 'conversation' },
          at: '2026-11-03T09:00:00Z',
        },
        {
          kind: 'plan_closed',
          actorUserId: 2,
          detail: null,
          at: '2026-11-04T09:00:00Z',
        },
      ],
    });
    const detail = await service.detail(ME, 'OPP-0001');
    expect(detail.origin).toMatchObject({
      startedAt: '2026-11-01T09:00:00.000Z',
      startedBy: { id: 1 },
      captureMode: 'voice',
      roughIdea: 'Learners lose their place after a break',
    });
    expect(detail.timeline.map((e) => e.kind)).toEqual([
      'submitted',
      'plan_closed',
      'lead_assigned',
    ]);
    expect(detail.timeline[2]).toMatchObject({
      actor: { id: 2 },
      detail: { from: { id: 3 }, to: { id: 9 } },
    });
  });

  it('reads the decision history of an idea with no session, from its own events (US-19)', async () => {
    // Submitted before the fixed review times below. `ago(30)` sorted after them from 5 Dec 2026
    // 10:00 UTC on, when 30 days back passed 5 Nov 10:00.
    const { service, dataSource } = build(
      [item(1, { createdBy: 1, createdAt: '2026-11-01T09:00:00.000Z' })],
      {
        events: [
          {
            kind: 'reviewed',
            actorUserId: 2,
            detail: { decision: 'decline' },
            at: '2026-11-05T10:00:00Z',
          },
          {
            kind: 'reviewed',
            actorUserId: 2,
            detail: { decision: 'undo', to: 'pending' },
            at: '2026-11-05T10:00:05Z',
          },
        ],
      },
    );
    const detail = await service.detail(ME, 'OPP-0001');
    expect(detail.timeline.map((e) => e.kind)).toEqual([
      'submitted',
      'reviewed',
      'reviewed',
    ]);
    const [, params] = (dataSource.query as jest.Mock).mock.calls.find(
      ([sql]: [string]) => sql.includes('FROM "plan_events"'),
    );
    expect(params[0]).toBeNull();
    expect(typeof params[1]).toBe('string');
  });

  it('offers an Owner Reopen on a declined idea, and the author New idea only (US-15)', async () => {
    const declined = (createdBy: number) => [
      item(1, { createdBy }, { reviewState: 'declined', declineReason: 'No' }),
    ];
    const owner = await build(declined(ME), {
      roles: { [ME]: 'owner' },
    }).service.detail(ME, 'OPP-0001');
    expect(owner.can.reopen).toBe(true);
    const author = await build(declined(ME)).service.detail(ME, 'OPP-0001');
    expect(author.can.reopen).toBe(false);
    expect(author.declineReason).toBe('No');
  });

  it('shows a Viewer the board facts only (D2)', async () => {
    const { service } = build([planned()], { roles: { [ME]: 'viewer' } });
    const detail = await service.detail(ME, 'OPP-0001');
    expect(detail.sessionId).toBeUndefined();
    expect(detail.prd).toBeUndefined();
    expect(detail.design).toBeUndefined();
    expect(detail.spend).toBeUndefined();
    expect(detail.runs).toEqual([]);
    expect(detail.can.answer).toBe(false);
  });

  it('shows a decline reason to the author and Owners only', async () => {
    const declined = (createdBy: number) => [
      item(
        1,
        { createdBy },
        {
          reviewState: 'declined',
          declineReason: 'Overlaps OPP-0212',
        },
      ),
    ];
    const other = await build(declined(1)).service.detail(ME, 'OPP-0001');
    expect(other.shownStage).toBe('declined');
    expect(other.declineReason).toBeUndefined();
    const author = await build(declined(ME)).service.detail(ME, 'OPP-0001');
    expect(author.declineReason).toBe('Overlaps OPP-0212');
    const owner = await build(declined(1), {
      roles: { [ME]: 'owner' },
    }).service.detail(ME, 'OPP-0001');
    expect(owner.declineReason).toBe('Overlaps OPP-0212');
  });

  it('is 404 for a bug report', async () => {
    const { service } = build([item(1, { type: 'bug' })]);
    await expect(service.detail(ME, 'OPP-0001')).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('RoadmapItemReadService.search', () => {
  it('finds by code and title, exact code first', async () => {
    const { service } = build([
      item(12, { description: 'Mentions 7 learners' }),
      item(7),
    ]);
    const result = await service.search(ME, '7');
    expect(result.items.map((r) => r.code)).toEqual(['OPP-0007', 'OPP-0012']);
    expect(result.recent).toEqual([]);
  });

  it('returns the caller’s recent ideas when q is empty: opened, then their own', async () => {
    const fixtures = [item(1), item(2, { createdBy: ME }), item(3)];
    const { service } = build(fixtures, {
      reads: [{ itemId: fixtures[2].base.id as string }],
    });
    const result = await service.search(ME, '');
    expect(result.items).toEqual([]);
    expect(result.recent.map((r) => r.code)).toEqual(['OPP-0003', 'OPP-0002']);
  });
});

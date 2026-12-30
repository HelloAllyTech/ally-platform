import {
  ConflictException,
  ForbiddenException,
  HttpException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  PlanEventKind,
  RoadmapNotificationKind,
} from 'src/product-planning/enum/product-planning.enum';
import { RoadmapReviewService } from '../roadmap-review.service';
import {
  HeldDecisionNotice,
  RoadmapHeldNoticeService,
} from '../roadmap-held-notice.service';
import { REVIEW_NOTICE_DELAY_MS } from '../roadmap-review.util';
import { PLAN_TAKEN_OVER } from '../../item/roadmap-item-read.service';

const OWNER = 1;
const BUILDER = 2;
const AUTHOR = 3;

function build(
  opts: {
    roles?: Record<number, string>;
    stage?: string;
    can?: Record<string, boolean>;
    lead?: number | null;
    /** The idea has no plan session yet (filed outside the guided interview). */
    noSession?: boolean;
    /** The latest decline event's detail, as `declinedFrom` reads it. */
    declined?: Record<string, unknown> | null;
    /** A Builder run in flight on the idea's session. */
    runInFlight?: boolean;
  } = {},
) {
  const roles = opts.roles ?? { [OWNER]: 'owner', [BUILDER]: 'builder' };
  const items: Record<string, any> = {};
  const detail = (code: string) =>
    (items[code] ??= {
      code,
      shownStage: opts.stage ?? 'submitted',
      can: {
        review: true,
        decline: true,
        pickLead: true,
        ...(opts.can ?? {}),
      },
    });
  const txQueries: [string, any[]][] = [];
  const manager = {
    query: jest.fn(async (sql: string, params: any[]): Promise<any> => {
      txQueries.push([sql, params]);
      if (sql.includes('RETURNING id')) return [[{ id: params[0] }], 1];
      return [];
    }),
  };
  // What a re-read of the item finds when a held notice fires.
  const db: { state: string } = { state: 'pending' };
  const deps = {
    dataSource: {
      query: jest.fn(async (sql: string): Promise<any> => {
        if (
          sql.includes('"createdBy"') &&
          sql.includes('FROM "roadmap_opportunities"')
        )
          return [{ reviewState: 'pending', createdBy: AUTHOR }];
        if (sql.startsWith('UPDATE "roadmap_opportunities"'))
          return [[{ id: 'id' }], 1];
        // Taking the plan interview's holder (claimPlan) wins when nobody holds it.
        if (sql.includes(`'planClaim'`)) return [[{ id: 's' }], 1];
        if (sql.includes('SELECT description'))
          return [{ description: 'Tell me why I am blocked.\nMore.' }];
        if (sql.startsWith('SELECT "reviewState"'))
          return [{ reviewState: db.state }];
        if (sql.includes('FROM "plan_events"'))
          return opts.declined ? [{ detail: opts.declined }] : [];
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(manager)),
    },
    config: { jwt: { accessToken: { secret: 'secret' } } },
    settings: { getRoadmapV2: jest.fn(async () => ({ inProgressLimit: 3 })) },
    roles: {
      roleOf: jest.fn(async (id: number) => roles[id] ?? 'idea'),
      owners: jest.fn(async () => [OWNER]),
      leadCandidates: jest.fn(async () => [BUILDER]),
    },
    lookup: {
      get: jest.fn(async (code: string) => ({
        id: `id-${code}`,
        code,
        createdBy: AUTHOR,
        builderSessionId: opts.noSession ? null : `s-${code}`,
      })),
    },
    reader: {
      detail: jest.fn(async (_u: number, code: string) => detail(code)),
      rowsFor: jest.fn(async (_u: number, ids: string[]) =>
        ids.map((id) => ({ code: id })),
      ),
    },
    similarIdeas: { similarTo: jest.fn() },
    store: {
      find: jest.fn(async (id: string) => ({
        id,
        leadUserId: opts.lead ?? null,
        plan: {},
      })),
      update: jest.fn(),
      patchPlan: jest.fn(),
      repository: { update: jest.fn() },
      // The idea's linked session (plan or older Builder interview): same rows here.
      findLinked: jest.fn(
        async (id: string): Promise<unknown> =>
          (deps.store.find as jest.Mock)(id),
      ),
    },
    stage: { sync: jest.fn() },
    events: { record: jest.fn() },
    inbox: { deliver: jest.fn() },
    broadcast: { emit: jest.fn() },
    builderSessions: {
      createSession: jest.fn(async () => ({ id: 'new-session' })),
      stopActiveRun: jest.fn(async () => !!opts.runInFlight),
    },
    ideaNotices: {
      planningStarted: jest.fn(async () => undefined),
      planClosed: jest.fn(async () => undefined),
    },
    planTurns: { queueOpeningTurn: jest.fn() },
    closeReadiness: {
      checkClose: jest.fn(
        async (): Promise<{ reason: string; blockers: string[] } | null> =>
          null,
      ),
    },
    planHandoff: { attachAtStart: jest.fn(async () => true) },
    // The durable held-notice store (US-42), its sweep stood in for by a test timer: the real
    // service's delivery runs once the delay passes, unless the row was cancelled.
    heldNotices: {} as Record<string, jest.Mock>,
  };
  const real = new RoadmapHeldNoticeService(
    deps.dataSource as never,
    deps.inbox as never,
  );
  const rows = new Map<string, NodeJS.Timeout>();
  const cancel = (ids: string[]) =>
    ids.forEach((id) => {
      clearTimeout(rows.get(id));
      rows.delete(id);
    });
  deps.heldNotices = {
    hold: jest.fn(async (notice: HeldDecisionNotice) => {
      cancel([notice.itemId]);
      rows.set(
        notice.itemId,
        setTimeout(() => {
          rows.delete(notice.itemId);
          void real.deliver(notice);
        }, REVIEW_NOTICE_DELAY_MS),
      );
      return true;
    }),
    cancel: jest.fn(async (ids: string[]) => cancel(ids)),
  };
  const service = new RoadmapReviewService(
    ...(Object.values(deps) as unknown as ConstructorParameters<
      typeof RoadmapReviewService
    >),
  );
  return { service, deps, txQueries, manager, db };
}

describe('RoadmapReviewService', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('only an Owner reviews', async () => {
    const { service } = build({ roles: { [OWNER]: 'builder' } });
    await expect(
      service.review(OWNER, { code: 'OPP-0001', decision: 'accept' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('decline needs a one-line reason, kept out of the event, and its notice shares it with watchers', async () => {
    const { service, deps, db } = build();
    db.state = 'declined';
    await expect(
      service.review(OWNER, { code: 'OPP-0001', decision: 'decline' }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    await service.review(OWNER, {
      code: 'OPP-0001',
      decision: 'decline',
      reason: 'Overlaps OPP-0212; add your case there',
    });
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: PlanEventKind.REVIEWED,
        opportunityId: 'id-OPP-0001',
        detail: {
          decision: 'decline',
          restore: { reviewState: 'pending', leadUserId: null },
        },
      }),
    );
    expect(JSON.stringify(deps.events.record.mock.calls)).not.toContain(
      'Overlaps OPP-0212',
    );
    // Held while the undo window is open.
    expect(deps.inbox.deliver).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS);
    expect(deps.inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: RoadmapNotificationKind.DECLINED,
        payload: expect.objectContaining({
          reason: 'Overlaps OPP-0212; add your case there',
        }),
        // Watchers receive the reason too (owner decision 2026-11-28).
        sharedKeys: ['reason'],
      }),
    );
  });

  describe('accepted and declined notices wait out the undo window', () => {
    const noticeKinds = (deps: any) =>
      deps.inbox.deliver.mock.calls.map(([e]: any[]) => e.kind);

    it('sends one accepted notice after the window, and only then', async () => {
      const { service, deps, db } = build();
      db.state = 'accepted';
      await service.review(OWNER, { code: 'OPP-0001', decision: 'accept' });
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS - 1);
      expect(noticeKinds(deps)).not.toContain(RoadmapNotificationKind.ACCEPTED);
      await jest.advanceTimersByTimeAsync(1);
      expect(noticeKinds(deps)).toEqual([RoadmapNotificationKind.ACCEPTED]);
    });

    it('sends nothing when the decision is undone inside the window', async () => {
      const { service, deps, manager } = build();
      const { undoToken } = await service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'accept',
      });
      manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT "reviewState"'))
          return [{ reviewState: 'accepted' }];
        if (sql.includes('SELECT "leadUserId"')) return [{ leadUserId: null }];
        return [];
      });
      await service.undo(OWNER, undoToken);
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS * 2);
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });

    it('sends nothing when the idea is no longer in the decided state', async () => {
      const { service, deps, db } = build();
      db.state = 'pending'; // undone elsewhere
      await service.review(OWNER, { code: 'OPP-0001', decision: 'accept' });
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS);
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });
  });

  it('never assigns a builder at review: the plan comes first (lifecycle 2026-11-18)', async () => {
    const { service, deps, txQueries } = build();
    await expect(
      service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'accept',
        leadUserId: BUILDER,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(
      txQueries.some(([sql]) => sql.includes('UPDATE "builder_sessions"')),
    ).toBe(false);
    expect(deps.events.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.LEAD_ASSIGNED }),
    );
  });

  it('declines an idea already being planned or built, but not a released one', async () => {
    const planning = build({ stage: 'planning', can: { review: false } });
    await planning.service.review(OWNER, {
      code: 'OPP-0001',
      decision: 'decline',
      reason: 'Folded into the re-entry work.',
    });
    expect(
      planning.txQueries.some(
        ([sql, p]) =>
          sql.includes('UPDATE "roadmap_opportunities"') && p[1] === 'declined',
      ),
    ).toBe(true);

    const shipped = build({
      stage: 'shipped',
      can: { review: false, decline: false },
    });
    await expect(
      shipped.service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'decline',
        reason: 'Too late.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  describe('declining stops work and tells the builder (US-18)', () => {
    it('takes the builder off, stops the run, and tells the builder why, apart from everyone else', async () => {
      const { service, deps, txQueries, db } = build({
        stage: 'building',
        lead: BUILDER,
        runInFlight: true,
        can: { review: false },
      });
      db.state = 'declined';
      await service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'decline',
        reason: 'Folded into the re-entry work.',
      });
      // The builder comes off in the same transaction as the decline, and is recorded.
      expect(
        txQueries.some(
          ([sql, p]) =>
            sql.includes('UPDATE "builder_sessions"') && p[1] === null,
        ),
      ).toBe(true);
      expect(deps.builderSessions.stopActiveRun).toHaveBeenCalledWith(
        's-OPP-0001',
        OWNER,
      );
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: {
            decision: 'decline',
            restore: { reviewState: 'pending', leadUserId: BUILDER },
            runStopped: true,
          },
        }),
      );
      // A builder taken off is not a new assignment.
      expect(deps.events.record).not.toHaveBeenCalledWith(
        expect.objectContaining({ kind: PlanEventKind.LEAD_ASSIGNED }),
      );
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS);
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.DECLINED,
          payload: expect.objectContaining({ workStopped: true }),
          excludeRecipientIds: [BUILDER],
        }),
      );
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.DECLINED,
          directRecipientIds: [BUILDER],
          onlyDirect: true,
          payload: {
            code: 'OPP-0001',
            workStopped: true,
            // The builder's own copy waits in their Needs you (US-40).
            toBuilder: true,
            runStopped: true,
            stopReason: 'Folded into the re-entry work.',
          },
        }),
      );
    });

    it('never fails the decline when the run will not stop', async () => {
      const { service, deps } = build({ stage: 'building', lead: BUILDER });
      deps.builderSessions.stopActiveRun.mockRejectedValue(
        new Error('GH down'),
      );
      await expect(
        service.review(OWNER, {
          code: 'OPP-0001',
          decision: 'decline',
          reason: 'Not now.',
        }),
      ).resolves.toBeDefined();
    });

    it('sends one plain notice when nobody was building it', async () => {
      const { service, deps, db } = build();
      db.state = 'declined';
      await service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'decline',
        reason: 'Not now.',
      });
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS);
      expect(deps.inbox.deliver).toHaveBeenCalledTimes(1);
      expect(deps.inbox.deliver.mock.calls[0][0].payload).not.toHaveProperty(
        'workStopped',
      );
    });
  });

  describe('reopen puts back what the decline replaced (US-15)', () => {
    it('restores the review state and the builder from the decline event', async () => {
      const { service, txQueries, deps } = build({
        stage: 'declined',
        can: { reopen: true },
        declined: {
          decision: 'decline',
          restore: { reviewState: 'accepted', leadUserId: BUILDER },
        },
      });
      await service.review(OWNER, { code: 'OPP-0001', decision: 'reopen' });
      expect(
        txQueries.some(
          ([sql, p]) =>
            sql.includes('UPDATE "roadmap_opportunities"') &&
            p[1] === 'accepted',
        ),
      ).toBe(true);
      expect(
        txQueries.some(
          ([sql, p]) =>
            sql.includes('UPDATE "builder_sessions"') && p[1] === BUILDER,
        ),
      ).toBe(true);
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.REVIEWED,
          detail: { decision: 'reopen', to: 'accepted' },
        }),
      );
    });

    it('does not put back a builder who lost the Builder role', async () => {
      const { service, txQueries } = build({
        roles: { [OWNER]: 'owner', [BUILDER]: 'idea' },
        stage: 'declined',
        can: { reopen: true },
        declined: {
          decision: 'decline',
          restore: { reviewState: 'accepted', leadUserId: BUILDER },
        },
      });
      await service.review(OWNER, { code: 'OPP-0001', decision: 'reopen' });
      expect(
        txQueries.some(([sql]) => sql.includes('UPDATE "builder_sessions"')),
      ).toBe(false);
    });

    it('reopens an older decline, with nothing recorded, to awaiting review', async () => {
      const { service, txQueries } = build({
        stage: 'declined',
        can: { reopen: true },
      });
      await service.review(OWNER, { code: 'OPP-0001', decision: 'reopen' });
      expect(
        txQueries.some(
          ([sql, p]) =>
            sql.includes('UPDATE "roadmap_opportunities"') &&
            p[1] === 'pending',
        ),
      ).toBe(true);
    });

    it('is refused without the reopen capability', async () => {
      const { service } = build({ stage: 'declined', can: { reopen: false } });
      await expect(
        service.review(OWNER, { code: 'OPP-0001', decision: 'reopen' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  it('undoes a decline of an idea that was being planned (US-15)', async () => {
    const { service, manager } = build({ stage: 'planning', lead: BUILDER });
    const { undoToken } = await service.review(OWNER, {
      code: 'OPP-0001',
      decision: 'decline',
      reason: 'Wrong click.',
    });
    manager.query.mockImplementation(
      async (sql: string, params: any[]): Promise<any> => {
        if (sql.includes('SELECT "reviewState"'))
          return [{ reviewState: 'declined' }];
        if (sql.includes('SELECT "leadUserId"'))
          return [{ leadUserId: null, planningStarted: 'true' }];
        if (sql.includes('RETURNING id')) return [[{ id: params[0] }], 1];
        return [];
      },
    );
    await expect(service.undo(OWNER, undoToken)).resolves.toBeDefined();
    // The builder the decline took off comes back.
    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE "builder_sessions"'),
      ['s-OPP-0001', BUILDER, OWNER],
    );
  });

  describe('decision history on an idea with no session (US-19)', () => {
    it('stores the decision and its undo against the idea', async () => {
      const { service, deps, manager } = build({ noSession: true });
      const { undoToken } = await service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'decline',
        reason: 'Not now.',
      });
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          sessionId: null,
          opportunityId: 'id-OPP-0001',
          kind: PlanEventKind.REVIEWED,
        }),
      );
      manager.query.mockImplementation(async (sql: string) =>
        sql.includes('SELECT "reviewState"')
          ? [{ reviewState: 'declined' }]
          : [],
      );
      await service.undo(OWNER, undoToken);
      expect(deps.events.record).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sessionId: null,
          opportunityId: 'id-OPP-0001',
          detail: { decision: 'undo', to: 'pending' },
        }),
      );
      expect(deps.builderSessions.stopActiveRun).not.toHaveBeenCalled();
    });
  });

  describe('picking a lead on an idea with no plan session', () => {
    it('creates the session, links it to the idea and assigns the lead', async () => {
      const { service, deps } = build({ noSession: true, stage: 'accepted' });
      await service.lead(OWNER, 'OPP-0001', {
        action: 'assign',
        leadUserId: BUILDER,
      });
      // Owned by the author, titled from the idea's first line.
      expect(deps.builderSessions.createSession).toHaveBeenCalledWith(AUTHOR, {
        title: 'Tell me why I am blocked.',
      });
      expect(deps.store.repository.update).toHaveBeenCalledWith(
        { id: 'new-session' },
        expect.objectContaining({ kind: 'plan', visibility: 'shared' }),
      );
      expect(deps.dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining('"builderSessionId" IS NULL'),
        ['id-OPP-0001', 'new-session', OWNER],
      );
      expect(deps.store.update).toHaveBeenCalledWith(
        'new-session',
        expect.objectContaining({ leadUserId: BUILDER }),
      );
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({ kind: PlanEventKind.LEAD_ASSIGNED }),
      );
      // A person wrote it: the plan's author is them.
      expect(deps.store.patchPlan).toHaveBeenCalledWith(
        'new-session',
        expect.objectContaining({ authorUserId: AUTHOR }),
      );
    });

    it('a PM Agent idea gets a plan with no human author, not the accepting admin', async () => {
      const { service, deps } = build({ noSession: true, stage: 'accepted' });
      const base = deps.dataSource.query.getMockImplementation()!;
      deps.dataSource.query.mockImplementation(async (sql: string) =>
        sql.includes('SELECT description')
          ? [{ description: 'From the agent.', source: 'pm_agent' }]
          : base(sql),
      );
      await service.lead(OWNER, 'OPP-0001', {
        action: 'assign',
        leadUserId: BUILDER,
      });
      expect(deps.store.patchPlan).toHaveBeenCalledWith(
        'new-session',
        expect.objectContaining({ authorUserId: null }),
      );
    });

    it('keeps the winner and archives its own session when another Owner got there first', async () => {
      const { service, deps } = build({ noSession: true, stage: 'accepted' });
      deps.dataSource.query.mockImplementation(async (sql: string) => {
        if (sql.startsWith('UPDATE "roadmap_opportunities"')) return [[], 0];
        if (sql.includes('SELECT description')) return [{ description: 'x' }];
        return [];
      });
      deps.lookup.get
        .mockResolvedValueOnce({
          id: 'id-1',
          code: 'OPP-0001',
          createdBy: AUTHOR,
          builderSessionId: null,
        })
        .mockResolvedValue({
          id: 'id-1',
          code: 'OPP-0001',
          createdBy: AUTHOR,
          builderSessionId: 'winner',
        });
      await service.lead(OWNER, 'OPP-0001', {
        action: 'assign',
        leadUserId: BUILDER,
      });
      expect(deps.store.update).toHaveBeenCalledWith(
        'new-session',
        expect.objectContaining({ archivedAt: expect.any(Date) }),
      );
      expect(deps.store.update).toHaveBeenCalledWith(
        'winner',
        expect.objectContaining({ leadUserId: BUILDER }),
      );
    });

    it('does not create a session just to hand an idea back', async () => {
      const { service, deps } = build({ noSession: true, stage: 'accepted' });
      await expect(
        service.lead(BUILDER, 'OPP-0001', { action: 'handBack' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(deps.builderSessions.createSession).not.toHaveBeenCalled();
    });
  });

  it('refuses a lead who is not a Builder or Owner', async () => {
    const { service } = build();
    await expect(
      service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'accept',
        leadUserId: AUTHOR,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('loses cleanly to another Owner reviewing the same idea', async () => {
    const { service, manager } = build();
    manager.query.mockResolvedValueOnce([[], 0]);
    await expect(
      service.review(OWNER, { code: 'OPP-0001', decision: 'accept' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('a batch is all or nothing', async () => {
    const { service, deps } = build();
    deps.reader.detail.mockImplementation(async (_u: number, code: string) => ({
      code,
      shownStage: code === 'OPP-0002' ? 'accepted' : 'submitted',
      can: { review: code !== 'OPP-0002' },
    }));
    const error = await service
      .reviewBatch(OWNER, [
        { code: 'OPP-0001', decision: 'accept' },
        { code: 'OPP-0002', decision: 'accept' },
      ])
      .catch((e) => e);
    expect(error).toBeInstanceOf(HttpException);
    expect(error.getResponse()).toMatchObject({
      code: 'batch_rejected',
      failures: [{ code: 'OPP-0002' }],
    });
    expect(deps.dataSource.transaction).not.toHaveBeenCalled();
  });

  it('one undo token reverses a whole batch, and only for the Owner who did it', async () => {
    const { service, deps, manager } = build();
    const { undoToken } = await service.reviewBatch(OWNER, [
      { code: 'OPP-0001', decision: 'accept' },
      { code: 'OPP-0003', decision: 'decline', reason: 'Too small' },
    ]);
    await expect(service.undo(BUILDER, undoToken)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    manager.query.mockImplementation(async (sql: string, p: any[]) => {
      if (sql.includes('SELECT "reviewState"')) {
        return [
          { reviewState: p[0] === 'id-OPP-0001' ? 'accepted' : 'declined' },
        ];
      }
      if (sql.includes('SELECT "leadUserId"')) return [{ leadUserId: null }];
      return [];
    });
    await service.undo(OWNER, undoToken);
    const restores = manager.query.mock.calls.filter(
      ([sql, p]) =>
        String(sql).startsWith('UPDATE "roadmap_opportunities"') &&
        p[1] === 'pending',
    );
    expect(restores).toHaveLength(2);
    expect(deps.reader.rowsFor).toHaveBeenLastCalledWith(OWNER, [
      'id-OPP-0001',
      'id-OPP-0003',
    ]);
  });

  it('undo refuses once something has moved', async () => {
    const { service, manager } = build();
    const { undoToken } = await service.review(OWNER, {
      code: 'OPP-0001',
      decision: 'accept',
    });
    manager.query.mockImplementation(async (sql: string) =>
      sql.includes('SELECT "reviewState"')
        ? [{ reviewState: 'accepted' }]
        : sql.includes('SELECT "leadUserId"')
          ? [{ leadUserId: null, planningStarted: 'true' }]
          : [],
    );
    const error = await service.undo(OWNER, undoToken).catch((e) => e);
    expect(error.getResponse()).toMatchObject({ code: 'undo_conflict' });
  });

  it('only the lead hands an idea back, and it returns to the Owners', async () => {
    const { service, deps } = build({ lead: BUILDER, stage: 'planning' });
    await expect(
      service.lead(OWNER, 'OPP-0001', { action: 'handBack' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await service.lead(BUILDER, 'OPP-0001', {
      action: 'handBack',
      note: 'No time this month',
    });
    expect(deps.store.update).toHaveBeenCalledWith('s-OPP-0001', {
      leadUserId: null,
      updatedBy: BUILDER,
    });
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.LEAD_HANDED_BACK }),
    );
    expect(deps.inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({ kind: RoadmapNotificationKind.HANDED_BACK }),
    );
  });

  describe('changing and removing the builder (US-29)', () => {
    const OTHER = 9;
    const roles = {
      [OWNER]: 'owner',
      [BUILDER]: 'builder',
      [OTHER]: 'builder',
    };

    it('a new builder starts clean: mode and brief cleared, the old run stopped, the old builder told', async () => {
      const { service, deps } = build({
        roles,
        lead: BUILDER,
        stage: 'building',
        runInFlight: true,
      });
      await service.lead(OWNER, 'OPP-0001', {
        action: 'assign',
        leadUserId: OTHER,
      });
      expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
        buildMode: null,
        externalBuild: null,
      });
      expect(deps.builderSessions.stopActiveRun).toHaveBeenCalledWith(
        's-OPP-0001',
        OWNER,
      );
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.LEAD_ASSIGNED,
          directRecipientIds: [BUILDER],
          onlyDirect: true,
          payload: expect.objectContaining({
            removedUserId: BUILDER,
            leadUserId: OTHER,
            runStopped: true,
          }),
        }),
      );
    });

    it('a first builder clears nothing and tells nobody it was replaced', async () => {
      const { service, deps } = build({ roles, lead: null, stage: 'planning' });
      await service.lead(OWNER, 'OPP-0001', {
        action: 'assign',
        leadUserId: OTHER,
      });
      expect(deps.builderSessions.stopActiveRun).not.toHaveBeenCalled();
      expect(deps.inbox.deliver).not.toHaveBeenCalledWith(
        expect.objectContaining({ onlyDirect: true }),
      );
    });

    it('an Owner removes the builder any time before Released, and the builder is told', async () => {
      const { service, deps } = build({
        roles,
        lead: BUILDER,
        stage: 'building',
        can: { unassignLead: true },
      });
      await service.lead(OWNER, 'OPP-0001', { action: 'handBack' });
      expect(deps.store.update).toHaveBeenCalledWith('s-OPP-0001', {
        leadUserId: null,
        updatedBy: OWNER,
      });
      expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
        buildMode: null,
        externalBuild: null,
      });
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.LEAD_ASSIGNED,
          detail: { from: BUILDER, to: null },
        }),
      );
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          directRecipientIds: [BUILDER],
          onlyDirect: true,
          payload: expect.objectContaining({ removedUserId: BUILDER }),
        }),
      );
      // Not a hand-back: the Owners are not asked to find someone.
      expect(deps.inbox.deliver).not.toHaveBeenCalledWith(
        expect.objectContaining({ kind: RoadmapNotificationKind.HANDED_BACK }),
      );
    });

    it('a builder handing back also leaves no build mode behind', async () => {
      const { service, deps } = build({
        roles,
        lead: BUILDER,
        stage: 'building',
      });
      await service.lead(BUILDER, 'OPP-0001', { action: 'handBack' });
      expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
        buildMode: null,
        externalBuild: null,
      });
      expect(deps.inbox.deliver).not.toHaveBeenCalledWith(
        expect.objectContaining({ directRecipientIds: [BUILDER] }),
      );
    });
  });

  describe('review notices are held durably through the undo window (S2-13)', () => {
    const withHeld = () => {
      const built = build({
        stage: 'declined',
        can: { reopen: true },
        declined: {
          decision: 'decline',
          restore: { reviewState: 'accepted', leadUserId: null },
        },
      });
      const held = {
        hold: jest.fn(async () => true),
        cancel: jest.fn(async () => undefined),
        deliver: jest.fn(async () => undefined),
      };
      (built.service as any).heldNotices = held;
      return { ...built, held };
    };

    it('a reopen is told, as a held notice marked reopened', async () => {
      const { service, held, deps } = withHeld();
      await service.review(OWNER, { code: 'OPP-0001', decision: 'reopen' });
      expect(held.hold).toHaveBeenCalledWith(
        expect.objectContaining({
          itemId: 'id-OPP-0001',
          kind: RoadmapNotificationKind.ACCEPTED,
          expectState: 'accepted',
          reopened: true,
        }),
      );
      // Nothing goes out straight away, and no in-process timer holds it.
      await jest.advanceTimersByTimeAsync(REVIEW_NOTICE_DELAY_MS * 2);
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });

    it('an undo cancels the held row', async () => {
      const { service, held, manager } = withHeld();
      const { undoToken } = await service.review(OWNER, {
        code: 'OPP-0001',
        decision: 'reopen',
      });
      manager.query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT "reviewState"'))
          return [{ reviewState: 'accepted' }];
        if (sql.includes('SELECT "leadUserId"')) return [{ leadUserId: null }];
        return [];
      });
      held.cancel.mockClear();
      await service.undo(OWNER, undoToken);
      expect(held.cancel).toHaveBeenCalledWith(['id-OPP-0001']);
    });
  });

  it('suggests the lead with free slots and history, deterministically', async () => {
    const { service, deps } = build();
    deps.dataSource.query.mockImplementation(async (sql: string) => {
      if (sql.includes('GROUP BY "leadUserId"'))
        return [{ leadUserId: BUILDER, n: 1 }];
      if (sql.includes('JOIN "item_releases"'))
        return [{ leadUserId: BUILDER, app: 'admin', n: 4 }];
      if (sql.includes('FROM "users"')) return [{ id: BUILDER, name: 'Priya' }];
      return [];
    });
    const result = await service.leadSuggestions(OWNER, 'OPP-0001');
    expect(result.suggestedUserId).toBe(BUILDER);
    expect(result.candidates[0]).toMatchObject({
      user: { id: BUILDER, name: 'Priya' },
      freeSlots: 2,
      limit: 3,
      matchingIdeas: 4,
      appsTouched: ['admin'],
    });
  });

  it('Start planning: an Owner expands it into a plan and assigns nobody', async () => {
    const { service, deps } = build({
      stage: 'accepted',
      can: { startPlanning: true },
    });
    await service.startPlanning(OWNER, 'OPP-0001');
    expect(deps.store.update).not.toHaveBeenCalledWith(
      's-OPP-0001',
      expect.objectContaining({ leadUserId: expect.anything() }),
    );
    expect(deps.store.patchPlan).toHaveBeenCalledWith(
      's-OPP-0001',
      expect.objectContaining({
        planningStarted: true,
        planningStartedBy: OWNER,
      }),
    );
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.PLANNING_STARTED }),
    );

    const refused = build({ stage: 'accepted', can: { startPlanning: false } });
    await expect(
      refused.service.startPlanning(AUTHOR, 'OPP-0001'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('Start planning queues the opening turn as its last step', async () => {
    const { service, deps } = build({
      stage: 'accepted',
      can: { startPlanning: true },
    });
    const order: string[] = [];
    deps.stage.sync.mockImplementation(async () => {
      order.push('sync');
    });
    deps.broadcast.emit.mockImplementation(() => {
      order.push('emit');
    });
    deps.planTurns.queueOpeningTurn.mockImplementation(() => {
      order.push('turn');
    });
    (deps.reader.detail as jest.Mock).mockImplementation(
      async (_u: number, code: string) => ({
        code,
        title: 'Streak reminders',
        shownStage: 'accepted',
        can: { startPlanning: true },
      }),
    );
    await service.startPlanning(OWNER, 'OPP-0001');
    expect(deps.planTurns.queueOpeningTurn).toHaveBeenCalledWith(
      's-OPP-0001',
      OWNER,
      'OPP-0001',
      'Streak reminders',
    );
    expect(order).toEqual(['sync', 'emit', 'turn']);
  });

  it('Start planning pressed again queues no second opening turn', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { startPlanning: false },
    });
    deps.store.find.mockImplementation(async (id: string) => ({
      id,
      leadUserId: null,
      plan: { planningStarted: true },
    }));
    // US-13: never a silent success when nothing changed.
    await expect(
      service.startPlanning(OWNER, 'OPP-0001'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'planning_already_started' }),
    });
    expect(deps.planTurns.queueOpeningTurn).not.toHaveBeenCalled();
    expect(deps.store.patchPlan).not.toHaveBeenCalled();
  });

  describe('an idea whose author started planning while it awaited review (US-13)', () => {
    const stranded = () => {
      const built = build({ stage: 'submitted', can: { startPlanning: true } });
      built.deps.store.find.mockImplementation(async (id: string) => ({
        id,
        leadUserId: null,
        plan: { planningStarted: true, planClaim: { userId: AUTHOR } },
      }));
      return built;
    };

    it("the Owner's Start planning accepts it, keeps the author's interview and queues no turn", async () => {
      const { service, deps } = stranded();
      await service.startPlanning(OWNER, 'OPP-0001');
      expect(deps.dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(`"reviewState" = 'accepted'`),
        ['id-OPP-0001', OWNER],
      );
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.REVIEWED,
          detail: { decision: 'accept', via: 'start_planning' },
        }),
      );
      expect(deps.store.patchPlan).not.toHaveBeenCalled();
      expect(deps.planTurns.queueOpeningTurn).not.toHaveBeenCalled();
      expect(deps.ideaNotices.planningStarted).toHaveBeenCalledWith(
        expect.objectContaining({ acceptedNow: true }),
      );
    });

    it('loses cleanly to another Owner who accepted it a moment ago', async () => {
      const { service, deps } = stranded();
      deps.dataSource.query.mockImplementation(async () => []);
      await expect(service.startPlanning(OWNER, 'OPP-0001')).rejects.toThrow(
        ConflictException,
      );
      expect(deps.events.record).not.toHaveBeenCalled();
    });
  });

  it('Close plan with open blockers stores the reason and the blockers', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { closePlan: true },
    });
    deps.closeReadiness.checkClose.mockImplementation(async () => ({
      reason: 'Shipping the spike to learn',
      blockers: ['Approve the technical design.'],
    }));
    await service.setPlanClosed(
      OWNER,
      'OPP-0001',
      true,
      'Shipping the spike to learn',
    );
    expect(deps.closeReadiness.checkClose).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's-OPP-0001' }),
      'Shipping the spike to learn',
    );
    expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
      planClosed: expect.objectContaining({
        byUserId: OWNER,
        notReady: {
          reason: 'Shipping the spike to learn',
          blockers: ['Approve the technical design.'],
        },
      }),
    });
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: PlanEventKind.PLAN_CLOSED,
        detail: { notReady: true, openBlockers: 1 },
      }),
    );
  });

  it('Close plan refused by the gate writes nothing', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { closePlan: true },
    });
    deps.closeReadiness.checkClose.mockImplementation(async () => {
      throw new ConflictException('not ready');
    });
    await expect(
      service.setPlanClosed(OWNER, 'OPP-0001', true),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(deps.store.patchPlan).not.toHaveBeenCalled();
  });

  it('Reopen plan never asks the gate', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { reopenPlan: true },
    });
    await service.setPlanClosed(OWNER, 'OPP-0001', false);
    expect(deps.closeReadiness.checkClose).not.toHaveBeenCalled();
  });

  it('Start planning dates the idea as it stands for the planning agent, and never fails on it', async () => {
    const { service, deps } = build({
      stage: 'accepted',
      can: { startPlanning: true },
    });
    await service.startPlanning(OWNER, 'OPP-0001');
    expect(deps.planHandoff.attachAtStart).toHaveBeenCalledWith(
      OWNER,
      'OPP-0001',
      's-OPP-0001',
    );

    const failing = build({ stage: 'accepted', can: { startPlanning: true } });
    failing.deps.planHandoff.attachAtStart.mockRejectedValue(new Error('db'));
    await expect(
      failing.service.startPlanning(OWNER, 'OPP-0001'),
    ).resolves.toBeDefined();
    expect(failing.deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.PLANNING_STARTED }),
    );
  });

  it('Start planning on a submitted idea accepts it', async () => {
    const { service, deps } = build({
      stage: 'submitted',
      can: { startPlanning: true },
    });
    await service.startPlanning(OWNER, 'OPP-0001');
    expect(deps.dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining(`"reviewState" = 'accepted'`),
      ['id-OPP-0001', OWNER],
    );
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: PlanEventKind.REVIEWED,
        detail: { decision: 'accept', via: 'start_planning' },
      }),
    );
    // The accept is news to the author, voters and watchers (idea-to-plan audit rec 8).
    expect(deps.ideaNotices.planningStarted).toHaveBeenCalledWith({
      actorUserId: OWNER,
      itemId: 'id-OPP-0001',
      code: 'OPP-0001',
      sessionId: 's-OPP-0001',
      acceptedNow: true,
    });
  });

  describe('an Owner takes over an idle plan (US-27)', () => {
    it('moves the claim to the Owner and records it with who held it', async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { takeOverPlanning: true },
      });
      (deps.reader.detail as jest.Mock).mockResolvedValueOnce({
        code: 'OPP-0001',
        shownStage: 'planning',
        can: { takeOverPlanning: true },
        planHolder: { id: AUTHOR, name: 'Asha', as: 'author' },
      });
      await service.takeOverPlanning(OWNER, 'OPP-0001');
      expect(deps.dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(`'planClaim'`),
        ['s-OPP-0001', expect.stringContaining('"as":"owner"'), OWNER],
      );
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.PLAN_CLAIMED,
          actorUserId: OWNER,
          detail: { as: 'owner', takeover: true, from: AUTHOR },
        }),
      );
      // US-42: the former holder is told, directly, and it reaches their Needs you.
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.ACTIVITY,
          itemId: 'id-OPP-0001',
          directRecipientIds: [AUTHOR],
          onlyDirect: true,
          payload: expect.objectContaining({
            sourceKind: PLAN_TAKEN_OVER,
            byUserId: OWNER,
          }),
        }),
      );
    });

    it('tells nobody when the Owner already held it', async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { takeOverPlanning: true },
      });
      (deps.reader.detail as jest.Mock).mockResolvedValueOnce({
        code: 'OPP-0001',
        shownStage: 'planning',
        can: { takeOverPlanning: true },
        planHolder: null,
      });
      await service.takeOverPlanning(OWNER, 'OPP-0001');
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });

    it('refuses anyone the capability does not allow', async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { takeOverPlanning: false },
      });
      await expect(
        service.takeOverPlanning(AUTHOR, 'OPP-0001'),
      ).rejects.toThrow(ForbiddenException);
      expect(deps.events.record).not.toHaveBeenCalled();
    });
  });

  describe('the plan interview has one holder', () => {
    it("an author's Start planning holds it as author, without accepting the idea", async () => {
      const { service, deps } = build({
        roles: { [AUTHOR]: 'idea' },
        stage: 'submitted',
        can: { startPlanning: true },
      });
      await service.startPlanning(AUTHOR, 'OPP-0001');
      expect(deps.dataSource.query).not.toHaveBeenCalledWith(
        expect.stringContaining(`"reviewState" = 'accepted'`),
        expect.anything(),
      );
      expect(deps.dataSource.query).toHaveBeenCalledWith(
        expect.stringContaining(`'planClaim'`),
        ['s-OPP-0001', expect.stringContaining('"as":"author"'), AUTHOR],
      );
      expect(deps.ideaNotices.planningStarted).not.toHaveBeenCalled();
      expect(deps.planTurns.queueOpeningTurn).toHaveBeenCalled();
    });

    it('refuses Start planning when someone just took it', async () => {
      const { service, deps } = build({
        stage: 'accepted',
        can: { startPlanning: true },
      });
      deps.dataSource.query.mockImplementation(async (sql: string) =>
        sql.includes(`'planClaim'`) ? [] : [],
      );
      await expect(service.startPlanning(OWNER, 'OPP-0001')).rejects.toThrow(
        HttpException,
      );
      expect(deps.store.patchPlan).not.toHaveBeenCalled();
    });

    it('takes up a free interview and records it', async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { takePlanning: true },
      });
      await service.takePlanning(OWNER, 'OPP-0001');
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.PLAN_CLAIMED,
          detail: { as: 'owner', resumed: true },
        }),
      );
    });

    it('names the holder when taking it is refused', async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { takePlanning: false },
      });
      (deps.reader.detail as jest.Mock).mockResolvedValueOnce({
        code: 'OPP-0001',
        shownStage: 'planning',
        can: { takePlanning: false },
        planHolder: { id: AUTHOR, name: 'Asha', as: 'author' },
      });
      await expect(service.takePlanning(OWNER, 'OPP-0001')).rejects.toThrow(
        ConflictException,
      );
    });

    it("an author's hand-over frees it, ends their right and tells the Owners", async () => {
      const { service, deps } = build({
        roles: { [AUTHOR]: 'idea' },
        stage: 'planning',
        can: { releasePlanning: true },
      });
      await service.releasePlanning(AUTHOR, 'OPP-0001');
      expect(deps.store.patchPlan).toHaveBeenCalledWith(
        's-OPP-0001',
        expect.objectContaining({
          planClaim: null,
          authorPassed: expect.objectContaining({ at: expect.any(String) }),
        }),
      );
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.PLAN_HANDED_OVER,
          actorUserId: AUTHOR,
        }),
      );
    });

    it("an Owner's release frees it without ending anyone's right", async () => {
      const { service, deps } = build({
        stage: 'planning',
        can: { releasePlanning: true },
      });
      await service.releasePlanning(OWNER, 'OPP-0001');
      expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
        planClaim: null,
      });
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });

    it('refuses a hand-over from anyone who does not hold it', async () => {
      const { service } = build({
        stage: 'planning',
        can: { releasePlanning: false },
      });
      await expect(service.releasePlanning(OWNER, 'OPP-0001')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('asking the Owners before starting ends the idea author’s right and tells them', async () => {
      const { service, deps } = build({
        roles: { [AUTHOR]: 'idea' },
        stage: 'submitted',
        can: { askOwnerToPlan: true },
      });
      await service.askOwnerToPlan(AUTHOR, 'OPP-0001');
      expect(deps.store.patchPlan).toHaveBeenCalledWith(
        's-OPP-0001',
        expect.objectContaining({ authorPassed: expect.anything() }),
      );
      expect(deps.events.record).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: PlanEventKind.PLAN_RELEASED,
          detail: { as: 'author', started: false },
        }),
      );
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.PLAN_HANDED_OVER,
          payload: expect.objectContaining({ started: false }),
        }),
      );
    });
  });

  it('a failed notice never fails Start planning or Close plan', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { startPlanning: true, closePlan: true },
    });
    deps.ideaNotices.planningStarted.mockRejectedValueOnce(new Error('down'));
    deps.ideaNotices.planClosed.mockRejectedValueOnce(new Error('down'));
    await expect(
      service.setPlanClosed(OWNER, 'OPP-0001', true),
    ).resolves.toBeDefined();
    expect(deps.ideaNotices.planClosed).toHaveBeenCalledTimes(1);
  });

  it('closes and reopens the plan for an Owner only, with an event each way', async () => {
    const { service, deps } = build({
      stage: 'planning',
      can: { closePlan: true, reopenPlan: true },
    });
    await service.setPlanClosed(OWNER, 'OPP-0001', true);
    expect(deps.store.patchPlan).toHaveBeenCalledWith(
      's-OPP-0001',
      expect.objectContaining({
        planClosed: expect.objectContaining({ byUserId: OWNER }),
      }),
    );
    await service.setPlanClosed(OWNER, 'OPP-0001', false);
    expect(deps.store.patchPlan).toHaveBeenCalledWith('s-OPP-0001', {
      planClosed: null,
    });
    // Closing tells followers; reopening tells nobody.
    expect(deps.ideaNotices.planClosed).toHaveBeenCalledTimes(1);
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.PLAN_CLOSED }),
    );
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: PlanEventKind.PLAN_REOPENED }),
    );

    const refused = build({
      stage: 'planning',
      can: { closePlan: false },
    });
    await expect(
      refused.service.setPlanClosed(AUTHOR, 'OPP-0001', true),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('opens the conversation on an older idea with none, for anyone who can comment', async () => {
    const { service, deps } = build({
      noSession: true,
      stage: 'accepted',
      can: { comment: true },
    });
    await service.openConversation(AUTHOR, 'OPP-0001');
    expect(deps.builderSessions.createSession).toHaveBeenCalled();
    expect(deps.events.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: PlanEventKind.FILED,
        detail: { by: 'conversation' },
      }),
    );
    // It assigns nobody and starts nothing.
    expect(deps.store.update).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ leadUserId: expect.anything() }),
    );

    const closed = build({ noSession: true, can: { comment: false } });
    await expect(
      closed.service.openConversation(AUTHOR, 'OPP-0001'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

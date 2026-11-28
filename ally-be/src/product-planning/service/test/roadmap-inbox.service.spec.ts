import { BuilderNotificationKind } from 'src/builder/enum/builder.enum';
import {
  PlanNotificationKind,
  RoadmapNotificationKind as K,
  RoadmapWatchLevel as W,
} from '../../enum/product-planning.enum';
import { RoadmapInboxService } from '../roadmap-inbox.service';

const ITEM = '11111111-1111-1111-1111-111111111111';

function build(
  opts: {
    ownerIds?: number[];
    voters?: number[];
    planner?: number | null;
    lead?: number | null;
    openComment?: number[];
  } = {},
) {
  const saved: any[] = [];
  const notifications = {
    create: jest.fn((row) => row),
    save: jest.fn(async (rows) => {
      saved.push(...rows);
      return rows;
    }),
    find: jest.fn(),
    update: jest.fn(async () => ({ affected: 2 })),
  };
  const watches = {
    find: jest.fn(async () => [{ userId: 9, level: W.MILESTONES }]),
  };
  const roles = { owners: jest.fn(async () => opts.ownerIds ?? [3]) };
  const query = jest.fn(async (...args: unknown[]): Promise<unknown[]> => {
    const sql = String(args[0]);
    if (sql.includes('"builderSessionId" = $1')) return [{ id: ITEM }];
    if (sql.includes('LEFT JOIN "builder_sessions"'))
      return [
        {
          authorUserId: 1,
          leadUserId: opts.lead === undefined ? 2 : opts.lead,
          plannerUserId: opts.planner == null ? null : String(opts.planner),
        },
      ];
    if (sql.includes('"readAt" IS NULL') && sql.startsWith('SELECT id'))
      return (opts.openComment ?? []).map((recipientUserId) => ({
        id: `n-${recipientUserId}`,
        recipientUserId,
      }));
    if (sql.includes('roadmap_allocations'))
      return (opts.voters ?? [4]).map((userId) => ({ userId }));
    return [];
  });
  const service = new RoadmapInboxService(
    notifications as never,
    watches as never,
    roles as never,
    { query } as never,
  );
  return { service, saved, notifications, query, roles };
}

describe('RoadmapInboxService', () => {
  it('fans an event out by the §4.8 rules, one row per person, one group key', async () => {
    const { service, saved } = build();
    const told = await service.deliver({
      kind: K.SHIPPED,
      itemId: ITEM,
      payload: { liveSince: '2026-11-14' },
    });
    expect(told).toEqual([1, 2, 4, 9]);
    expect(saved.map((r) => r.recipientUserId)).toEqual([1, 2, 4, 9]);
    expect(new Set(saved.map((r) => r.groupKey)).size).toBe(1);
    expect(saved[0]).toMatchObject({ itemId: ITEM, kind: K.SHIPPED });
  });

  it('keeps the decline reason author-only unless the notice shares it (D10)', async () => {
    const { service, saved } = build();
    await service.deliver({
      kind: K.DECLINED,
      itemId: ITEM,
      payload: { byUserId: 3, reason: 'Overlaps another idea' },
    });
    const author = saved.find((r) => r.recipientUserId === 1);
    const voter = saved.find((r) => r.recipientUserId === 4);
    expect(author.payload).toEqual({
      byUserId: 3,
      reason: 'Overlaps another idea',
    });
    expect(voter.payload).toEqual({ byUserId: 3 });
  });

  it('shows a decline reason to watchers when the notice shares it (owner decision 2026-11-28)', async () => {
    const { service, saved } = build();
    await service.deliver({
      kind: K.DECLINED,
      itemId: ITEM,
      payload: { byUserId: 3, reason: 'Overlaps another idea' },
      sharedKeys: ['reason'],
    });
    for (const row of saved) {
      expect(row.payload).toEqual({
        byUserId: 3,
        reason: 'Overlaps another idea',
      });
    }
    // Only the key named is shared: the other author-only key still is not.
    expect(
      RoadmapInboxService.withoutAuthorOnly(
        { reason: 'r', declineReason: 'd' },
        ['reason'],
      ),
    ).toEqual({ reason: 'r' });
  });

  it('looks up Owners and voters only when the kind needs them', async () => {
    const { service, roles, query } = build();
    await service.deliver({ kind: K.DECISION_NEEDED, itemId: ITEM });
    expect(roles.owners).not.toHaveBeenCalled();
    expect(
      query.mock.calls.some(([sql]) => String(sql).includes('allocations')),
    ).toBe(false);
  });

  it('never throws, whatever fails', async () => {
    const { service, notifications } = build();
    notifications.save.mockRejectedValueOnce(new Error('db down'));
    await expect(
      service.deliver({ kind: K.SHIPPED, itemId: ITEM }),
    ).resolves.toEqual([]);
  });

  it('dual-writes a Builder notice, keeping its original recipient and finding the idea', async () => {
    const { service, saved } = build();
    await service.fromBuilderNotification(
      { id: 'session-1', createdBy: 8 },
      BuilderNotificationKind.QUESTION_PENDING,
      'A question is waiting.',
    );
    // Agent question: author, lead, All watchers, plus the session creator.
    expect(saved.map((r) => r.recipientUserId)).toEqual([1, 2, 8]);
    expect(saved[0]).toMatchObject({
      itemId: ITEM,
      sessionId: 'session-1',
      kind: K.AGENT_QUESTION,
      payload: {
        source: 'builder',
        sourceKind: 'question_pending',
        message: 'A question is waiting.',
      },
    });
  });

  it('US-34: sends build failed to the assigned builder, not the idea author who opened the session', async () => {
    const { service, saved, query } = build();
    query.mockImplementationOnce(async () => [{ id: ITEM, leadUserId: 6 }]);
    await service.fromBuilderNotification(
      { id: 'session-1', createdBy: 1 },
      BuilderNotificationKind.BUILD_FAILED,
      'It stopped.',
    );
    expect(saved.map((r) => r.recipientUserId)).toEqual([6]);
    expect(saved[0]).toMatchObject({ itemId: ITEM, kind: K.ACTIVITY });
  });

  it('US-34: with nobody assigned, PRs opened and build completed go to the Owners', async () => {
    for (const kind of [
      BuilderNotificationKind.PRS_OPENED,
      BuilderNotificationKind.BUILD_COMPLETED,
    ]) {
      const { service, saved, query } = build({ ownerIds: [3, 5] });
      query.mockImplementationOnce(async () => [
        { id: ITEM, leadUserId: null },
      ]);
      await service.fromBuilderNotification(
        { id: 'session-1', createdBy: 1 },
        kind,
        'Done.',
      );
      expect(saved.map((r) => r.recipientUserId)).toEqual([3, 5]);
    }
  });

  it("US-34: a session no idea points at keeps Builder's own recipient", async () => {
    const { service, saved, query } = build();
    query.mockImplementation(async () => []);
    await service.fromBuilderNotification(
      { id: 'session-1', createdBy: 8 },
      BuilderNotificationKind.BUILD_FAILED,
      'It stopped.',
    );
    expect(saved.map((r) => r.recipientUserId)).toEqual([8]);
  });

  it('dual-writes a plan notice that maps to activity to its recipient only', async () => {
    const { service, saved } = build();
    await service.fromPlanNotification(
      2,
      'session-1',
      PlanNotificationKind.NUDGE,
      'No activity for a week.',
    );
    expect(saved.map((r) => r.recipientUserId)).toEqual([2]);
    expect(saved[0].kind).toBe(K.ACTIVITY);
  });

  it('adds a Milestones watch on a vote without overwriting a choice', async () => {
    const { service, query } = build();
    await service.watchOnVote(4, ITEM);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toMatch(/ON CONFLICT \("userId", "itemId"\) DO NOTHING/);
    expect(params).toEqual([4, ITEM, 'milestones']);
  });

  it('never fails a vote over its watch row', async () => {
    const { service, query } = build();
    query.mockRejectedValueOnce(new Error('db down'));
    await expect(service.watchOnVote(4, ITEM)).resolves.toBeUndefined();
  });

  it('lets a person set their own level, which overwrites', async () => {
    const { service, query } = build();
    await expect(service.setWatch(4, ITEM, W.NONE)).resolves.toEqual({
      itemId: ITEM,
      level: W.NONE,
    });
    expect(query.mock.calls[0][0]).toMatch(/DO UPDATE SET "level"/);
  });

  it('groups rows by key, newest first, counting unread', () => {
    const row = (id: string, key: string, at: string, read = false) => ({
      id,
      groupKey: key,
      kind: K.AGENT_QUESTION,
      itemId: ITEM,
      sessionId: null,
      payload: { n: id },
      readAt: read ? new Date() : null,
      createdAt: new Date(at),
    });
    const groups = RoadmapInboxService.group([
      row('c', 'g2', '2026-11-17T10:20:00Z'),
      row('b', 'g1', '2026-11-17T10:05:00Z'),
      row('a', 'g1', '2026-11-17T10:01:00Z', true),
    ]);
    expect(groups).toEqual([
      expect.objectContaining({ groupKey: 'g2', count: 1, unread: 1 }),
      expect.objectContaining({
        groupKey: 'g1',
        count: 2,
        unread: 1,
        ids: ['b', 'a'],
        payload: { n: 'b' },
        firstAt: '2026-11-17T10:01:00.000Z',
        lastAt: '2026-11-17T10:05:00.000Z',
      }),
    ]);
  });

  it('marks only the caller’s unread notices read, and nothing without a target', async () => {
    const { service, notifications } = build();
    expect(await service.markRead(5, {})).toBe(0);
    expect(notifications.update).not.toHaveBeenCalled();
    await service.markRead(5, { groupKeys: ['g1'] });
    const [criteria] = notifications.update.mock.calls[0] as any[];
    expect(criteria.recipientUserId).toBe(5);
    expect(criteria.readAt).toBeDefined();
    expect(criteria.groupKey).toBeDefined();
  });

  describe('idea-to-plan audit rec 8', () => {
    it('tells the planner what the lead would hear while nobody leads the idea', async () => {
      const { service } = build({ lead: null, planner: 7 });
      expect(
        await service.deliver({
          kind: K.QUESTION_ANSWERED,
          itemId: ITEM,
          actorUserId: 1,
        }),
      ).toEqual([7]);
    });

    it('sends only to the named people when asked to, never the actor', async () => {
      const { service } = build();
      expect(
        await service.deliver({
          kind: K.AGENT_QUESTION,
          itemId: ITEM,
          directRecipientIds: [2, 5],
          actorUserId: 5,
          onlyDirect: true,
        }),
      ).toEqual([2]);
    });

    it('keeps one unread comment notice per person: a second comment bumps it', async () => {
      const { service, saved, query } = build({ openComment: [1] });
      const told = await service.deliverComment({
        itemId: ITEM,
        actorUserId: 9,
        payload: { code: 'OPP-1', byUserId: 9 },
      });
      // Author and lead follow on All by default; the voter (Milestones) does not hear.
      expect(told).toEqual([1, 2]);
      expect(saved.map((r) => r.recipientUserId)).toEqual([2]);
      expect(saved[0]).toMatchObject({
        kind: K.COMMENT,
        payload: { count: 1 },
      });
      expect(
        query.mock.calls.some(
          ([sql, params]) =>
            String(sql).startsWith('UPDATE "roadmap_notifications"') &&
            (params as unknown[])[0] instanceof Array &&
            ((params as unknown[])[0] as string[]).includes('n-1'),
        ),
      ).toBe(true);
    });

    it('leaves out the people a comment mentions (they get the mention)', async () => {
      const { service } = build();
      expect(
        await service.deliverComment({
          itemId: ITEM,
          actorUserId: 9,
          payload: {},
          excludeRecipientIds: [2],
        }),
      ).toEqual([1]);
    });

    it('reads every notice about an idea when it is opened', async () => {
      const { service, notifications } = build();
      await expect(service.markItemRead(4, ITEM)).resolves.toBe(2);
      expect(notifications.update).toHaveBeenCalledWith(
        expect.objectContaining({ recipientUserId: 4, itemId: ITEM }),
        expect.objectContaining({ readAt: expect.any(Date) }),
      );
    });
  });
});

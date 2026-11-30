import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import { RoadmapHeldNoticeService } from '../roadmap-held-notice.service';
import {
  REVIEW_NOTICE_DELAY_MS,
  REVIEW_UNDO_TTL_MS,
} from '../roadmap-review.util';

const notice = {
  itemId: 'o-1',
  code: 'OPP-0001',
  sessionId: 's-1',
  kind: RoadmapNotificationKind.DECLINED,
  actorUserId: 1,
  expectState: 'declined',
  reason: 'Overlaps OPP-0212',
  stopped: { builder: 7, run: true },
};

function build(state: string | null = 'declined', due: unknown[] = []) {
  const queries: [string, unknown[]][] = [];
  const dataSource = {
    query: jest.fn(async (sql: string, params: unknown[] = []) => {
      queries.push([sql, params]);
      if (sql.startsWith('UPDATE "roadmap_held_notices" SET "sentAt"'))
        return [due, due.length];
      if (sql.includes('SELECT "reviewState"'))
        return state === undefined ? [] : [{ reviewState: state }];
      return [];
    }),
  };
  const inbox = { deliver: jest.fn(async () => []) };
  const service = new RoadmapHeldNoticeService(
    dataSource as never,
    inbox as never,
  );
  return { service, dataSource, inbox, queries };
}

describe('RoadmapHeldNoticeService (S2-13)', () => {
  it('waits at least the undo window', () => {
    expect(REVIEW_NOTICE_DELAY_MS).toBeGreaterThanOrEqual(REVIEW_UNDO_TTL_MS);
  });

  it('holds a notice as a row due after the window, replacing an older one for the idea', async () => {
    const { service, queries } = build();
    await expect(service.hold(notice)).resolves.toBe(true);
    expect(queries[0][0]).toContain('SET "cancelledAt" = now()');
    expect(queries[0][1]).toEqual([['o-1']]);
    expect(queries[1][0]).toContain('INSERT INTO "roadmap_held_notices"');
    expect(queries[1][1]).toEqual([
      'o-1',
      JSON.stringify(notice),
      REVIEW_NOTICE_DELAY_MS,
    ]);
  });

  it('sends what is due after a restart: the row, not a timer, carries it', async () => {
    const { service, inbox } = build('declined', [
      { id: 'n-1', notice: JSON.stringify(notice) },
    ]);
    await expect(service.sweep()).resolves.toBe(1);
    expect(inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: RoadmapNotificationKind.DECLINED,
        payload: expect.objectContaining({ reason: 'Overlaps OPP-0212' }),
        sharedKeys: ['reason'],
        excludeRecipientIds: [7],
      }),
    );
    // The builder whose work stopped gets their own notice.
    expect(inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        directRecipientIds: [7],
        onlyDirect: true,
        payload: expect.objectContaining({ runStopped: true }),
      }),
    );
  });

  it('says nothing once the decision no longer stands', async () => {
    const { service, inbox } = build('pending', [
      { id: 'n-1', notice: notice },
    ]);
    await service.sweep();
    expect(inbox.deliver).not.toHaveBeenCalled();
  });

  it("a reopen tells the decline's audience, marked reopened with where it went back to", async () => {
    const { service, inbox } = build('pending');
    await service.deliver({
      ...notice,
      kind: RoadmapNotificationKind.ACCEPTED,
      expectState: 'pending',
      reason: null,
      stopped: null,
      reopened: true,
    });
    expect(inbox.deliver).toHaveBeenCalledTimes(1);
    expect(inbox.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: RoadmapNotificationKind.ACCEPTED,
        payload: { code: 'OPP-0001', reopened: true, to: 'pending' },
      }),
    );
  });

  it('never throws when the database is unavailable', async () => {
    const { service, dataSource } = build();
    dataSource.query.mockRejectedValue(new Error('down'));
    await expect(service.hold(notice)).resolves.toBe(false);
    await expect(service.sweep()).resolves.toBe(0);
    await expect(service.cancel(['o-1'])).resolves.toBeUndefined();
  });
});

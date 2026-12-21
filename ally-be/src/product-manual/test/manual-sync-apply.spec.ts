import { ManualSyncApplyService } from '../service/manual-sync-apply.service';
import { alertMessage } from '../service/manual-sync-alert.service';
import { ManualSyncAlertService } from '../service/manual-sync-alert.service';
import { ManualBudgetService } from '../service/manual-budget.service';

const SHA = 'b'.repeat(40);
const BODY =
  'Press Start to begin.\nA timer is not shown.\nThe session ends when you press End.\nMore text to keep the page above the small-page size.\nAnother line.\nYet another line.\nAnd one more line here.\nFinal line.';

function make(
  draft: Record<string, unknown> | null,
  page: Record<string, unknown> | null = { slug: 'p', body: BODY },
) {
  const draftUpdate = jest.fn();
  const pageUpdate = jest.fn();
  const write = jest.fn().mockResolvedValue({ revision: { id: 'rev1' } });
  const svc = new ManualSyncApplyService(
    { write } as never,
    { findOne: jest.fn().mockResolvedValue(page), update: pageUpdate } as never,
    {
      findOne: jest.fn().mockResolvedValue(draft),
      update: draftUpdate,
    } as never,
    { findOne: jest.fn().mockResolvedValue({ sha: SHA }) } as never,
  );
  return { svc, write, draftUpdate, pageUpdate };
}
const replace = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  eventId: 'e1',
  status: 'shadow',
  pageSlug: 'p',
  reason: 'label renamed',
  op: {
    type: 'replace',
    oldText: 'Press Start to begin.',
    newText: 'Press Begin to begin.',
  },
  ...over,
});

describe('ManualSyncApplyService', () => {
  it('applies a replace through the writer as a sync_agent revision and records it', async () => {
    const { svc, write, draftUpdate, pageUpdate } = make(replace());
    await expect(svc.apply('d1')).resolves.toEqual({
      ok: true,
      revisionId: 'rev1',
    });
    expect(write).toHaveBeenCalledWith(
      {
        slug: 'p',
        body: BODY.replace('Press Start to begin.', 'Press Begin to begin.'),
      },
      expect.objectContaining({ kind: 'sync_agent', ref: SHA.slice(0, 12) }),
    );
    expect(draftUpdate).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({ status: 'applied', appliedRevisionId: 'rev1' }),
    );
    expect(pageUpdate).toHaveBeenCalledWith({ slug: 'p' }, { syncedSha: SHA });
  });

  it('applies an insert after a passage', async () => {
    const { svc, write } = make(
      replace({
        op: {
          type: 'insert_after',
          afterText: 'Final line.',
          newText: ' A timer now shows.',
        },
      }),
    );
    await svc.apply('d1');
    expect(
      write.mock.calls[0][0].body.endsWith('Final line. A timer now shows.'),
    ).toBe(true);
  });

  it('rejects, never forces, a draft whose passage has changed or is ambiguous', async () => {
    const stale = make(replace(), {
      slug: 'p',
      body: BODY.replace('Press Start to begin.', 'Something else.'),
    });
    await expect(stale.svc.apply('d1')).resolves.toMatchObject({ ok: false });
    expect(stale.write).not.toHaveBeenCalled();
    expect(stale.draftUpdate).toHaveBeenCalledWith(
      'd1',
      expect.objectContaining({ status: 'rejected' }),
    );
    const dup = make(
      replace({ op: { type: 'replace', oldText: 'line', newText: 'x' } }),
    );
    await expect(dup.svc.apply('d1')).resolves.toMatchObject({ ok: false });
  });

  it('refuses a draft that is not shadow, and a missing one', async () => {
    await expect(
      make(replace({ status: 'applied' })).svc.apply('d1'),
    ).resolves.toMatchObject({ ok: false });
    await expect(make(null).svc.apply('d1')).resolves.toMatchObject({
      ok: false,
    });
  });

  it('creates a new page only when the slug is free', async () => {
    const op = {
      type: 'new_page',
      title: 'T',
      summary: 's',
      body: 'b',
      parentSlug: null,
    };
    const free = make(replace({ pageSlug: 'new-page', op }), null);
    await expect(free.svc.apply('d1')).resolves.toMatchObject({ ok: true });
    expect(free.write.mock.calls[0][0]).toMatchObject({
      slug: 'new-page',
      title: 'T',
      kind: 'page',
    });
    const taken = make(replace({ pageSlug: 'new-page', op }), {
      slug: 'new-page',
      body: 'x',
    });
    await expect(taken.svc.apply('d1')).resolves.toMatchObject({ ok: false });
  });
});

describe('alertMessage', () => {
  const stats = (over: Record<string, unknown> = {}) =>
    ({
      counts: { queued: 0, processing: 0, done: 5, failed: 0, skipped: 2 },
      oldestUnprocessedSeconds: null,
      ...over,
    }) as never;
  it('says nothing when all is well', () => {
    expect(alertMessage(stats(), false)).toBeNull();
    expect(
      alertMessage(stats({ oldestUnprocessedSeconds: 3600 }), false),
    ).toBeNull();
  });
  it('names each problem, with counts only', () => {
    const m = alertMessage(
      stats({
        oldestUnprocessedSeconds: 30 * 3600,
        counts: { queued: 4, processing: 0, done: 0, failed: 2, skipped: 0 },
      }),
      true,
    )!;
    expect(m).toContain('30 hours');
    expect(m).toContain('2 change(s) failed');
    expect(m).toContain('budget is used up with 4');
  });
});

describe('ManualSyncAlertService.check', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  function make(
    row: Record<string, unknown> | null,
    st: unknown,
    exhausted = false,
  ) {
    const sendMessage = jest.fn();
    const update = jest.fn();
    const svc = new ManualSyncAlertService(
      { stats: async () => st } as never,
      { syncSnapshot: async () => ({ exhausted }) } as never,
      { sendMessage } as never,
      { findOne: async () => row, update } as never,
    );
    return { svc, sendMessage, update };
  }
  const bad = {
    counts: { queued: 0, processing: 0, done: 0, failed: 1, skipped: 0 },
    oldestUnprocessedSeconds: 10,
  };

  it('is silent while the sync is off, and sends once then holds for 12 hours', async () => {
    expect(
      await make({ enabled: true, syncMode: 'off' }, bad).svc.check(now),
    ).toBeNull();
    const first = make({ enabled: true, syncMode: 'live' }, bad);
    expect(await first.svc.check(now)).toContain('failed');
    expect(first.sendMessage).toHaveBeenCalledTimes(1);
    expect(first.update).toHaveBeenCalledWith(
      { id: 1 },
      { lastSyncAlertAt: now },
    );
    const soon = make(
      {
        enabled: true,
        syncMode: 'live',
        lastSyncAlertAt: new Date(now.getTime() - 3 * 3600_000),
      },
      bad,
    );
    expect(await soon.svc.check(now)).toBeNull();
    expect(soon.sendMessage).not.toHaveBeenCalled();
  });
});

describe('budget split', () => {
  function budget(mode: string, spent: number) {
    const dataSource = {
      query: jest.fn(async (sql: string) =>
        sql.includes('sync_mode') ? [{ sync_mode: mode }] : [{ reserved: '0' }],
      ),
    };
    const svc = new ManualBudgetService(
      dataSource as never,
      { get: async () => ({ monthlyBudgetUsd: 100 }) } as never,
    );
    jest
      .spyOn(svc, 'spentThisMonthUsd')
      .mockResolvedValue({ spentUsd: spent, approximate: false });
    return svc;
  }
  it('with the sync on, chat and weekly stop at 70% while the sync runs to 100%', async () => {
    expect((await budget('live', 75).snapshot()).exhausted).toBe(true);
    expect((await budget('live', 75).syncSnapshot()).exhausted).toBe(false);
    expect((await budget('live', 100).syncSnapshot()).exhausted).toBe(true);
  });
  it('with the sync off nothing is held back', async () => {
    expect((await budget('off', 75).snapshot()).exhausted).toBe(false);
    expect((await budget('off', 100).snapshot()).exhausted).toBe(true);
  });
});

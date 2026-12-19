import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ManualSyncController } from '../controller/manual-sync.controller';
import {
  ManualSyncQueueService,
  retryDelayMinutes,
} from '../service/manual-sync-queue.service';
import { ManualSyncReconcileService } from '../service/manual-sync-reconcile.service';
import {
  signSyncBody,
  verifySyncSignature,
  withinReplayWindow,
} from '../util/manual-sync-signature.util';

const SECRET = 'test-secret';
const SHA = 'a'.repeat(40);
const config = {
  manualSyncSecret: SECRET,
  githubMonorepo: 'ally-platform',
} as never;

function call(
  controller: ManualSyncController,
  body: Record<string, unknown>,
  opts: { secret?: string; raw?: string } = {},
) {
  const raw = Buffer.from(opts.raw ?? JSON.stringify(body));
  const sig = signSyncBody(raw, opts.secret ?? SECRET);
  return controller.notify({ rawBody: raw } as never, sig, body);
}
const goodBody = () => ({
  repo: 'ally-platform',
  sha: SHA,
  ref: 'refs/heads/master',
  timestamp: Date.now(),
});

describe('signature util', () => {
  it('accepts its own signature and refuses a changed body, a wrong secret or no header', () => {
    const raw = Buffer.from('{"a":1}');
    const sig = signSyncBody(raw, SECRET);
    expect(verifySyncSignature(raw, sig, SECRET)).toBe(true);
    expect(verifySyncSignature(Buffer.from('{"a":2}'), sig, SECRET)).toBe(
      false,
    );
    expect(verifySyncSignature(raw, sig, 'other')).toBe(false);
    expect(verifySyncSignature(raw, undefined, SECRET)).toBe(false);
    expect(verifySyncSignature(raw, sig, '')).toBe(false);
    expect(verifySyncSignature(undefined, sig, SECRET)).toBe(false);
  });

  it('keeps a 5 minute replay window both ways', () => {
    const now = Date.now();
    expect(withinReplayWindow(now - 60_000, now)).toBe(true);
    expect(withinReplayWindow(now - 6 * 60_000, now)).toBe(false);
    expect(withinReplayWindow(now + 6 * 60_000, now)).toBe(false);
    expect(withinReplayWindow('nonsense', now)).toBe(false);
    expect(withinReplayWindow(new Date(now).toISOString(), now)).toBe(true);
  });
});

describe('ManualSyncController.notify', () => {
  let enqueue: jest.Mock;
  let controller: ManualSyncController;
  beforeEach(() => {
    enqueue = jest.fn().mockResolvedValue(true);
    controller = new ManualSyncController(config, { enqueue } as never);
  });

  it('queues a signed master commit', async () => {
    await expect(call(controller, goodBody())).resolves.toEqual({
      queued: true,
    });
    expect(enqueue).toHaveBeenCalledWith('ally-platform', SHA, 'push');
  });

  it('reports a duplicate without error', async () => {
    enqueue.mockResolvedValue(false);
    await expect(call(controller, goodBody())).resolves.toEqual({
      queued: false,
    });
  });

  it('refuses a bad signature, a stale timestamp and an unset secret', async () => {
    await expect(
      call(controller, goodBody(), { secret: 'nope' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      call(controller, { ...goodBody(), timestamp: Date.now() - 10 * 60_000 }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    const unset = new ManualSyncController(
      { manualSyncSecret: '', githubMonorepo: 'ally-platform' } as never,
      { enqueue } as never,
    );
    await expect(
      call(unset, goodBody(), { secret: '' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('ignores other branches and refuses a wrong repo or malformed sha', async () => {
    await expect(
      call(controller, { ...goodBody(), ref: 'refs/heads/dev' }),
    ).resolves.toEqual({ queued: false });
    await expect(
      call(controller, { ...goodBody(), repo: 'other' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      call(controller, { ...goodBody(), sha: 'xyz' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe('ManualSyncQueueService', () => {
  it('enqueue is true only when a row was created', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ id: 'x' }])
      .mockResolvedValueOnce([]);
    const queue = new ManualSyncQueueService({ query } as never);
    await expect(queue.enqueue('r', SHA, 'push')).resolves.toBe(true);
    await expect(queue.enqueue('r', SHA, 'push')).resolves.toBe(false);
  });

  it('fail retries with backoff, then marks failed after the last attempt', async () => {
    const update = jest.fn();
    const findOne = jest.fn();
    const queue = new ManualSyncQueueService({ update, findOne } as never);
    findOne.mockResolvedValueOnce({ id: '1', attempts: 2 });
    await expect(queue.fail('1', 'boom')).resolves.toBe('queued');
    expect(update.mock.calls[0][1].status).toBe('queued');
    findOne.mockResolvedValueOnce({ id: '1', attempts: 5 });
    await expect(queue.fail('1', 'boom')).resolves.toBe('failed');
    expect(update.mock.calls[1][1].status).toBe('failed');
    expect(retryDelayMinutes(1)).toBe(2);
    expect(retryDelayMinutes(4)).toBe(16);
  });

  it('claimNext returns null when nothing is due', async () => {
    const queue = new ManualSyncQueueService({
      query: jest.fn().mockResolvedValue([[], 0]),
    } as never);
    await expect(queue.claimNext()).resolves.toBeNull();
  });
});

describe('ManualSyncReconcileService', () => {
  function make(
    state: { lastSha: string } | null,
    github: Record<string, unknown>,
  ) {
    const enqueue = jest.fn().mockResolvedValue(true);
    const save = jest.fn();
    const update = jest.fn();
    const svc = new ManualSyncReconcileService(
      {
        configured: true,
        repoName: 'ally-platform',
        backfillDays: 0,
        ...github,
      } as never,
      { enqueue } as never,
      { findOne: jest.fn().mockResolvedValue(state), save, update } as never,
    );
    return { svc, enqueue, save, update };
  }

  it('takes the first run as a baseline and queues nothing', async () => {
    const { svc, enqueue, save } = make(null, {
      masterHead: jest.fn().mockResolvedValue('h1'),
    });
    await expect(svc.reconcile()).resolves.toMatchObject({
      status: 'baseline',
    });
    expect(enqueue).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ lastSha: 'h1' }),
    );
  });

  it('queues the gap and then advances the watermark', async () => {
    const compare = jest
      .fn()
      .mockResolvedValue({ shas: ['c1', 'c2', 'c3'], truncated: false });
    const { svc, enqueue, update } = make(
      { lastSha: 'c0' },
      { masterHead: jest.fn().mockResolvedValue('c3'), compare },
    );
    await expect(svc.reconcile()).resolves.toMatchObject({
      status: 'enqueued',
      enqueued: 3,
    });
    expect(enqueue).toHaveBeenCalledTimes(3);
    expect(update).toHaveBeenCalledWith(
      { repo: 'ally-platform' },
      expect.objectContaining({ lastSha: 'c3' }),
    );
  });

  it('on a truncated page advances only to the newest commit it queued', async () => {
    const compare = jest
      .fn()
      .mockResolvedValue({ shas: ['c1', 'c2'], truncated: true });
    const { svc, update } = make(
      { lastSha: 'c0' },
      { masterHead: jest.fn().mockResolvedValue('c9'), compare },
    );
    await svc.reconcile();
    expect(update).toHaveBeenCalledWith(
      { repo: 'ally-platform' },
      expect.objectContaining({ lastSha: 'c2' }),
    );
  });

  it('does not advance when GitHub cannot be read', async () => {
    const { svc, update, enqueue } = make(
      { lastSha: 'c0' },
      {
        masterHead: jest.fn().mockResolvedValue('c3'),
        compare: jest.fn().mockRejectedValue(new Error('down')),
      },
    );
    await expect(svc.reconcile()).rejects.toThrow('down');
    await expect(svc.runSafely()).resolves.toBeUndefined();
    expect(update).not.toHaveBeenCalled();
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('does nothing without a GitHub token', async () => {
    const { svc } = make(null, { configured: false });
    await expect(svc.reconcile()).resolves.toMatchObject({ status: 'skipped' });
  });

  it('on the first run with a backfill window, queues everything since the commit that old', async () => {
    const compare = jest
      .fn()
      .mockResolvedValue({ shas: ['c1', 'c2'], truncated: false });
    const { svc, enqueue, save, update } = make(null, {
      backfillDays: 14,
      masterHead: jest.fn().mockResolvedValue('c2'),
      commitAtOrBefore: jest.fn().mockResolvedValue('c0'),
      compare,
    });
    await expect(svc.reconcile()).resolves.toMatchObject({
      status: 'enqueued',
      enqueued: 2,
    });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ lastSha: 'c0' }),
    );
    expect(compare).toHaveBeenCalledWith('c0', 'c2');
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith(
      { repo: 'ally-platform' },
      expect.objectContaining({ lastSha: 'c2' }),
    );
  });

  it('falls back to a plain baseline when master has no commit that old', async () => {
    const { svc, enqueue, save } = make(null, {
      backfillDays: 14,
      masterHead: jest.fn().mockResolvedValue('c2'),
      commitAtOrBefore: jest.fn().mockResolvedValue(null),
    });
    await expect(svc.reconcile()).resolves.toMatchObject({
      status: 'baseline',
    });
    expect(enqueue).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ lastSha: 'c2' }),
    );
  });
});

import { BadRequestException } from '@nestjs/common';
import { SessionItemStatus } from 'src/common/type/common.type';
import { TrackBucketSortService } from '../track-bucket-sort.service';
import { sanitizeBucketSortForLearner } from '../track-bucket-sort.sanitizer';
import { validateBucketSortContent } from '../track-structure.validator';
import { TrackItemType } from '../../type/track.type';
import {
  BucketSortContent,
  resolveBucketSortRound,
} from '../../type/bucket-sort.type';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: jest.fn(() => ({ error: jest.fn(), info: jest.fn() })),
  },
}));

const content = (): BucketSortContent => ({
  buckets: [
    { id: 'b1', label: 'Helps' },
    { id: 'b2', label: 'Harms' },
  ],
  items: [
    {
      id: 'i1',
      text: 'Reflect feelings',
      bucketId: 'b1',
      explanation: 'Why 1',
    },
    { id: 'i2', text: 'Give advice fast', bucketId: 'b2' },
  ],
});

describe('validateBucketSortContent', () => {
  it('accepts a well-formed sort', () => {
    expect(() => validateBucketSortContent(content(), 'T')).not.toThrow();
  });
  it('rejects an item pointing at a missing bucket', () => {
    const c = content();
    c.items[0].bucketId = 'nope';
    expect(() => validateBucketSortContent(c, 'T')).toThrow(
      BadRequestException,
    );
  });
  it('rejects a bucket nothing belongs in', () => {
    const c = content();
    c.items[1].bucketId = 'b1';
    expect(() => validateBucketSortContent(c, 'T')).toThrow(/no item belongs/);
  });
  it('rejects duplicate bucket names', () => {
    const c = content();
    c.buckets[1].label = ' helps ';
    expect(() => validateBucketSortContent(c, 'T')).toThrow(/both called/);
  });
});

describe('sanitizeBucketSortForLearner', () => {
  it('strips the key from unplaced items and is stable per seed', () => {
    const a = sanitizeBucketSortForLearner(content(), undefined, 's');
    const b = sanitizeBucketSortForLearner(content(), undefined, 's');
    expect(JSON.stringify(a)).not.toContain('Why 1');
    expect(JSON.stringify(a.items)).not.toContain('bucketId');
    expect(a.items).toEqual(b.items);
    expect(a.answered).toEqual({});
  });
  it('reveals the key only for placed items', () => {
    const out = sanitizeBucketSortForLearner(
      content(),
      { i1: { bucketId: 'b2', correct: false } },
      's',
    );
    expect(out.answered.i1).toEqual({
      correct: false,
      placedBucketId: 'b2',
      correctBucketId: 'b1',
      explanation: 'Why 1',
    });
    expect(out.answered.i2).toBeUndefined();
  });
});

describe('TrackBucketSortService', () => {
  const setup = (
    meta: any = {},
    status = SessionItemStatus.UNLOCKED,
    settings?: BucketSortContent['settings'],
  ) => {
    const progress = { id: 'p1', status, meta };
    const repo = { update: jest.fn() };
    const progressService = {
      completeItem: jest.fn().mockResolvedValue({ completed: true }),
    };
    const enrollment = {
      getPermittedItemProgress: jest.fn().mockResolvedValue({
        item: {
          type: TrackItemType.BUCKET_SORT,
          content: { ...content(), settings },
        },
        progress,
      }),
    };
    const service = new TrackBucketSortService(
      repo as any,
      enrollment as any,
      progressService as any,
    );
    return { service, repo, progressService };
  };

  it('returns the verdict and records the first placement', async () => {
    const { service, repo, progressService } = setup();
    const res = await service.checkPlacement('x', 'i1', 'b2');
    expect(res).toMatchObject({
      correct: false,
      correctBucketId: 'b1',
      explanation: 'Why 1',
      finished: false,
    });
    expect(repo.update.mock.calls[0][1].meta.bucketSortAnswers.i1).toEqual({
      bucketId: 'b2',
      correct: false,
    });
    expect(progressService.completeItem).not.toHaveBeenCalled();
  });

  it('does not let a wrong first guess be replaced', async () => {
    const { service, repo } = setup({
      bucketSortAnswers: { i1: { bucketId: 'b2', correct: false } },
    });
    const res = await service.checkPlacement('x', 'i1', 'b1');
    expect(res.correct).toBe(false);
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('completes when the last item is placed, whatever the score', async () => {
    const { service, repo, progressService } = setup({
      bucketSortAnswers: { i1: { bucketId: 'b2', correct: false } },
    });
    const res = await service.checkPlacement('x', 'i2', 'b2');
    expect(res).toMatchObject({ finished: true, firstTryPct: 50 });
    expect(repo.update.mock.calls[0][1].meta).toMatchObject({
      bucketSortBestFirstTryPct: 50,
      bucketSortRounds: 1,
    });
    expect(progressService.completeItem).toHaveBeenCalledWith('p1', {});
  });

  it('rejects unknown ids and mid-round restarts', async () => {
    const { service } = setup();
    await expect(service.checkPlacement('x', 'zz', 'b1')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.checkPlacement('x', 'i1', 'zz')).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.startNewRound('x')).rejects.toThrow(
      BadRequestException,
    );
  });

  // OPP-0915: a pass mark and attempt limit.
  describe('with a pass mark', () => {
    const halfRight = { i1: { bucketId: 'b2', correct: false } };

    it('does not complete a round below the pass mark, and says so', async () => {
      const { service, repo, progressService } = setup(
        { bucketSortAnswers: halfRight },
        SessionItemStatus.UNLOCKED,
        { passScore: 80, maxAttempts: 2 },
      );
      const res = await service.checkPlacement('x', 'i2', 'b2');
      expect(res).toMatchObject({
        finished: true,
        firstTryPct: 50,
        passScore: 80,
        passed: false,
        attemptsUsed: 1,
        maxAttempts: 2,
        exhausted: false,
        itemCompleted: false,
      });
      expect(progressService.completeItem).not.toHaveBeenCalled();
      expect(repo.update.mock.calls[0][1].meta.bucketSortRuns).toHaveLength(1);
    });

    it('completes a round that reaches the pass mark', async () => {
      const { service, progressService } = setup(
        { bucketSortAnswers: { i1: { bucketId: 'b1', correct: true } } },
        SessionItemStatus.UNLOCKED,
        { passScore: 80 },
      );
      const res = await service.checkPlacement('x', 'i2', 'b2');
      expect(res).toMatchObject({ passed: true, itemCompleted: true });
      expect(progressService.completeItem).toHaveBeenCalledWith('p1', {
        score: 100,
      });
    });

    it('reports exhausted on the last failed round and refuses another', async () => {
      const at = new Date().toISOString();
      const { service } = setup(
        { bucketSortAnswers: halfRight, bucketSortRuns: [{ score: 0, at }] },
        SessionItemStatus.UNLOCKED,
        { passScore: 80, maxAttempts: 2 },
      );
      const res = await service.checkPlacement('x', 'i2', 'b2');
      expect(res).toMatchObject({ passed: false, exhausted: true });
      expect(res.nextRoundAt).toEqual(expect.any(String));
    });

    it('refuses a new round, or a first placement, while out of attempts', async () => {
      const at = new Date().toISOString();
      const runs = [
        { score: 0, at },
        { score: 50, at },
      ];
      const settings = { passScore: 80, maxAttempts: 2 };
      const done = setup(
        {
          bucketSortAnswers: {
            i1: { bucketId: 'b2', correct: false },
            i2: { bucketId: 'b2', correct: true },
          },
          bucketSortRuns: runs,
        },
        SessionItemStatus.UNLOCKED,
        settings,
      );
      await expect(done.service.startNewRound('x')).rejects.toThrow(
        /used all attempts/,
      );
      const fresh = setup(
        { bucketSortAnswers: {}, bucketSortRuns: runs },
        SessionItemStatus.UNLOCKED,
        settings,
      );
      await expect(
        fresh.service.checkPlacement('x', 'i1', 'b1'),
      ).rejects.toThrow(/used all attempts/);
    });

    it('opens a fresh set of attempts after the cooldown', async () => {
      const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
      const { service, repo } = setup(
        {
          bucketSortAnswers: {},
          bucketSortRuns: [
            { score: 0, at: old },
            { score: 50, at: old },
          ],
        },
        SessionItemStatus.UNLOCKED,
        { passScore: 80, maxAttempts: 2 },
      );
      await service.checkPlacement('x', 'i1', 'b1');
      expect(repo.update).toHaveBeenCalled();
    });

    it('lets a completed item replay freely', async () => {
      const at = new Date().toISOString();
      const { service } = setup(
        {
          bucketSortAnswers: {
            i1: { bucketId: 'b1', correct: true },
            i2: { bucketId: 'b2', correct: true },
          },
          bucketSortRuns: [{ score: 100, at }],
        },
        SessionItemStatus.COMPLETED,
        { passScore: 80, maxAttempts: 1 },
      );
      await expect(service.startNewRound('x')).resolves.toEqual({
        success: true,
      });
    });
  });
});

describe('validateBucketSortContent settings', () => {
  it('accepts a pass mark and attempt limit', () => {
    expect(() =>
      validateBucketSortContent(
        { ...content(), settings: { passScore: 80, maxAttempts: 3 } },
        'T',
      ),
    ).not.toThrow();
  });
  it('rejects a pass mark outside 0-100 and zero attempts', () => {
    expect(() =>
      validateBucketSortContent(
        { ...content(), settings: { passScore: 120 } },
        'T',
      ),
    ).toThrow(/pass mark/);
    expect(() =>
      validateBucketSortContent(
        { ...content(), settings: { maxAttempts: 0 } },
        'T',
      ),
    ).toThrow(/attempts/);
  });
});

describe('resolveBucketSortRound', () => {
  const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
  it('is never exhausted without a limit or once completed', () => {
    const runs = [{ score: 0, at: at(0) }];
    expect(
      resolveBucketSortRound(runs, null, false, new Date()).exhausted,
    ).toBe(false);
    expect(resolveBucketSortRound(runs, 1, true, new Date()).exhausted).toBe(
      false,
    );
  });
  it('is exhausted at the limit until the cooldown passes', () => {
    expect(
      resolveBucketSortRound([{ score: 0, at: at(1000) }], 1, false, new Date())
        .exhausted,
    ).toBe(true);
    expect(
      resolveBucketSortRound(
        [{ score: 0, at: at(25 * 60 * 60 * 1000) }],
        1,
        false,
        new Date(),
      ),
    ).toMatchObject({ exhausted: false, attemptsUsed: 0 });
  });
});

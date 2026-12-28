import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SessionItemStatus } from 'src/common/type/common.type';
import { TrackEnrollment } from '../../entity/track-enrollment.entity';
import { TrackItemProgress } from '../../entity/track-item-progress.entity';
import { TrackItem } from '../../entity/track-item.entity';
import { TrackSection } from '../../entity/track-section.entity';
import {
  TrackItemCompletionCriteria,
  TrackItemCompletionLogic,
  TrackItemProgressMeta,
  TrackItemType,
} from '../../type/track.type';
import { TrackProgressService } from '../track-progress.service';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: jest.fn(() => ({
      error: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      debug: jest.fn(),
      log: jest.fn(),
    })),
  },
}));

/**
 * OPP-1050 "way forward": practice roleplay misses count only when the learner
 * took enough turns; after 3 counted misses they may mark it incomplete, which
 * unlocks the next item but keeps the course open until the roleplay passes.
 */
describe('TrackProgressService — roleplay way forward', () => {
  const SECTION_ID = 'sec-1';
  const ITEM_ID = 'item-1';
  const NEXT_ITEM_ID = 'item-2';
  const PROGRESS_ID = 'tip-1';
  const NEXT_PROGRESS_ID = 'tip-2';

  const trackItemProgressRepository = { findOne: jest.fn(), update: jest.fn() };
  const trackItemRepository = { findOne: jest.fn() };
  const txProgressRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    update: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
  };
  const txEnrollmentRepo = { findOne: jest.fn(), update: jest.fn() };
  const txItemRepo = { findOne: jest.fn(), find: jest.fn() };
  const txSectionRepo = { find: jest.fn() };
  const manager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === TrackItemProgress) return txProgressRepo;
      if (entity === TrackEnrollment) return txEnrollmentRepo;
      if (entity === TrackItem) return txItemRepo;
      if (entity === TrackSection) return txSectionRepo;
      throw new Error('Unexpected entity requested in transaction');
    }),
  };
  const dataSource = {
    transaction: jest.fn((cb: (m: typeof manager) => unknown) => cb(manager)),
    getRepository: jest.fn(),
  };
  const configService = {
    simulationPath: { simulationPathItemMinDurationForCompletion: '0' },
  };
  const eventEmitter = { emit: jest.fn() };

  const service = new TrackProgressService(
    dataSource as any,
    configService as any,
    eventEmitter as any,
    trackItemProgressRepository as any,
    trackItemRepository as any,
  );

  const practice: TrackItemCompletionCriteria = {
    completionLogic: TrackItemCompletionLogic.SCORE,
    minScore: 69,
  };

  const arrange = ({
    criteria = practice,
    meta = {},
    status = SessionItemStatus.UNLOCKED,
    nextStatus = SessionItemStatus.LOCKED,
    nextMeta = {},
    itemIsLast = false,
  }: {
    criteria?: TrackItemCompletionCriteria;
    meta?: TrackItemProgressMeta;
    status?: SessionItemStatus;
    nextStatus?: SessionItemStatus;
    nextMeta?: TrackItemProgressMeta;
    itemIsLast?: boolean;
  } = {}) => {
    const item = {
      id: ITEM_ID,
      trackId: 'track-1',
      trackSectionId: SECTION_ID,
      order: itemIsLast ? 2 : 1,
      type: TrackItemType.ROLEPLAY,
      completionCriteria: criteria,
    };
    const other = {
      ...item,
      id: NEXT_ITEM_ID,
      order: itemIsLast ? 1 : 2,
      completionCriteria: {},
    };
    const progress = {
      id: PROGRESS_ID,
      trackItemId: ITEM_ID,
      trackEnrollmentId: 'enr-1',
      userId: 7,
      status,
      attemptCount: 0,
      meta,
    };
    const otherProgress = {
      ...progress,
      id: NEXT_PROGRESS_ID,
      trackItemId: NEXT_ITEM_ID,
      status: nextStatus,
      meta: nextMeta,
    };
    trackItemProgressRepository.findOne.mockResolvedValue(progress);
    trackItemRepository.findOne.mockResolvedValue(item);
    txProgressRepo.findOne.mockResolvedValue(progress);
    txProgressRepo.find.mockResolvedValue([progress, otherProgress]);
    txEnrollmentRepo.findOne.mockResolvedValue({
      id: 'enr-1',
      userId: 7,
      tenantId: 'tenant-1',
      completedItems: 0,
      completedAt: null,
    });
    txItemRepo.findOne.mockResolvedValue(item);
    txItemRepo.find.mockResolvedValue([item, other]);
    txSectionRepo.find.mockResolvedValue([{ id: SECTION_ID, order: 1 }]);
  };

  const progressMetaWritten = (): TrackItemProgressMeta | undefined =>
    trackItemProgressRepository.update.mock.calls[0]?.[1]?.meta;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('counting attempts', () => {
    it('counts a miss with at least the default 10 learner turns', async () => {
      arrange();
      await service.handleRoleplayEnd({
        trackItemProgressId: PROGRESS_ID,
        scenarioSessionId: 'sess-1',
        score: 50,
        callDuration: 300_000,
        learnerTurns: 10,
      });
      const meta = progressMetaWritten();
      expect(meta?.countedFailedAttempts).toBe(1);
      expect(meta?.lastRoleplayAttempt).toMatchObject({
        learnerTurns: 10,
        scenarioSessionId: 'sess-1',
      });
    });

    it('does not count a short miss, but still records it', async () => {
      arrange({ meta: { countedFailedAttempts: 2 } });
      await service.handleRoleplayEnd({
        trackItemProgressId: PROGRESS_ID,
        score: 50,
        callDuration: 30_000,
        learnerTurns: 3,
      });
      const meta = progressMetaWritten();
      expect(meta?.countedFailedAttempts).toBe(2);
      expect(meta?.lastRoleplayAttempt?.learnerTurns).toBe(3);
    });

    it("uses the item's own minimum turns", async () => {
      arrange({ criteria: { ...practice, minTurnsToCountAttempt: 4 } });
      await service.handleRoleplayEnd({
        trackItemProgressId: PROGRESS_ID,
        score: 50,
        callDuration: 60_000,
        learnerTurns: 4,
      });
      expect(progressMetaWritten()?.countedFailedAttempts).toBe(1);
    });

    it('never counts assessment attempts', async () => {
      arrange({
        criteria: { ...practice, assessmentMode: true, minLearnerTurns: 1 },
      });
      await service.handleRoleplayEnd({
        trackItemProgressId: PROGRESS_ID,
        score: 50,
        callDuration: 300_000,
        learnerTurns: 20,
      });
      const written = txProgressRepo.update.mock.calls
        .concat(trackItemProgressRepository.update.mock.calls)
        .map((call) => call[1]?.meta?.countedFailedAttempts);
      expect(written.filter((v) => v !== undefined)).toEqual([]);
    });
  });

  describe('moveOnWithoutPassing', () => {
    it('unlocks the next item and stamps movedOnAt after 3 counted misses', async () => {
      arrange({ meta: { countedFailedAttempts: 3 } });
      const result = await service.moveOnWithoutPassing(PROGRESS_ID, 7);
      expect(result.unlockedItemIds).toEqual([NEXT_ITEM_ID]);
      expect(txProgressRepo.update).toHaveBeenCalledWith(PROGRESS_ID, {
        meta: expect.objectContaining({ movedOnAt: result.movedOnAt }),
      });
      expect(txProgressRepo.update).toHaveBeenCalledWith(NEXT_PROGRESS_ID, {
        status: SessionItemStatus.UNLOCKED,
      });
      // The roleplay itself stays open: it is never marked COMPLETED.
      expect(txProgressRepo.update).not.toHaveBeenCalledWith(
        PROGRESS_ID,
        expect.objectContaining({ status: SessionItemStatus.COMPLETED }),
      );
    });

    it('refuses before 3 counted misses', async () => {
      arrange({ meta: { countedFailedAttempts: 2 } });
      await expect(
        service.moveOnWithoutPassing(PROGRESS_ID, 7),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txProgressRepo.update).not.toHaveBeenCalled();
    });

    it('refuses an assessment roleplay', async () => {
      arrange({
        criteria: { ...practice, assessmentMode: true },
        meta: { countedFailedAttempts: 5 },
      });
      await expect(
        service.moveOnWithoutPassing(PROGRESS_ID, 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it("is not found for another learner's row", async () => {
      arrange({ meta: { countedFailedAttempts: 3 } });
      txProgressRepo.findOne.mockResolvedValue(null);
      await expect(
        service.moveOnWithoutPassing(PROGRESS_ID, 8),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(txProgressRepo.findOne).toHaveBeenCalledWith({
        where: { id: PROGRESS_ID, userId: 8 },
      });
    });

    it('is idempotent once moved on', async () => {
      arrange({
        meta: { countedFailedAttempts: 3, movedOnAt: '2026-12-24T10:00:00Z' },
      });
      const result = await service.moveOnWithoutPassing(PROGRESS_ID, 7);
      expect(result).toEqual({
        movedOnAt: '2026-12-24T10:00:00Z',
        unlockedItemIds: [],
      });
      expect(txProgressRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('course completion', () => {
    const trackCompletedWritten = () =>
      txEnrollmentRepo.update.mock.calls.some(
        (call) => call[1]?.completedAt !== undefined,
      );

    it('finishing the last item does not complete the course while a moved-on roleplay is open', async () => {
      // item-1 is the last item; item-2 (first) was moved on from, not passed.
      arrange({
        itemIsLast: true,
        nextStatus: SessionItemStatus.UNLOCKED,
        nextMeta: { movedOnAt: '2026-12-24T10:00:00Z' },
      });
      const result = await service.completeItem(PROGRESS_ID, { score: 80 });
      expect(result.trackCompleted).toBe(false);
      expect(trackCompletedWritten()).toBe(false);
    });

    it('passing a moved-on roleplay later completes the course when nothing else is left', async () => {
      arrange({
        meta: { movedOnAt: '2026-12-24T10:00:00Z', countedFailedAttempts: 3 },
        nextStatus: SessionItemStatus.COMPLETED,
      });
      const result = await service.completeItem(PROGRESS_ID, { score: 80 });
      expect(result.trackCompleted).toBe(true);
      expect(trackCompletedWritten()).toBe(true);
    });

    it('finishing the last item still completes the course when nothing was moved on from', async () => {
      arrange({ itemIsLast: true, nextStatus: SessionItemStatus.COMPLETED });
      const result = await service.completeItem(PROGRESS_ID, { score: 80 });
      expect(result.trackCompleted).toBe(true);
    });
  });
});

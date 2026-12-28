import { BadRequestException } from '@nestjs/common';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { LearnerTourController } from '../controller/learner-tour.controller';
import { LearnerTourService } from '../service/learner-tour.service';
import {
  LEARNER_TOUR_KEYS,
  isLearnerTourKey,
} from '../constants/learner-tour.constants';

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

/** Learner tours (OPP-0508). */
describe('learner tour keys', () => {
  it('has the welcome tour and one per kind of course item', () => {
    expect(LEARNER_TOUR_KEYS).toContain('welcome');
    expect(LEARNER_TOUR_KEYS).toContain('item:ROLEPLAY');
    expect(LEARNER_TOUR_KEYS).toContain('item:BUCKET_SORT');
    expect(LEARNER_TOUR_KEYS).toHaveLength(11);
  });

  it('knows only those', () => {
    expect(isLearnerTourKey('item:QUIZ')).toBe(true);
    expect(isLearnerTourKey('item:quiz')).toBe(false);
    expect(isLearnerTourKey('anything')).toBe(false);
  });
});

describe('LearnerTourService', () => {
  const execute = jest.fn();
  interface Builder {
    insert: () => Builder;
    into: () => Builder;
    values: jest.Mock;
    orIgnore: () => Builder;
    execute: jest.Mock;
  }
  const builder: Builder = {
    insert: () => builder,
    into: () => builder,
    values: jest.fn(() => builder),
    orIgnore: () => builder,
    execute,
  };
  const repo = {
    find: jest.fn(),
    delete: jest.fn(),
    createQueryBuilder: () => builder,
  };
  const service = new LearnerTourService(repo as any);

  beforeEach(() => jest.clearAllMocks());

  it('lists seen tours once each, sorted, dropping keys no release knows', async () => {
    repo.find.mockResolvedValue([
      { tourKey: 'item:QUIZ' },
      { tourKey: 'welcome' },
      { tourKey: 'item:RETIRED' },
    ]);
    await expect(service.seen(7)).resolves.toEqual({
      seen: ['item:QUIZ', 'welcome'],
    });
  });

  it('marks a tour seen for that user and answers with the new list', async () => {
    repo.find.mockResolvedValue([{ tourKey: 'welcome' }]);
    await expect(service.markSeen(7, 'welcome')).resolves.toEqual({
      seen: ['welcome'],
    });
    expect(builder.values).toHaveBeenCalledWith({
      userId: 7,
      tourKey: 'welcome',
    });
    expect(execute).toHaveBeenCalled();
  });

  it('replay clears only that user', async () => {
    await expect(service.reset(7)).resolves.toEqual({ seen: [] });
    expect(repo.delete).toHaveBeenCalledWith({ userId: 7 });
  });
});

describe('LearnerTourController', () => {
  const tours = { seen: jest.fn(), markSeen: jest.fn(), reset: jest.fn() };
  const controller = new LearnerTourController(tours as any);

  afterEach(() => jest.restoreAllMocks());

  it('refuses a tour it does not know, before touching the store', () => {
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(7 as any);
    expect(() => controller.markSeen('item:NOPE')).toThrow(BadRequestException);
    expect(tours.markSeen).not.toHaveBeenCalled();
  });

  it("acts on the signed-in user's own tours", async () => {
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(7 as any);
    await controller.markSeen('item:VIDEO');
    expect(tours.markSeen).toHaveBeenCalledWith(7, 'item:VIDEO');
  });
});

import { ConflictException } from '@nestjs/common';
import { RoadmapUpNextService } from '../roadmap-up-next.service';
import {
  RoadmapOpportunityStage,
  RoadmapOpportunityType,
} from '../../enum/roadmap-opportunity.enum';

/**
 * Up next no longer starts anything (ideas are planned and built from the
 * Roadmap); Put back still cancels an interview nobody has answered in.
 */
describe('RoadmapUpNextService', () => {
  const opportunity = (over: Record<string, any> = {}) => ({
    id: 'opp-1',
    code: 'OPP-0582',
    description: 'Review and sign-off before a course goes live\nMore detail',
    type: RoadmapOpportunityType.IDEA,
    stage: RoadmapOpportunityStage.PRIORITISED,
    builderSessionId: 'sess-1',
    ...over,
  });

  const build = (over: Record<string, any> = {}) => {
    const opportunityRepository = {
      findOne: jest.fn().mockResolvedValue(over.opportunity ?? opportunity()),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const builderSessionService = {
      cancelSession: jest.fn().mockResolvedValue({}),
    };
    const nowService = {
      inProgressCount: jest
        .fn()
        .mockResolvedValue({ inProgress: over.inProgress ?? 1, limit: 3 }),
      now: jest.fn().mockResolvedValue({
        sessions: over.sessions ?? [
          {
            id: 'sess-1',
            title: 'Review and sign-off',
            code: 'OPP-0582',
            putBackEligible: true,
          },
        ],
      }),
    };
    const historyService = { record: jest.fn().mockResolvedValue(null) };
    const liveService = { changed: jest.fn() };
    const service = new RoadmapUpNextService(
      opportunityRepository as never,
      builderSessionService as never,
      nowService as never,
      historyService as never,
      liveService as never,
    );
    return {
      service,
      opportunityRepository,
      builderSessionService,
      historyService,
    };
  };

  it('US-33: Up next offers nothing and says ideas are built from the Roadmap', async () => {
    const { service } = build();
    await expect(service.upNext()).resolves.toEqual({
      items: [],
      inProgress: 1,
      limit: 3,
      fromRoadmap: true,
    });
  });

  it('US-33: Start refuses, whatever the limit (ideas build from the Roadmap)', async () => {
    const { service } = build({ inProgress: 0 });
    await expect(service.start()).rejects.toBeInstanceOf(ConflictException);
  });

  it('puts an untouched interview back and leaves the stage alone', async () => {
    const { service, builderSessionService, opportunityRepository } = build();

    await expect(service.putBack(7, 'sess-1')).resolves.toEqual({
      ok: true,
      opportunityId: 'opp-1',
    });
    expect(builderSessionService.cancelSession).toHaveBeenCalledWith(
      'sess-1',
      7,
    );
    expect(opportunityRepository.update).toHaveBeenCalledWith(
      { id: 'opp-1' },
      expect.objectContaining({ builderSessionId: null }),
    );
    expect(opportunityRepository.update.mock.calls[0][1]).not.toHaveProperty(
      'stage',
    );
  });

  it('refuses to put back an interview with answers in it', async () => {
    const { service, builderSessionService } = build({
      sessions: [{ id: 'sess-1', title: 'x', putBackEligible: false }],
    });

    await expect(service.putBack(7, 'sess-1')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(builderSessionService.cancelSession).not.toHaveBeenCalled();
  });
});

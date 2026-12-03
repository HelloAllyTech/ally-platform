import { BadRequestException, ConflictException } from '@nestjs/common';
import { RoadmapStrategyGoalService } from '../roadmap-strategy-goal.service';
import { ROADMAP_RANK } from '../../constants/product-roadmap.constants';

const ACTOR = 7;

describe('RoadmapStrategyGoalService', () => {
  const buildService = (overrides: {
    goalCount?: number;
    existingByName?: unknown;
    weights?: Record<string, number>;
  }) => {
    const goalRepository = {
      count: jest.fn().mockResolvedValue(overrides.goalCount ?? 0),
      findOne: jest.fn().mockResolvedValue(overrides.existingByName ?? null),
      findAllOrdered: jest.fn().mockResolvedValue([]),
      create: jest.fn((x: unknown) => x),
      save: jest.fn(async (x: unknown) => ({ id: 'g1', ...(x as object) })),
      countUnassessed: jest.fn().mockResolvedValue(12),
      remove: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      getUnassessedCounts: jest.fn().mockResolvedValue({}),
    };
    const impactRepository = { count: jest.fn().mockResolvedValue(40) };
    const weightsRepository = {
      // A row as it stands in the database: it still carries the unused star columns (kept so the
      // schema and old rows stay valid), and nothing may read or write them.
      getWeights: jest.fn().mockResolvedValue({
        id: 1,
        votesWeight: 3,
        votersWeight: 3,
        effortWeight: 1,
        goalImpactWeight: 3,
        preferenceWeight: 3,
        starWeight: 3,
        prodDirectorUserId: 5,
        ...(overrides.weights ?? {}),
      }),
      save: jest.fn(async (x: unknown) => x),
      getRankBases: jest
        .fn()
        .mockResolvedValue({ maxScore: 10, maxVoters: 3, totalGoals: 4 }),
    };

    return {
      service: new RoadmapStrategyGoalService(
        goalRepository as never,
        impactRepository as never,
        weightsRepository as never,
      ),
      goalRepository,
      impactRepository,
      weightsRepository,
    };
  };

  it('reports how many opportunities a new goal just made unassessed', async () => {
    // Adding a goal grows the coverage denominator, so every score on the board drops until a
    // bulk run catches up. Returning the count is what lets the UI say so rather than letting
    // the board look as though it re-ranked on merit.
    const { service } = buildService({});

    await expect(service.createGoal(ACTOR, ' Ship faster ')).resolves.toEqual({
      goal: expect.objectContaining({ name: 'Ship faster' }),
      unassessed: 12,
    });
  });

  it('refuses a goal beyond the ceiling', async () => {
    const { service } = buildService({
      goalCount: ROADMAP_RANK.MAX_STRATEGY_GOALS,
    });

    await expect(service.createGoal(ACTOR, 'One more')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses a duplicate name', async () => {
    const { service } = buildService({ existingByName: { id: 'g0' } });

    await expect(service.createGoal(ACTOR, 'Existing')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reports the verdicts a delete throws away', async () => {
    // Deleting never blocks — the FK cascades and coverage recomputes correctly — but the
    // assessments cost money to produce and are not recoverable, so the count is surfaced.
    const { service, goalRepository } = buildService({});
    goalRepository.findOne.mockResolvedValue({ id: 'g1', name: 'Goal A' });

    await expect(service.deleteGoal(ACTOR, 'g1')).resolves.toEqual({
      discardedVerdicts: 40,
    });
  });

  it('rejects an all-zero weight set with a readable error, not a constraint violation', async () => {
    // The CHECK would surface as a 500. Clearing every input is an ordinary admin mistake.
    const { service, weightsRepository } = buildService({
      weights: {
        votesWeight: 0,
        votersWeight: 0,
        effortWeight: 0,
        goalImpactWeight: 0,
        preferenceWeight: 0,
      },
    });

    await expect(service.updateWeights(ACTOR, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(weightsRepository.save).not.toHaveBeenCalled();
  });

  it('rejects all-zero even though the unused starWeight is still above zero in the row', async () => {
    // The table's CHECK still sums starWeight (default 3), so it would let this through. The
    // star was removed on 2026-12-03 and must not count as a factor that keeps the rank alive.
    const { service, weightsRepository } = buildService({
      weights: {
        votesWeight: 3,
        votersWeight: 0,
        effortWeight: 0,
        goalImpactWeight: 0,
        preferenceWeight: 0,
        starWeight: 7,
      },
    });

    await expect(
      service.updateWeights(ACTOR, { votesWeight: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(weightsRepository.save).not.toHaveBeenCalled();
  });

  it('updates all four of the original weights at once and leaves the preference weight alone', async () => {
    const { service, weightsRepository } = buildService({});

    await expect(
      service.updateWeights(ACTOR, {
        votesWeight: 5,
        votersWeight: 2,
        effortWeight: 0,
        goalImpactWeight: 4,
      }),
    ).resolves.toEqual({
      votesWeight: 5,
      votersWeight: 2,
      effortWeight: 0,
      goalImpactWeight: 4,
      preferenceWeight: 3,
    });
    expect(weightsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        votesWeight: 5,
        votersWeight: 2,
        effortWeight: 0,
        goalImpactWeight: 4,
        preferenceWeight: 3,
      }),
    );
  });

  it('accepts a set where only the preference weight is above zero', async () => {
    const { service, weightsRepository } = buildService({
      weights: {
        votesWeight: 0,
        votersWeight: 0,
        effortWeight: 0,
        goalImpactWeight: 0,
        preferenceWeight: 0,
      },
    });

    await service.updateWeights(ACTOR, { preferenceWeight: 6 });

    expect(weightsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ preferenceWeight: 6, votesWeight: 0 }),
    );
  });

  it('patches one weight without restating the others', async () => {
    // PATCH semantics: two admins tuning different sliders must not overwrite each other.
    const { service, weightsRepository } = buildService({});

    await service.updateWeights(ACTOR, { effortWeight: 8 });

    expect(weightsRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        votesWeight: 3,
        votersWeight: 3,
        effortWeight: 8,
        goalImpactWeight: 3,
      }),
    );
  });

  it('ignores a starWeight or prodDirectorUserId sent by an older admin screen', async () => {
    // The validation pipe does not strip unknown keys, so these arrive on the body. They must not
    // reach the row, and must not count towards the total either.
    const { service, weightsRepository } = buildService({});

    await service.updateWeights(ACTOR, {
      effortWeight: 2,
      starWeight: 9,
      prodDirectorUserId: 8,
    } as never);

    const [saved] = weightsRepository.save.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(saved).toMatchObject({
      effortWeight: 2,
      starWeight: 3,
      prodDirectorUserId: 5,
    });
  });

  it('answers with the live weights only, never the unused star columns', async () => {
    const { service } = buildService({});

    const expected = {
      votesWeight: 3,
      votersWeight: 3,
      effortWeight: 1,
      goalImpactWeight: 3,
      preferenceWeight: 3,
    };
    await expect(service.getWeights()).resolves.toEqual(expected);
    await expect(
      service.updateWeights(ACTOR, { votesWeight: 3 }),
    ).resolves.toEqual(expected);
  });

  describe('rank context', () => {
    it('feeds the live weights into the rank context, without a star weight', async () => {
      const { service } = buildService({});
      const ctx = await service.getRankContext();
      expect(ctx.weights).toEqual({
        votesWeight: 3,
        votersWeight: 3,
        effortWeight: 1,
        goalImpactWeight: 3,
        preferenceWeight: 3,
      });
    });

    it('feeds preferenceWeight into the rank context', async () => {
      const { service } = buildService({ weights: { preferenceWeight: 4 } });
      const ctx = await service.getRankContext();
      expect(ctx.weights.preferenceWeight).toBe(4);
    });
  });
});

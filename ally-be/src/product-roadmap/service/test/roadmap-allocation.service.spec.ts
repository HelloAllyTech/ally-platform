import { Test, TestingModule } from '@nestjs/testing';
import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { RoadmapAllocationService } from '../roadmap-allocation.service';
import { RoadmapAllocationRepository } from 'src/product-opportunities/repository/roadmap-allocation.repository';
import { RoadmapVoteGrantRepository } from '../../repository/roadmap-vote-grant.repository';
import { RoadmapMultiplierService } from '../roadmap-multiplier.service';
import { RoadmapAllocation } from 'src/product-opportunities/entity/roadmap-allocation.entity';
import { RoadmapOpportunity } from 'src/product-opportunities/entity/roadmap-opportunity.entity';
import {
  RoadmapOpportunityStage,
  RoadmapOpportunityType,
} from 'src/product-opportunities/enum/roadmap-opportunity.enum';

const OPP_ID = '11111111-1111-1111-1111-111111111111';
const USER = 7;

describe('RoadmapAllocationService', () => {
  let service: RoadmapAllocationService;
  let manager: {
    findOne: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    remove: jest.Mock;
    query: jest.Mock;
  };
  let allocationRepository: { lockUser: jest.Mock };
  let grantRepository: {
    availableBalance: jest.Mock;
    consume: jest.Mock;
    refund: jest.Mock;
  };
  let multipliers: { multiplierFor: jest.Mock; getBreadthInTx: jest.Mock };

  /** An existing allocation row for this user/opportunity/period, or none. */
  const givenExistingAllocation = (
    votes: number | null,
    stage = RoadmapOpportunityStage.NEW,
    type = RoadmapOpportunityType.IDEA,
  ) =>
    manager.findOne.mockImplementation(async (entity: unknown) => {
      if (entity === RoadmapOpportunity) return { id: OPP_ID, stage, type };
      return votes === null ? null : { id: 'alloc-1', votes };
    });

  beforeEach(async () => {
    manager = {
      findOne: jest.fn(),
      save: jest.fn(async (a: unknown, b?: unknown) => b ?? a),
      create: jest.fn((_entity: unknown, data: unknown) => data),
      remove: jest.fn(),
      // The post-write priority-score recount.
      query: jest.fn(async () => [{ total: '0' }]),
    };

    const dataSource = {
      transaction: jest.fn(async (cb: (m: typeof manager) => unknown) =>
        cb(manager),
      ),
      manager,
    } as unknown as DataSource;

    allocationRepository = { lockUser: jest.fn() };
    grantRepository = {
      availableBalance: jest.fn(async () => 100),
      consume: jest.fn(),
      refund: jest.fn(),
    };

    multipliers = {
      multiplierFor: jest.fn(async () => 1),
      getBreadthInTx: jest.fn(async () => ({ multiplier: 1, qualifying: 0 })),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoadmapAllocationService,
        { provide: DataSource, useValue: dataSource },
        {
          provide: RoadmapAllocationRepository,
          useValue: allocationRepository,
        },
        { provide: RoadmapVoteGrantRepository, useValue: grantRepository },
        { provide: RoadmapMultiplierService, useValue: multipliers },
      ],
    }).compile();

    service = module.get(RoadmapAllocationService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('the voter watch (Roadmap v2, §4.8)', () => {
    it('adds a milestones watch after a vote commits', async () => {
      const watchOnVote = jest.fn().mockResolvedValue(undefined);
      (service as any).inbox = { watchOnVote };
      givenExistingAllocation(null);
      grantRepository.availableBalance.mockResolvedValue(40);

      await service.setVotes(USER, OPP_ID, 3);

      expect(watchOnVote).toHaveBeenCalledWith(USER, OPP_ID);
    });

    it('adds nothing when the vote is withdrawn or refused', async () => {
      const watchOnVote = jest.fn().mockResolvedValue(undefined);
      (service as any).inbox = { watchOnVote };
      givenExistingAllocation(30);
      await service.setVotes(USER, OPP_ID, 0);

      givenExistingAllocation(null);
      grantRepository.availableBalance.mockResolvedValue(1);
      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );

      expect(watchOnVote).not.toHaveBeenCalled();
    });
  });

  describe('the vote-grant balance', () => {
    it('allows spending exactly the available balance', async () => {
      givenExistingAllocation(null);
      grantRepository.availableBalance.mockResolvedValue(40);

      const result = await service.setVotes(USER, OPP_ID, 40);

      expect(result.votes).toBe(40);
      expect(grantRepository.consume).toHaveBeenCalledWith(manager, USER, 40);
    });

    it('rejects spending 1 more than available, and writes nothing', async () => {
      givenExistingAllocation(null);
      grantRepository.availableBalance.mockResolvedValue(40);

      await expect(service.setVotes(USER, OPP_ID, 41)).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      // The friendly path must refuse BEFORE touching the table — otherwise the DB trigger
      // answers instead and the client gets a 500-shaped error.
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.remove).not.toHaveBeenCalled();
      expect(grantRepository.consume).not.toHaveBeenCalled();
    });

    it('surfaces the live balance in the 422 body so the UI can show it', async () => {
      givenExistingAllocation(null);
      grantRepository.availableBalance.mockResolvedValue(15);

      await expect(service.setVotes(USER, OPP_ID, 20)).rejects.toMatchObject({
        response: { available: 15 },
      });
    });

    /**
     * THE REGRESSION CASE. Raising your own existing vote spends only the DELTA, not the new
     * total — if this were wrong (here, or in the DB trigger's
     * `id IS DISTINCT FROM NEW.id AND "opportunityId" IS DISTINCT FROM NEW."opportunityId"`
     * self-exclusion), a legitimate edit would fail or over-spend. Do not delete this test.
     */
    it('lets a user raise their own vote 40 -> 60, spending only the +20 delta', async () => {
      givenExistingAllocation(40);
      grantRepository.availableBalance.mockResolvedValue(20);

      const result = await service.setVotes(USER, OPP_ID, 60);

      expect(result.votes).toBe(60);
      expect(grantRepository.consume).toHaveBeenCalledWith(manager, USER, 20);
    });

    it('refunds a fresh grant when a user lowers their vote', async () => {
      givenExistingAllocation(50);

      await service.setVotes(USER, OPP_ID, 30);

      expect(grantRepository.refund).toHaveBeenCalledWith(manager, USER, 20);
      expect(grantRepository.consume).not.toHaveBeenCalled();
    });

    it('takes the advisory lock BEFORE reading the balance', async () => {
      givenExistingAllocation(null);
      const order: string[] = [];
      allocationRepository.lockUser.mockImplementation(async () => {
        order.push('lock');
      });
      // Only the PRE-CHECK read matters for this ordering assertion — setVotes also reads the
      // balance again afterwards to report it in the response, which is irrelevant here.
      grantRepository.availableBalance.mockImplementationOnce(async () => {
        order.push('balance');
        return 100;
      });

      await service.setVotes(USER, OPP_ID, 10);

      // Reversed, and two concurrent writes both read a stale balance and both pass the check.
      expect(order).toEqual(['lock', 'balance']);
    });

    it('writes the allocation row BEFORE consuming grants, so the trigger sees the pre-spend balance', async () => {
      givenExistingAllocation(null);
      const order: string[] = [];
      manager.save.mockImplementation(async () => {
        order.push('save');
      });
      grantRepository.consume.mockImplementation(async () => {
        order.push('consume');
      });

      await service.setVotes(USER, OPP_ID, 10);

      expect(order).toEqual(['save', 'consume']);
    });

    it('maps the DB trigger breach to a 409 rather than a 500', async () => {
      givenExistingAllocation(null);
      manager.save.mockRejectedValue(
        new Error(
          'ROADMAP_VOTE_BALANCE_EXCEEDED: user 7 wants 5 more votes but only 0 are available',
        ),
      );

      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('does not swallow unrelated errors', async () => {
      givenExistingAllocation(null);
      manager.save.mockRejectedValue(new Error('connection terminated'));

      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toThrow(
        'connection terminated',
      );
    });
  });

  describe('votes: 0', () => {
    it('deletes the row instead of storing a zero, and refunds the freed votes', async () => {
      givenExistingAllocation(30);

      await service.setVotes(USER, OPP_ID, 0);

      // "No vote" must have exactly one representation, or every SUM has to special-case zeros.
      expect(manager.remove).toHaveBeenCalledWith(RoadmapAllocation, {
        id: 'alloc-1',
        votes: 30,
      });
      expect(manager.save).not.toHaveBeenCalled();
      expect(grantRepository.refund).toHaveBeenCalledWith(manager, USER, 30);
    });

    it('is a no-op when there was no allocation', async () => {
      givenExistingAllocation(null);

      const result = await service.setVotes(USER, OPP_ID, 0);

      expect(manager.remove).not.toHaveBeenCalled();
      expect(grantRepository.consume).not.toHaveBeenCalled();
      expect(grantRepository.refund).not.toHaveBeenCalled();
      expect(result.votes).toBe(0);
    });
  });

  describe('the stage rule', () => {
    it.each([
      RoadmapOpportunityStage.RELEASED,
      RoadmapOpportunityStage.ARCHIVED,
    ])('rejects a vote on a %s opportunity with 409', async (stage) => {
      givenExistingAllocation(null, stage);

      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it("follows the idea's stage, not the legacy board stage: a prioritised idea nobody leads still takes votes", async () => {
      givenExistingAllocation(null, RoadmapOpportunityStage.PRIORITISED);
      await expect(service.setVotes(USER, OPP_ID, 5)).resolves.toMatchObject({
        votes: 5,
      });
    });

    it('locks a declined idea', async () => {
      manager.findOne.mockImplementation(async (entity: unknown) =>
        entity === RoadmapOpportunity
          ? {
              id: OPP_ID,
              stage: RoadmapOpportunityStage.NEW,
              type: RoadmapOpportunityType.IDEA,
              reviewState: 'declined',
            }
          : null,
      );
      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    describe('votes on an idea nobody will build can be taken back (US-16)', () => {
      const declinedWith = (
        votes: number,
        over: Record<string, unknown> = {},
      ) =>
        manager.findOne.mockImplementation(async (entity: unknown) =>
          entity === RoadmapOpportunity
            ? {
                id: OPP_ID,
                stage: RoadmapOpportunityStage.NEW,
                type: RoadmapOpportunityType.IDEA,
                reviewState: 'declined',
                ...over,
              }
            : { id: 'alloc-1', votes, weightedVotes: String(votes) },
        );

      it('withdraws votes from a declined idea and refunds them', async () => {
        declinedWith(3);
        await expect(service.setVotes(USER, OPP_ID, 0)).resolves.toMatchObject({
          votes: 0,
        });
        expect(manager.remove).toHaveBeenCalled();
        expect(grantRepository.refund).toHaveBeenCalledWith(manager, USER, 3);
      });

      it('withdraws from an archived (closed) idea too', async () => {
        declinedWith(2, {
          reviewState: 'accepted',
          stage: RoadmapOpportunityStage.ARCHIVED,
        });
        await expect(service.setVotes(USER, OPP_ID, 1)).resolves.toMatchObject({
          votes: 1,
        });
        expect(grantRepository.refund).toHaveBeenCalledWith(manager, USER, 1);
      });

      it('still refuses adding votes to it', async () => {
        declinedWith(3);
        await expect(service.setVotes(USER, OPP_ID, 4)).rejects.toBeInstanceOf(
          ConflictException,
        );
        expect(grantRepository.consume).not.toHaveBeenCalled();
      });

      it('keeps votes on a released idea: they are the record of what got it there', async () => {
        declinedWith(3, {
          reviewState: 'accepted',
          stage: RoadmapOpportunityStage.RELEASED,
        });
        await expect(service.setVotes(USER, OPP_ID, 0)).rejects.toBeInstanceOf(
          ConflictException,
        );
      });
    });

    it('locks an idea once a lead holds it, and one whose plan is closed', async () => {
      manager.findOne.mockImplementation(async (entity: unknown) =>
        entity === RoadmapOpportunity
          ? {
              id: OPP_ID,
              stage: RoadmapOpportunityStage.NEW,
              type: RoadmapOpportunityType.IDEA,
              builderSessionId: 's1',
            }
          : null,
      );
      manager.query.mockResolvedValueOnce([{ leadUserId: 7, closed: null }]);
      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
      manager.query.mockResolvedValueOnce([
        { leadUserId: null, closed: { at: 'x' } },
      ]);
      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('takes votes on a new idea nobody leads', async () => {
      givenExistingAllocation(null, RoadmapOpportunityStage.NEW);
      await expect(service.setVotes(USER, OPP_ID, 5)).resolves.toMatchObject({
        votes: 5,
      });
    });

    it('404s for an unknown opportunity', async () => {
      manager.findOne.mockResolvedValue(null);
      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('the bug-type rule', () => {
    it('rejects a vote on a bug opportunity with 409, even in the new stage', async () => {
      givenExistingAllocation(
        null,
        RoadmapOpportunityStage.NEW,
        RoadmapOpportunityType.BUG,
      );

      await expect(service.setVotes(USER, OPP_ID, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('allows a vote on a new, non-bug opportunity', async () => {
      givenExistingAllocation(
        null,
        RoadmapOpportunityStage.NEW,
        RoadmapOpportunityType.IDEA,
      );
      await expect(service.setVotes(USER, OPP_ID, 5)).resolves.toMatchObject({
        votes: 5,
      });
    });
  });

  describe('the period key', () => {
    it('is server-computed and never taken from the caller', async () => {
      givenExistingAllocation(null);

      const result = await service.setVotes(USER, OPP_ID, 5);

      // Shape only — the exact month depends on the clock. The point is that setVotes takes no
      // periodKey argument at all, so historical periods are read-only by construction. That
      // closes the source's hole where RLS allowed a write to ANY period_key while the score
      // sums every period forever.
      expect(result.periodKey).toMatch(/^\d{4}-(0[1-9]|1[0-2])$/);
      expect(service.setVotes).toHaveLength(3); // (userId, opportunityId, votes)
    });
  });

  describe('getBudget', () => {
    it('reports the live available balance', async () => {
      grantRepository.availableBalance.mockResolvedValue(27);

      const budget = await service.getBudget(USER);

      expect(budget).toMatchObject({ available: 27 });
    });
  });
  describe('breadth weighting (frozen at cast time)', () => {
    const savedRow = () => {
      const calls = manager.save.mock.calls;
      const last = calls[calls.length - 1];
      return last?.[1] ?? last?.[0];
    };

    it('weights new votes by the multiplier at cast time', async () => {
      givenExistingAllocation(null);
      multipliers.multiplierFor.mockResolvedValue(1.2);

      await service.setVotes(USER, OPP_ID, 5);

      const row = savedRow();
      expect(row.votes).toBe(5);
      expect(Number(row.weightedVotes)).toBeCloseTo(6, 3);
      expect(row.lastIncreasedAt).toBeInstanceOf(Date);
    });

    it('weights only the ADDED votes; earlier votes keep their weight', async () => {
      manager.findOne.mockImplementation(async (entity: unknown) =>
        entity === RoadmapOpportunity
          ? {
              id: OPP_ID,
              stage: RoadmapOpportunityStage.NEW,
              type: RoadmapOpportunityType.IDEA,
            }
          : {
              id: 'a',
              votes: 4,
              weightedVotes: '4.000',
              lastIncreasedAt: null,
            },
      );
      multipliers.multiplierFor.mockResolvedValue(1.3);

      await service.setVotes(USER, OPP_ID, 6);

      expect(Number(savedRow().weightedVotes)).toBeCloseTo(4 + 2 * 1.3, 3);
    });

    it('removes votes at the row average weight, without touching lastIncreasedAt', async () => {
      const last = new Date('2026-11-01T00:00:00Z');
      manager.findOne.mockImplementation(async (entity: unknown) =>
        entity === RoadmapOpportunity
          ? {
              id: OPP_ID,
              stage: RoadmapOpportunityStage.NEW,
              type: RoadmapOpportunityType.IDEA,
            }
          : {
              id: 'a',
              votes: 4,
              weightedVotes: '5.000',
              lastIncreasedAt: last,
            },
      );

      await service.setVotes(USER, OPP_ID, 2);

      expect(Number(savedRow().weightedVotes)).toBeCloseTo(2.5, 3);
      expect(savedRow().lastIncreasedAt).toBe(last);
      // A decrease never asks for the multiplier.
      expect(multipliers.multiplierFor).not.toHaveBeenCalled();
    });

    it('returns the multiplier and qualifying count from the vote response', async () => {
      givenExistingAllocation(null);
      multipliers.getBreadthInTx.mockResolvedValue({
        multiplier: 1.15,
        qualifying: 4,
      });

      const result = await service.setVotes(USER, OPP_ID, 1);

      expect(result.multiplier).toBe(1.15);
      expect(result.qualifying).toBe(4);
    });
  });
});

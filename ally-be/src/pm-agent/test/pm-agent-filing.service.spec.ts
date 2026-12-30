import { BadRequestException } from '@nestjs/common';
import { RoadmapOpportunityStage } from 'src/product-opportunities/enum/roadmap-opportunity.enum';
import { PmAgentFilingService } from '../service/pm-agent-filing.service';
import { PM_ROADMAP_READINESS_IDS } from '../gate/pm-critic';
import {
  PmCardStatus,
  PmDecision,
  PmOutboxStatus,
  PmOutboxStep,
} from '../enum/pm-agent.enum';
import {
  FakeCardRepository,
  FakeClock,
  FakeOutboxRepository,
  makeCard,
} from './pm-agent.fakes';

/**
 * Accept → roadmap: the outbox worker files an accepted card as a Product Manager Agent
 * opportunity, stops in front of a person when it should, never files twice, and the
 * reconcile follows the opportunity's roadmap stage afterwards.
 */
describe('PmAgentFilingService', () => {
  let clock: FakeClock;
  let cards: FakeCardRepository;
  let outbox: FakeOutboxRepository;
  let outcomes: {
    flag: jest.Mock;
    manager: object;
    recordDecisionWith: jest.Mock;
    recordDecisionIfAbsent: jest.Mock;
  };
  let laneStats: { bump: jest.Mock };
  let roadmap: Record<string, jest.Mock>;
  let events: { cardUpdated: jest.Mock };
  let impact: { onReleased: jest.Mock };
  let regrader: { regrade: jest.Mock };
  let notices: { cardStuck: jest.Mock };
  let service: PmAgentFilingService;
  const ADMIN = 7;
  const graded = {
    readiness: {
      criteria: [...PM_ROADMAP_READINESS_IDS],
      failed: [],
      gradedAt: '2026-11-17T00:00:00.000Z',
    },
  };

  beforeEach(() => {
    clock = new FakeClock();
    cards = new FakeCardRepository(clock);
    outbox = new FakeOutboxRepository(clock);
    outcomes = {
      flag: jest.fn(),
      manager: {},
      recordDecisionWith: jest.fn().mockResolvedValue(undefined),
      recordDecisionIfAbsent: jest.fn().mockResolvedValue(true),
    };
    laneStats = { bump: jest.fn().mockResolvedValue(undefined) };
    roadmap = {
      findFiledForCard: jest.fn().mockResolvedValue(null),
      productGoalExists: jest.fn().mockResolvedValue(true),
      findDuplicates: jest.fn().mockResolvedValue([]),
      file: jest.fn().mockResolvedValue({ id: 'opp-1', code: 'OPP-0901' }),
      getOpportunities: jest.fn().mockResolvedValue(new Map()),
    };
    events = { cardUpdated: jest.fn() };
    impact = { onReleased: jest.fn().mockResolvedValue(undefined) };
    regrader = { regrade: jest.fn() };
    notices = { cardStuck: jest.fn().mockResolvedValue(undefined) };
    service = new PmAgentFilingService(
      cards as never,
      outbox as never,
      outcomes as never,
      laneStats as never,
      roadmap as never,
      events as never,
      impact as never,
      regrader as never,
      notices as never,
    );
  });

  afterEach(() => clock.restore());

  /** An accepted card whose undo window has closed. */
  const accepted = async (over: Record<string, any> = {}) => {
    const card = cards.add(
      makeCard({
        status: PmCardStatus.ACCEPTED_PENDING,
        undoUntil: new Date(clock.now - 1),
        decidedBy: ADMIN,
        roadmapFiling: graded,
        ...over,
      }),
    );
    await outbox.insertWith(null, {
      cardId: card.id,
      dueAt: new Date(clock.now - 1),
      createdBy: ADMIN,
    });
    return card;
  };

  describe('filing', () => {
    it('does nothing before the undo window closes', async () => {
      const card = cards.add(
        makeCard({
          status: PmCardStatus.ACCEPTED_PENDING,
          undoUntil: new Date(clock.now + 10_000),
          roadmapFiling: graded,
        }),
      );
      await outbox.insertWith(null, {
        cardId: card.id,
        dueAt: new Date(clock.now + 10_000),
        createdBy: ADMIN,
      });

      expect(await service.drain()).toBe(0);
      expect(roadmap.file).not.toHaveBeenCalled();
    });

    it('files the drafted entry as written, by the accepting admin, and marks the card filed', async () => {
      const card = await accepted();

      await service.drain();

      const opportunity = card.payload.opportunity;
      expect(roadmap.findDuplicates).toHaveBeenCalledWith(
        opportunity.description,
        opportunity.productGoal,
      );
      expect(roadmap.file).toHaveBeenCalledWith({
        userId: ADMIN,
        cardId: card.id,
        title: card.title,
        description: opportunity.description,
        productGoal: opportunity.productGoal,
        effort: opportunity.effort,
      });
      expect(cards.get(card.id)).toMatchObject({
        status: PmCardStatus.FILED,
        roadmapOpportunityId: 'opp-1',
      });
      expect(outbox.forCard(card.id)).toMatchObject({
        status: PmOutboxStatus.DONE,
        step: PmOutboxStep.DONE,
      });
      expect(events.cardUpdated).toHaveBeenCalledWith(card.id);
    });

    it('adopts an opportunity already filed for the card instead of filing it twice', async () => {
      const card = await accepted();
      roadmap.findFiledForCard.mockResolvedValue('opp-earlier');

      await service.drain();

      expect(roadmap.file).not.toHaveBeenCalled();
      expect(cards.get(card.id)).toMatchObject({
        status: PmCardStatus.FILED,
        roadmapOpportunityId: 'opp-earlier',
      });
    });

    it('stops on a roadmap duplicate, keeps what matched, and files after File anyway', async () => {
      const card = await accepted();
      const duplicates = [
        { id: 'opp-7', code: 'OPP-0007', reason: 'Same streak chip' },
      ];
      roadmap.findDuplicates.mockResolvedValue(duplicates);

      await service.drain();

      expect(roadmap.file).not.toHaveBeenCalled();
      expect(cards.get(card.id)).toMatchObject({
        status: PmCardStatus.NEEDS_ATTENTION,
        roadmapFiling: { ...graded, duplicates },
      });
      expect(cards.get(card.id).needsYouReason).toContain('OPP-0007');
      expect(outbox.forCard(card.id)!.status).toBe(PmOutboxStatus.FAILED);

      // File anyway (PmAgentCardService.fileAnyway): override recorded, row reopened.
      await cards.transition({
        cardId: card.id,
        from: [PmCardStatus.NEEDS_ATTENTION],
        to: PmCardStatus.QUEUED,
        patch: {
          roadmapFiling: {
            ...cards.get(card.id).roadmapFiling,
            fileAnyway: { by: ADMIN, at: clock.date().toISOString() },
          },
        },
        event: { type: 'file_anyway', actorUserId: ADMIN },
      });
      await outbox.reopen(card.id, PmOutboxStep.FILE_ROADMAP, ADMIN);
      roadmap.findDuplicates.mockClear();

      await service.drain();

      expect(roadmap.findDuplicates).not.toHaveBeenCalled();
      expect(roadmap.file).toHaveBeenCalledTimes(1);
      expect(cards.get(card.id).status).toBe(PmCardStatus.FILED);
    });

    it.each([
      [
        'a checklist that changed after grading',
        {
          roadmapFiling: {
            readiness: { criteria: ['pain_or_gain'], failed: [] },
          },
        },
        /checklist changed/,
      ],
      ['a card never graded', { roadmapFiling: null }, /checklist changed/],
    ])(
      'with no way to re-grade, stops for %s',
      async (_label, over, reason) => {
        const bare = new PmAgentFilingService(
          cards as never,
          outbox as never,
          outcomes as never,
          laneStats as never,
          roadmap as never,
          events as never,
          impact as never,
        );
        const card = await accepted(over);

        await bare.drain();

        expect(roadmap.file).not.toHaveBeenCalled();
        expect(cards.get(card.id).status).toBe(PmCardStatus.NEEDS_ATTENTION);
        expect(cards.get(card.id).needsYouReason).toMatch(reason);
      },
    );

    describe('a checklist that changed since the card was graded (US-46)', () => {
      const stale = {
        roadmapFiling: {
          readiness: { criteria: ['pain_or_gain'], failed: [] },
        },
      };
      const regraded = (failed: string[]) => ({
        status: 'graded',
        criteria: [...PM_ROADMAP_READINESS_IDS],
        failed,
        gradedAt: '2026-11-28T00:00:00.000Z',
      });

      it("re-grades against today's checklist and files when the card still meets it", async () => {
        const card = await accepted(stale);
        regrader.regrade.mockResolvedValue(regraded([]));

        await service.drain();

        expect(regrader.regrade).toHaveBeenCalledTimes(1);
        expect(roadmap.file).toHaveBeenCalledTimes(1);
        expect(cards.get(card.id)).toMatchObject({
          status: PmCardStatus.FILED,
          roadmapFiling: {
            readiness: {
              criteria: [...PM_ROADMAP_READINESS_IDS],
              failed: [],
            },
          },
        });
      });

      it('stops naming what is not met when the card fails the new checklist, and Retry re-grades again', async () => {
        const card = await accepted(stale);
        regrader.regrade.mockResolvedValue(regraded(['strategic_fit']));

        await service.drain();

        expect(roadmap.file).not.toHaveBeenCalled();
        expect(cards.get(card.id).status).toBe(PmCardStatus.NEEDS_ATTENTION);
        expect(cards.get(card.id).needsYouReason).toMatch(
          /Serves a named Ally goal/,
        );
        expect(notices.cardStuck).toHaveBeenCalled();

        // Retry: the checklist is met this time.
        regrader.regrade.mockResolvedValue(regraded([]));
        await cards.transition({
          cardId: card.id,
          from: [PmCardStatus.NEEDS_ATTENTION],
          to: PmCardStatus.QUEUED,
          event: { type: 'retried', actorUserId: ADMIN },
        });
        await outbox.reopen(card.id, PmOutboxStep.FILE_ROADMAP, ADMIN);

        await service.drain();

        expect(regrader.regrade).toHaveBeenCalledTimes(2);
        expect(cards.get(card.id).status).toBe(PmCardStatus.FILED);
      });

      it('parks the row for a retry when the re-check cannot run, instead of stopping', async () => {
        const card = await accepted(stale);
        regrader.regrade.mockResolvedValue({
          status: 'unavailable',
          error: 'provider down',
        });

        await service.drain();

        expect(cards.get(card.id).status).toBe(PmCardStatus.QUEUED);
        expect(outbox.forCard(card.id)!.status).toBe(PmOutboxStatus.WAITING);
      });
    });

    it('credits the accept to learning only once the card is filed (US-46)', async () => {
      const stuck = await accepted();
      roadmap.productGoalExists.mockResolvedValue(false);
      await service.drain();
      expect(cards.get(stuck.id).status).toBe(PmCardStatus.NEEDS_ATTENTION);
      expect(outcomes.recordDecisionWith).not.toHaveBeenCalled();
      expect(laneStats.bump).not.toHaveBeenCalledWith(
        'category',
        stuck.category,
        'accepted',
      );

      const ok = await accepted();
      roadmap.productGoalExists.mockResolvedValue(true);
      await service.drain();
      expect(cards.get(ok.id).status).toBe(PmCardStatus.FILED);
      expect(outcomes.recordDecisionWith).toHaveBeenCalledWith(
        outcomes.manager,
        expect.objectContaining({ cardId: ok.id, undone: false }),
      );
      expect(laneStats.bump).toHaveBeenCalledWith(
        'category',
        ok.category,
        'accepted',
      );
    });

    it('files an auto-filed card as the agent, with no accept credited to learning', async () => {
      // As PmAgentPipelineStore.persistCard writes it: queued, outbox due now, nobody decided.
      const card = cards.add(
        makeCard({ status: PmCardStatus.QUEUED, roadmapFiling: graded }),
      );
      await outbox.insertWith(null, {
        cardId: card.id,
        dueAt: new Date(clock.now),
        createdBy: 0,
      });

      expect(await service.drain()).toBe(1);

      expect(roadmap.file).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 0, cardId: card.id }),
      );
      expect(cards.get(card.id)).toMatchObject({
        status: PmCardStatus.FILED,
        roadmapOpportunityId: 'opp-1',
        decidedBy: null,
      });
      expect(outcomes.recordDecisionWith).not.toHaveBeenCalled();
      expect(laneStats.bump).not.toHaveBeenCalled();
    });

    it('stops when the product goal is no longer on the roadmap', async () => {
      const card = await accepted();
      roadmap.productGoalExists.mockResolvedValue(false);

      await service.drain();

      expect(cards.get(card.id).needsYouReason).toMatch(
        /no longer on the roadmap/,
      );
    });

    it("stops with the roadmap's own reason when it refuses the filing", async () => {
      const card = await accepted();
      roadmap.file.mockRejectedValue(
        new BadRequestException(
          'This opportunity is not ready to file yet (size).',
        ),
      );

      await service.drain();

      expect(cards.get(card.id)).toMatchObject({
        status: PmCardStatus.NEEDS_ATTENTION,
      });
      expect(cards.get(card.id).needsYouReason).toContain(
        'not ready to file yet',
      );
    });

    it('parks a transient failure for a retry instead of stopping', async () => {
      const card = await accepted();
      roadmap.file.mockRejectedValue(new Error('connection reset'));

      await service.drain();

      expect(cards.get(card.id).status).toBe(PmCardStatus.QUEUED);
      expect(outbox.forCard(card.id)).toMatchObject({
        status: PmOutboxStatus.WAITING,
        lastError: 'connection reset',
      });
    });

    it('cancels the row when the card was undone in the meantime', async () => {
      const card = await accepted({ status: PmCardStatus.OPEN });

      await service.drain();

      expect(roadmap.file).not.toHaveBeenCalled();
      expect(outbox.forCard(card.id)!.status).toBe(PmOutboxStatus.CANCELLED);
    });
  });

  describe('reconcile', () => {
    /** A card a person accepted, now filed. */
    const filed = (over: Record<string, any> = {}) =>
      cards.add(
        makeCard({
          status: PmCardStatus.FILED,
          roadmapOpportunityId: 'opp-1',
          decidedBy: ADMIN,
          ...over,
        }),
      );
    const view = (over: Record<string, any>) =>
      new Map([
        [
          'opp-1',
          {
            id: 'opp-1',
            code: 'OPP-0901',
            stage: RoadmapOpportunityStage.NEW,
            shownStage: 'accepted',
            releasedAt: null,
            liveAt: null,
            deleted: false,
            ...over,
          },
        ],
      ]);

    it('leaves a card filed while its opportunity is new or prioritised', async () => {
      const card = filed();
      roadmap.getOpportunities.mockResolvedValue(
        view({ stage: RoadmapOpportunityStage.PRIORITISED }),
      );

      expect(await service.reconcile()).toBe(0);
      expect(cards.get(card.id).status).toBe(PmCardStatus.FILED);
    });

    it('a release counts as shipped and starts the impact checks at the release time', async () => {
      const card = filed();
      const releasedAt = new Date('2026-12-01T10:00:00Z');
      roadmap.getOpportunities.mockResolvedValue(
        view({ stage: RoadmapOpportunityStage.RELEASED, releasedAt }),
      );

      expect(await service.reconcile()).toBe(1);

      expect(cards.get(card.id).status).toBe(PmCardStatus.RELEASED);
      expect(outcomes.flag).toHaveBeenCalledWith(card.id, { released: true });
      expect(laneStats.bump).toHaveBeenCalledWith(
        'category',
        card.category,
        'shipped',
      );
      expect(impact.onReleased).toHaveBeenCalledWith(
        expect.objectContaining({ id: card.id }),
        releasedAt,
      );
    });

    it('anchors the impact checks to when the change went live, not the Released click (US-53)', async () => {
      filed();
      const releasedAt = new Date('2026-12-05T10:00:00Z'); // the late click
      const liveAt = new Date('2026-12-01T10:00:00Z'); // the deploy
      roadmap.getOpportunities.mockResolvedValue(
        view({ stage: RoadmapOpportunityStage.RELEASED, releasedAt, liveAt }),
      );

      await service.reconcile();

      expect(impact.onReleased).toHaveBeenCalledWith(expect.anything(), liveAt);
    });

    it.each(['declined', 'closed'])(
      'an idea the Roadmap shows as %s reads as not pursued, so the decline reaches the card (US-20)',
      async (shownStage) => {
        const card = filed();
        roadmap.getOpportunities.mockResolvedValue(view({ shownStage }));

        expect(await service.reconcile()).toBe(1);

        expect(cards.get(card.id).status).toBe(PmCardStatus.ROADMAP_ARCHIVED);
        expect(outcomes.flag).toHaveBeenCalledWith(card.id, {
          roadmapArchived: true,
        });
      },
    );

    it('brings a declined card back to filed when the Owner reopens or undoes the decline (US-15 with US-20)', async () => {
      const card = filed({ status: PmCardStatus.ROADMAP_ARCHIVED });
      roadmap.getOpportunities.mockResolvedValue(
        view({ shownStage: 'submitted' }),
      );

      expect(await service.reconcile()).toBe(1);

      expect(cards.get(card.id).status).toBe(PmCardStatus.FILED);
      expect(outcomes.flag).toHaveBeenCalledWith(card.id, {
        roadmapArchived: false,
      });
    });

    it.each([
      ['still declined', view({ shownStage: 'declined' })],
      ['removed', view({ deleted: true })],
      ['gone', new Map()],
    ])(
      'leaves an archived card archived while its idea is %s',
      async (_l, rows) => {
        const card = filed({ status: PmCardStatus.ROADMAP_ARCHIVED });
        roadmap.getOpportunities.mockResolvedValue(rows);

        expect(await service.reconcile()).toBe(0);
        expect(cards.get(card.id).status).toBe(PmCardStatus.ROADMAP_ARCHIVED);
        expect(outcomes.flag).not.toHaveBeenCalled();
      },
    );

    it('visits every filed card, not only the first page (US-53)', async () => {
      for (let i = 0; i < 205; i++) {
        cards.add(
          makeCard({
            id: `card-${String(i).padStart(4, '0')}`,
            status: PmCardStatus.FILED,
            roadmapOpportunityId: 'opp-1',
          }),
        );
      }
      roadmap.getOpportunities.mockResolvedValue(
        view({ shownStage: 'declined' }),
      );

      expect(await service.reconcile()).toBe(205);
      expect(roadmap.getOpportunities).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['archived', view({ stage: RoadmapOpportunityStage.ARCHIVED })],
      ['removed', view({ deleted: true })],
      ['gone', new Map()],
    ])(
      'an opportunity %s on the roadmap is a soft negative',
      async (_l, rows) => {
        const card = filed();
        roadmap.getOpportunities.mockResolvedValue(rows);

        await service.reconcile();

        expect(cards.get(card.id).status).toBe(PmCardStatus.ROADMAP_ARCHIVED);
        expect(outcomes.flag).toHaveBeenCalledWith(card.id, {
          roadmapArchived: true,
        });
        expect(impact.onReleased).not.toHaveBeenCalled();
      },
    );

    describe("an auto-filed card learns from the Owner's review", () => {
      const REVIEWER = 42;
      const reviewedAt = new Date('2026-11-18T03:00:00.000Z');
      const autoFiled = (over: Record<string, any> = {}) =>
        filed({ decidedBy: null, ...over });

      it('an accepted review is recorded once as ACCEPTED, by the reviewer', async () => {
        const card = autoFiled();
        roadmap.getOpportunities.mockResolvedValue(
          view({
            reviewState: 'accepted',
            reviewedBy: REVIEWER,
            reviewedAt,
          }),
        );

        expect(await service.reconcile()).toBe(1);

        expect(outcomes.recordDecisionIfAbsent).toHaveBeenCalledWith(
          expect.objectContaining({
            cardId: card.id,
            decision: PmDecision.ACCEPTED,
            decidedBy: REVIEWER,
            decidedAt: reviewedAt,
            // openedAt 2026-11-17T03:00Z → reviewed a day later.
            decisionLatencyMs: 24 * 60 * 60 * 1000,
            released: false,
            roadmapArchived: false,
          }),
        );
        expect(laneStats.bump).toHaveBeenCalledWith(
          'category',
          card.category,
          'accepted',
        );
        expect(cards.get(card.id).status).toBe(PmCardStatus.FILED);

        // The next tick sees the row already there: no second count.
        outcomes.recordDecisionIfAbsent.mockResolvedValue(false);
        laneStats.bump.mockClear();
        expect(await service.reconcile()).toBe(0);
        expect(laneStats.bump).not.toHaveBeenCalled();
      });

      it('an idea moved past review without one (planning) counts as ACCEPTED', async () => {
        autoFiled();
        roadmap.getOpportunities.mockResolvedValue(
          view({ reviewState: null, shownStage: 'planning' }),
        );

        await service.reconcile();

        expect(outcomes.recordDecisionIfAbsent).toHaveBeenCalledWith(
          expect.objectContaining({ decision: PmDecision.ACCEPTED }),
        );
      });

      it('a declined review is REJECTED, written with the archived flag before the card moves', async () => {
        const card = autoFiled();
        roadmap.getOpportunities.mockResolvedValue(
          view({
            reviewState: 'declined',
            shownStage: 'declined',
            reviewedBy: REVIEWER,
            reviewedAt,
          }),
        );

        expect(await service.reconcile()).toBe(1);

        expect(outcomes.recordDecisionIfAbsent).toHaveBeenCalledWith(
          expect.objectContaining({
            decision: PmDecision.REJECTED,
            decidedBy: REVIEWER,
            roadmapArchived: true,
          }),
        );
        expect(laneStats.bump).toHaveBeenCalledWith(
          'category',
          card.category,
          'rejected',
        );
        expect(cards.get(card.id).status).toBe(PmCardStatus.ROADMAP_ARCHIVED);
        expect(outcomes.flag).toHaveBeenCalledWith(card.id, {
          roadmapArchived: true,
        });
      });

      it.each([
        [
          'still awaiting review',
          view({ reviewState: 'pending', shownStage: 'submitted' }),
        ],
        [
          'removed before review',
          view({ reviewState: 'pending', deleted: true }),
        ],
        ['gone', new Map()],
      ])('records no decision while the idea is %s', async (_l, rows) => {
        autoFiled();
        roadmap.getOpportunities.mockResolvedValue(rows);

        await service.reconcile();

        expect(outcomes.recordDecisionIfAbsent).not.toHaveBeenCalled();
        expect(laneStats.bump).not.toHaveBeenCalledWith(
          'category',
          expect.anything(),
          'accepted',
        );
      });

      it('a card a person accepted keeps that accept: the review is not recorded again', async () => {
        filed();
        roadmap.getOpportunities.mockResolvedValue(
          view({ reviewState: 'accepted', reviewedBy: REVIEWER }),
        );

        expect(await service.reconcile()).toBe(0);
        expect(outcomes.recordDecisionIfAbsent).not.toHaveBeenCalled();
      });

      it('wasAccepted tells an accepted card (decidedBy set) from an auto-filed one', () => {
        expect(
          PmAgentFilingService.wasAccepted(makeCard({ decidedBy: ADMIN })),
        ).toBe(true);
        expect(PmAgentFilingService.wasAccepted(makeCard())).toBe(false);
      });
    });
  });
});

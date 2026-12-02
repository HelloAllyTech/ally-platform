import 'reflect-metadata';
import { PmAgentNoticeService } from '../service/pm-agent-notice.service';
import { PmAgentFilingService } from '../service/pm-agent-filing.service';
import { PmAgentCardRepository } from '../repository/pm-agent-card.repository';
import { PmDecision } from '../enum/pm-agent.enum';

/**
 * Recommendations are filed to the Roadmap on creation (product decision 2026-12-02): the
 * pieces around the persister and the filing worker that make that hold.
 */
describe('PM Agent auto-filing', () => {
  describe('the Owners notice after a run (PmAgentNoticeService.questionsAsked)', () => {
    const notices = () => {
      const roadmap = {
        notifyOwnersOfAgentEvent: jest.fn().mockResolvedValue(undefined),
      };
      return {
        roadmap,
        service: new PmAgentNoticeService(roadmap as never),
      };
    };

    it('names questions to answer, not cards to review', async () => {
      const { roadmap, service } = notices();
      await service.questionsAsked(1);
      await service.questionsAsked(3);
      expect(roadmap.notifyOwnersOfAgentEvent.mock.calls).toEqual([
        ['cards_waiting', 'The PM Agent asked a question for you to answer.'],
        ['cards_waiting', 'The PM Agent asked 3 questions for you to answer.'],
      ]);
    });

    it('sends nothing when the run asked no question', async () => {
      const { roadmap, service } = notices();
      await service.questionsAsked(0);
      expect(roadmap.notifyOwnersOfAgentEvent).not.toHaveBeenCalled();
    });
  });

  describe('queue occupancy (PmAgentCardRepository.countQueueOccupancy)', () => {
    const repo = () => {
      const query = jest.fn().mockResolvedValue([{ n: '4' }]);
      const dataSource = { createEntityManager: () => ({ query }) };
      return {
        query,
        repository: new PmAgentCardRepository(dataSource as never),
      };
    };

    it("counts live cards plus the agent's ideas awaiting review, not deleted", async () => {
      const { query, repository } = repo();
      expect(await repository.countQueueOccupancy()).toBe(4);
      const [sql, params] = query.mock.calls[0];
      expect(sql).toContain('"pm_agent_cards"');
      expect(sql).toContain('"roadmap_opportunities"');
      expect(sql).toContain('"deletedAt" IS NULL');
      expect(params).toEqual([
        ['open', 'accepted_pending', 'queued'],
        'pm_agent',
        'pending',
      ]);
    });

    it("runs inside the caller's transaction when given its manager", async () => {
      const { query, repository } = repo();
      const inTx = jest.fn().mockResolvedValue([{ n: 2 }]);
      expect(
        await repository.countQueueOccupancy({ query: inTx } as never),
      ).toBe(2);
      expect(inTx).toHaveBeenCalledTimes(1);
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe("the Owner's review as the decision (PmAgentFilingService.reviewDecision)", () => {
    const view = (over: Record<string, unknown>) =>
      ({
        reviewState: 'pending',
        shownStage: 'submitted',
        deleted: false,
        ...over,
      }) as never;

    it.each([
      [
        'accepted',
        view({ reviewState: 'accepted', shownStage: 'accepted' }),
        PmDecision.ACCEPTED,
      ],
      [
        'declined',
        view({ reviewState: 'declined', shownStage: 'declined' }),
        PmDecision.REJECTED,
      ],
      [
        'in planning with no review recorded',
        view({ reviewState: null, shownStage: 'planning' }),
        PmDecision.ACCEPTED,
      ],
      [
        'shipped while still pending',
        view({ shownStage: 'shipped' }),
        PmDecision.ACCEPTED,
      ],
      ['awaiting review', view({}), null],
      ['closed before review', view({ shownStage: 'closed' }), null],
      ['removed', view({ reviewState: 'accepted', deleted: true }), null],
      ['gone', null, null],
    ])('%s', (_label, input, expected) => {
      expect(PmAgentFilingService.reviewDecision(input)).toBe(expected);
    });
  });
});

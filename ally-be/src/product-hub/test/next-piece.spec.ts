import { ConflictException, ForbiddenException } from '@nestjs/common';
import { PieceStateService } from '../pieces/piece-state.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import { opportunityReady } from '../opportunities/opportunities.rules';
import { OpportunityGenerator } from '../opportunities/opportunity-generator';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import { InterviewService, pieceStatus } from '../interview/interview.service';
import type { StrategyLinkPort } from '../interview/strategy-link.service';
import {
  FakeAi,
  MemoryBetStore,
  MemoryInterviewStore,
} from './interview-world';
import {
  crit,
  FakeJudge,
  IDEA,
  ME,
  MemoryStore,
  PO,
  World,
} from './piece-world';

/**
 * After a piece locks, the idea goes on to the next piece its type needs. A needed piece no agent
 * interviews yet (Design doc, Engineering doc) isn't offered and doesn't hold the Opportunity back.
 */
describe('the next piece this idea needs', () => {
  describe('the Opportunity rule', () => {
    const p = (
      pieceAgent: string,
      needed: boolean | null,
      state: 'open' | 'locked',
    ) => ({ pieceAgent, needed, state });

    it('leaves out needed pieces no agent interviews yet, when it knows which are built', () => {
      // An Improvement: the case locked; Strategy fit and the PRD not needed; Design doc's need
      // unknown; Engineering doc needed.
      const improvement = [
        p('idea', true, 'locked'),
        p('strategy', false, 'open'),
        p('prd', false, 'open'),
        p('design', null, 'open'),
        p('engineering', true, 'open'),
      ];
      expect(opportunityReady(improvement, INTERVIEW_AGENTS)).toBe(true);
      // Chunk 08's rule, unbound: every needed piece counts.
      expect(opportunityReady(improvement)).toBe(false);
    });

    it('still waits for every needed piece an agent interviews, and for an unknown need on one', () => {
      expect(
        opportunityReady(
          [
            p('idea', true, 'locked'),
            p('strategy', true, 'open'),
            p('engineering', true, 'open'),
          ],
          INTERVIEW_AGENTS,
        ),
      ).toBe(false);
      expect(
        opportunityReady(
          [p('idea', true, 'locked'), p('prd', null, 'open')],
          INTERVIEW_AGENTS,
        ),
      ).toBe(false);
      expect(
        opportunityReady(
          [p('engineering', true, 'open'), p('design', true, 'open')],
          INTERVIEW_AGENTS,
        ),
      ).toBe(false);
    });
  });

  describe('generating on lock', () => {
    let w: World;
    let pieces: PieceStateService;

    const make = (interviewed?: readonly string[]) => {
      const toggles = {
        hasToggle: jest.fn(async (u: number) => [ME, PO].includes(u)),
      } as never;
      const settings = new ProductHubSettingsService(
        null as never,
        null as never,
      );
      const generator = new OpportunityGenerator(
        { leaderSettings: async () => null } as never,
        settings,
        toggles,
        interviewed,
      );
      pieces = new PieceStateService(
        new MemoryStore(w),
        new FakeJudge(),
        generator,
      );
    };
    const casePiece = () => w.ideaPieces.find((x) => x.pieceId === 'p-case')!;
    const lockCase = async () => {
      await pieces.pin(ME, IDEA);
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'who_it_affects',
        kind: 'answer',
        quote: 'programme managers rebuild quiz results by hand',
      });
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'how_we_know',
        kind: 'source',
        sourceRef: 'https://example.org/tickets',
      });
    };

    beforeEach(() => {
      w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      w.titles.set(IDEA, 'Quiz scores for funder reports');
      // The fixture's Design doc stays "required if it has screens" (need unknown); add a
      // required Engineering doc, which no agent interviews yet.
      w.pieces.push({
        id: 'p-eng',
        key: 'engineering_doc',
        name: 'Engineering doc',
        agent: 'engineering',
        position: 4,
      });
      w.sets.push({
        id: 's-eng-1',
        pieceId: 'p-eng',
        version: 1,
        isCurrent: true,
      });
      w.criteria.push(crit('s-eng-1', 'approach', 'answer'));
      w.matrix!.cells.push({
        typeId: 't-feature',
        pieceId: 'p-eng',
        requirement: 'required',
      });
    });

    it('chunk 10s: the idea is ready when the case locks, as the module binds it, and becomes an Opportunity when its owner accepts', async () => {
      make(INTERVIEW_AGENTS);
      await lockCase();
      expect(casePiece().state).toBe('locked');
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
      expect(await pieces.opportunityPending(IDEA)).toBe(true);
      await pieces.acceptOpportunity(ME, IDEA);
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps).toHaveLength(1);
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
    });

    it('unbound (chunk 08), the unbuilt pieces still hold it back', async () => {
      make();
      await lockCase();
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(await pieces.opportunityPending(IDEA)).toBe(false);
      await expect(pieces.acceptOpportunity(ME, IDEA)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(w.opps).toEqual([]);
    });

    it('with the owner lacking the toggle nothing is generated (rule 8)', async () => {
      make(INTERVIEW_AGENTS);
      const toggles = { hasToggle: jest.fn(async () => false) } as never;
      pieces = new PieceStateService(
        new MemoryStore(w),
        new FakeJudge(),
        new OpportunityGenerator(
          { leaderSettings: async () => null } as never,
          new ProductHubSettingsService(null as never, null as never),
          toggles,
          INTERVIEW_AGENTS,
        ),
      );
      await lockCase();
      await expect(pieces.acceptOpportunity(ME, IDEA)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(w.opps).toEqual([]);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
    });
  });

  describe('nothing left to write (no piece write comes)', () => {
    let w: World;
    let owners: number[];
    let store: MemoryInterviewStore;

    const generatorPieces = () =>
      new PieceStateService(
        new MemoryStore(w),
        new FakeJudge(),
        new OpportunityGenerator(
          { leaderSettings: async () => null } as never,
          new ProductHubSettingsService(null as never, null as never),
          {
            hasToggle: jest.fn(async (u: number) => owners.includes(u)),
          } as never,
          INTERVIEW_AGENTS,
        ),
      );
    const interview = (pieces: PieceStateService) =>
      new InterviewService(
        store,
        new FakeAi(),
        pieces,
        {
          hasToggle: jest.fn(async (u: number) => owners.includes(u)),
        } as never,
        {} as never,
        {} as never,
        {} as never,
        { cardOutcome: async () => null } as unknown as StrategyLinkPort,
        new MemoryBetStore(store),
      );

    beforeEach(async () => {
      owners = [ME, PO];
      w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      w.titles.set(IDEA, 'Quiz scores for funder reports');
      w.pieces.push({
        id: 'p-eng',
        key: 'engineering_doc',
        name: 'Engineering doc',
        agent: 'engineering',
        position: 4,
      });
      w.sets.push({
        id: 's-eng-1',
        pieceId: 'p-eng',
        version: 1,
        isCurrent: true,
      });
      w.criteria.push(crit('s-eng-1', 'approach', 'answer'));
      w.matrix!.cells.push({
        typeId: 't-feature',
        pieceId: 'p-eng',
        requirement: 'required',
      });
      // As in prod: the case locked under the old rule, so nothing generated then.
      const old = new PieceStateService(new MemoryStore(w), new FakeJudge());
      await old.pin(ME, IDEA);
      w.ideaPieces.find((x) => x.pieceId === 'p-case')!.state = 'locked';
      store = new MemoryInterviewStore();
      store.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        title: 'Quiz scores for funder reports',
        words: 'Programme managers rebuild quiz results by hand.',
      });
    });

    it('chunk 10s: settling never makes a new Opportunity; the idea waits, ready, for its owner', async () => {
      const pieces = generatorPieces();
      expect(await pieces.settleOpportunity(IDEA)).toBe(false);
      expect(await pieces.settleOpportunity(IDEA)).toBe(false);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
      expect(w.notifications).toEqual([]);
      expect(await pieces.opportunityPending(IDEA)).toBe(true);
      // Accepted, it is one, once.
      await pieces.acceptOpportunity(ME, IDEA);
      expect(await pieces.settleOpportunity(IDEA)).toBe(true);
      expect(w.opps).toHaveLength(1);
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
    });

    it('chunk 10s: an interview run with no next piece waits quietly: no run, no Opportunity', async () => {
      const service = interview(generatorPieces());
      await service.continueFor(ME, IDEA, 'answer');
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
      expect(store.runRows).toEqual([]);
    });

    it('chunk 10s: Start with nothing left to ask says to make it an Opportunity in the chat', async () => {
      const service = interview(generatorPieces());
      await expect(service.start(ME, IDEA)).rejects.toThrow(
        /Make it an Opportunity in its chat/,
      );
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
      expect(store.runRows).toEqual([]);
    });

    it('chunk 10s: the interview view says it is ready, and that its owner may accept', async () => {
      const view = await interview(generatorPieces()).view(ME, IDEA);
      expect(view.opportunityReady).toBe(true);
      expect(view.canAcceptOpportunity).toBe(true);
    });

    it('chunk 10s: the tick makes no new Opportunity, and does not restart a ready idea whose last run failed', async () => {
      store.runRows.push({
        ideaId: IDEA,
        status: 'failed',
        createdAt: new Date(),
      } as never);
      const service = interview(generatorPieces());
      expect(await service.settleAllOpportunities()).toBe(0);
      expect(await service.restartFailedRuns()).toBe(0);
      expect(store.runRows).toHaveLength(1);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
    });

    it('the tick still returns an Opportunity a reopen moved back, once its pieces lock again', async () => {
      const pieces = generatorPieces();
      await pieces.acceptOpportunity(ME, IDEA);
      // Moved back (as a reopen does), then the case locks again with no write through the rule.
      w.ideas.get(IDEA)!.state = 'in_interview';
      w.opps[0].status = 'revisiting';
      const service = interview(pieces);
      expect(await service.settleAllOpportunities()).toBe(1);
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps.map((o) => [o.code, o.status])).toEqual([
        [w.opps[0].code, 'active'],
      ]);
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated', 'returned']);
    });

    it('the tick skips an idea with a run running', async () => {
      store.runRows.push({ ideaId: IDEA, status: 'running' } as never);
      const service = interview(generatorPieces());
      expect(await service.settleAllOpportunities()).toBe(0);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
    });

    it('touches nobody without the toggle', async () => {
      owners = [PO];
      const service = interview(generatorPieces());
      expect(await service.settleAllOpportunities()).toBe(0);
      await service.continueFor(ME, IDEA, 'answer');
      expect(await generatorPieces().settleOpportunity(IDEA)).toBe(false);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps).toEqual([]);
      expect(w.notifications).toEqual([]);
    });

    it('never moves an Opportunity back', async () => {
      const pieces = generatorPieces();
      await pieces.acceptOpportunity(ME, IDEA);
      // A needed piece an agent interviews reopens without a write going through the rule.
      w.ideaPieces.find((x) => x.pieceId === 'p-case')!.state = 'open';
      expect(await pieces.settleOpportunity(IDEA)).toBe(true);
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
    });
  });

  describe('what the idea page names next', () => {
    it('pieceStatus: not needed pieces are never next', () => {
      const base = {
        locked: false,
        needed: true,
        ready: true,
        now: false,
        waits: false,
      };
      expect(pieceStatus({ ...base, locked: true })).toBe('locked');
      expect(pieceStatus({ ...base, needed: false })).toBe('not_needed');
      expect(pieceStatus({ ...base, ready: false })).toBe('later');
      expect(pieceStatus({ ...base, now: true })).toBe('now');
      expect(pieceStatus({ ...base, waits: true })).toBe('waiting');
      expect(pieceStatus(base)).toBe('next');
    });

    it("the interview view lists only pieces an agent interviews, with the type's need", async () => {
      const w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-improvement',
      });
      w.pieces.push(
        {
          id: 'p-strategy',
          key: 'strategy_fit',
          name: 'Strategy fit',
          agent: 'strategy',
          position: 2,
        },
        { id: 'p-prd', key: 'prd', name: 'PRD', agent: 'prd', position: 3 },
        {
          id: 'p-eng',
          key: 'engineering_doc',
          name: 'Engineering doc',
          agent: 'engineering',
          position: 4,
        },
      );
      w.sets.push(
        {
          id: 's-strategy-1',
          pieceId: 'p-strategy',
          version: 1,
          isCurrent: true,
        },
        { id: 's-prd-1', pieceId: 'p-prd', version: 1, isCurrent: true },
        { id: 's-eng-1', pieceId: 'p-eng', version: 1, isCurrent: true },
      );
      w.criteria.push(
        crit('s-strategy-1', 'names_bet', 'answer_and_source'),
        crit('s-prd-1', 'user_story', 'answer'),
        crit('s-eng-1', 'approach', 'answer'),
      );
      w.matrix = {
        id: 'm-2',
        cells: [
          {
            typeId: 't-improvement',
            pieceId: 'p-case',
            requirement: 'required',
          },
          {
            typeId: 't-improvement',
            pieceId: 'p-strategy',
            requirement: 'optional',
          },
          {
            typeId: 't-improvement',
            pieceId: 'p-prd',
            requirement: 'optional',
          },
          {
            typeId: 't-improvement',
            pieceId: 'p-design',
            requirement: 'required_if_ui',
          },
          {
            typeId: 't-improvement',
            pieceId: 'p-eng',
            requirement: 'required',
          },
        ],
      };
      const pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
      await pieces.pin(ME, IDEA);
      w.ideaPieces.find((x) => x.pieceId === 'p-case')!.state = 'locked';
      const store = new MemoryInterviewStore();
      store.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        title: 'Faster exports',
        words: 'Exports take too long.',
      });
      const service = new InterviewService(
        store,
        new FakeAi(),
        pieces,
        { hasToggle: jest.fn(async () => true) } as never,
        {} as never,
        {} as never,
        {} as never,
        {
          cardOutcome: async () => null,
        } as unknown as StrategyLinkPort,
        new MemoryBetStore(store),
      );
      const view = await service.view(ME, IDEA);
      expect(view.pieces.map((p) => [p.key, p.needed, p.status])).toEqual([
        ['opportunity_case', true, 'locked'],
        ['strategy_fit', false, 'not_needed'],
        ['prd', false, 'not_needed'],
      ]);
      expect(view.betDecisions).toEqual([]);
      // Nothing for an agent to start: the interview doesn't pretend there is.
      await expect(service.start(ME, IDEA)).rejects.toThrow(
        'Every piece the agents interview is locked or waiting',
      );
    });
  });
});

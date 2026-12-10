import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type {
  AgentGatewayAgent,
  AgentGatewayCallContext,
} from 'src/agent-gateway/agent-gateway.types';
import { AgentGatewayRefusal } from 'src/agent-gateway/agent-gateway.types';
import { PieceStateService } from '../pieces/piece-state.service';
import { BetDecisionService } from '../interview/bet-decision.service';
import type { BetDecisionRow } from '../interview/bet-decision.store';
import { InterviewGatewayTools } from '../interview/interview-gateway-tools.service';
import { InterviewService } from '../interview/interview.service';
import {
  BET_DECISION_CHECK,
  BET_NAMED_CHECK,
  HUB_GATEWAY_AGENT,
} from '../interview/interview.constants';
import {
  askedEnough,
  betNamedIn,
  declinedSince,
  heldByBetDecision,
  outsideBetsCandidates,
  type BetPieceFacts,
  type QuestionFacts,
  type StrategyStatement,
} from '../interview/interview.rules';
import type { StrategyLinkPort } from '../interview/strategy-link.service';
import type { NewNotification } from '../needs-you/needs-you.store';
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

const flush = () => new Promise((r) => setImmediate(r));

/** The prod strategy's shape on 12-09: one decided bet the owner named, others around it. */
const PROD_STRATEGY: StrategyStatement[] = [
  {
    id: 'e0000000-0000-4000-8000-000000000001',
    section: "What we won't do",
    sectionKey: 'non_goals',
    status: 'decided',
    statement:
      'For year 1 Ally will explicitly not pursue serving consumer/mass-market users, building large on-prem enterprise software, or competing on price as our primary advantage.',
  },
  {
    id: 'e0000000-0000-4000-8000-000000000002',
    section: 'Bets and coherent actions',
    sectionKey: 'bets',
    status: 'decided',
    statement:
      'NGOs are expected to bear the ongoing running costs of software after pilot funding.',
  },
  {
    id: 'e0000000-0000-4000-8000-000000000003',
    section: 'Bets and coherent actions',
    sectionKey: 'bets',
    status: 'hypothesis',
    statement:
      'Pause or deprioritise new Course Copilot / Roleplay Agent roadmap items and re-align the roadmap strictly to the MVP scope of core workflow automation until product-market-fit operating horizon risks are mitigated.',
  },
  {
    id: 'e0000000-0000-4000-8000-000000000004',
    section: 'How we measure success',
    sectionKey: 'measures',
    status: 'decided',
    statement:
      'NGO partners keep paying the running costs of the software after pilot funding ends.',
  },
];
const NAMED_BET_ANSWER =
  'It serves the decided bet that NGOs bear the ongoing running costs of the software after pilot funding: AI is our biggest running cost, so a cheaper model per task makes that bearable for an NGO.';
const ANSWER =
  'It is outside the bets, because funders ask for these reports every quarter.';
const QUOTE =
  'outside the bets, because funders ask for these reports every quarter';

describe('"Outside the strategy bets" is decided by the product owner', () => {
  let w: World;
  let store: MemoryInterviewStore;
  let bets: MemoryBetStore;
  let pieces: PieceStateService;
  let ai: FakeAi;
  let toggleOn: Set<number>;
  let agent: AgentGatewayAgent;
  let notes: NewNotification[];
  let service: BetDecisionService;

  const toggles = () =>
    ({ hasToggle: jest.fn(async (u: number) => toggleOn.has(u)) }) as never;
  let model: StrategyStatement[] = [];
  const link = {
    statements: async () => ({ version: 1, statements: model }),
    element: async () => null,
    owner: async () => null,
    fileCard: async () => 'x',
    cardOutcome: async () => null,
  } as unknown as StrategyLinkPort;
  const interviews = () =>
    new InterviewService(
      store,
      ai,
      pieces,
      toggles(),
      {
        gatewayUrl: () => 'http://be/api/v1/internal/agent-gateway',
        sign: jest.fn(() => 'token'),
      } as never,
      {
        resolve: jest.fn(async ({ taskId }: { taskId: string }) => ({
          model: taskId.includes('grade') ? 'gpt-4.1-mini' : 'gpt-4o-mini',
          provider: 'openai',
          tierModel: 'gpt-4o-mini',
        })),
      } as never,
      { getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`) } as never,
      link,
      bets,
    );

  const call = async (
    tool: string,
    input: Record<string, unknown>,
    runId: string,
  ): Promise<Record<string, unknown>> => {
    const t = agent.tools.find((x) => x.name === tool)!;
    const ctx: AgentGatewayCallContext = {
      agent: HUB_GATEWAY_AGENT,
      runId,
      tool,
    };
    try {
      return agent.fence(await t.run(input, ctx));
    } catch (e) {
      if (e instanceof AgentGatewayRefusal)
        return { refused: e.reason, ...e.extra };
      throw e;
    }
  };
  const lastRun = () => store.runRows[store.runRows.length - 1];
  const strategy = () => w.ideaPieces.find((p) => p.pieceId === 'p-strategy')!;
  const verdictOf = async (key: string) => {
    const view = (await pieces.view(ME, IDEA)) as unknown as {
      pieces: {
        id: string;
        state: string;
        criteria: {
          key: string;
          verdict: string;
          evidence: {
            kind: string;
            recordedByCheck: string | null;
            quote: string | null;
            withdrawn: { reason: string } | null;
          }[];
        }[];
      }[];
    };
    const p = view.pieces.find((x) => x.id === strategy().id)!;
    return { piece: p, criterion: p.criteria.find((c) => c.key === key)! };
  };

  /** The owner answers a names_bet card "outside the bets", and the critic grades it met. */
  const answerOutside = async (
    words = ANSWER,
    quote = QUOTE,
    at?: Date,
  ): Promise<Record<string, unknown>> => {
    const qid = (await store.insertQuestion({
      ideaId: IDEA,
      ideaPieceId: strategy().id,
      runId: lastRun().id,
      criterionKeys: ['names_bet'],
      text: `Which strategy bet does this serve? (${store.questionRows.length})`,
      why: 'Strategy fit needs it.',
      researchNote: null,
      format: 'open',
      options: [],
    }))!;
    await store.settleQuestion(IDEA, qid, 'answered', words);
    if (at) {
      const q = store.questionRows.find((x) => x.id === qid)!;
      q.createdAt = at;
      q.answeredAt = at;
    }
    return grade(qid, quote);
  };
  const grade = (qid: string, quote = QUOTE) =>
    call(
      'hub_submit_grades',
      {
        model: 'fake-critic',
        verdicts: [
          {
            criterion: 'names_bet',
            verdict: 'met',
            evidence: [{ source: `answer:${qid}`, quote }],
            reason: 'The owner says why it is worth doing outside the bets.',
          },
        ],
      },
      lastRun().id,
    );

  beforeEach(async () => {
    model = [];
    w = new World();
    w.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      typeId: 't-feature',
    });
    w.pieces.push({
      id: 'p-strategy',
      key: 'strategy_fit',
      name: 'Strategy fit',
      agent: 'strategy',
      position: 2,
    });
    w.sets.push({
      id: 's-strategy-1',
      pieceId: 'p-strategy',
      version: 1,
      isCurrent: true,
    });
    w.criteria.push(crit('s-strategy-1', 'names_bet', 'answer_and_source'), {
      ...crit('s-strategy-1', 'wont_do_check', 'source'),
      answeredBy: 'expertise',
    });
    w.matrix!.cells.push({
      typeId: 't-feature',
      pieceId: 'p-strategy',
      requirement: 'required',
    });
    pieces = new PieceStateService(new MemoryStore(w), new FakeJudge());
    await pieces.pin(ME, IDEA);
    w.ideaPieces.find((p) => p.pieceId === 'p-case')!.state = 'locked';
    store = new MemoryInterviewStore();
    store.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      title: 'Quarterly funder reports',
      words: 'Programme managers rebuild quiz results by hand for funders.',
    });
    bets = new MemoryBetStore(store);
    ai = new FakeAi();
    toggleOn = new Set([ME, PO]);
    notes = [];
    service = new BetDecisionService(
      bets,
      store,
      pieces,
      toggles(),
      {
        notify: async (n: NewNotification) => {
          notes.push(n);
        },
        names: async (ids: number[]) =>
          new Map(ids.map((id) => [id, id === PO ? 'Pat' : 'Owen'])),
      } as never,
      interviews(),
      link,
    );
    const tools = new InterviewGatewayTools(
      { register: (a: AgentGatewayAgent) => (agent = a) } as never,
      store,
      pieces,
      {} as never,
      toggles(),
      link,
      service,
    );
    tools.onModuleInit();
    await interviews().start(ME, IDEA);
    expect(lastRun().ideaPieceId).toBe(strategy().id);
  });

  it('a met "outside the bets" answer with no source goes to the product owner and holds the check in the same run', async () => {
    const out = await answerOutside();
    expect(out).toMatchObject({
      ok: true,
      gaps: ['names_bet', 'wont_do_check'],
    });
    expect((await verdictOf('names_bet')).criterion.verdict).toBe('partly_met');

    expect(bets.rows).toHaveLength(1);
    expect(bets.rows[0]).toMatchObject({
      status: 'open',
      criterionKey: 'names_bet',
      deciderUserId: PO,
      reason: QUOTE,
    });
    // The product owner hears of it (it isn't their own idea).
    expect(notes).toEqual([
      expect.objectContaining({
        userId: PO,
        kind: 'passed_to_you',
        text: '"Quarterly funder reports" needs your decision: is it worth doing outside the strategy bets?',
      }),
    ]);
    // Held: the questions step doesn't ask it again in this run.
    const ctx = await call('hub_interview_context', {}, lastRun().id);
    expect(ctx.askedEnough).toContain('names_bet');
    expect(ctx.askedEnough).not.toContain('wont_do_check');
    const asked = await call(
      'hub_ask_question',
      {
        criterionKeys: ['names_bet'],
        text: 'Could you name the strategy bet this serves?',
        why: 'Strategy fit needs a bet.',
        format: 'open',
      },
      lastRun().id,
    );
    expect(asked.refused).toBe('not_a_gap');
    // In the product owner's Needs you, never in anyone else's.
    expect(await service.heldBy(PO)).toEqual([
      expect.objectContaining({
        ideaTitle: 'Quarterly funder reports',
        piece: 'Strategy fit',
        check: { key: 'names_bet', label: 'names bet' },
        reason: QUOTE,
      }),
    ]);
    expect(await service.heldBy(ME)).toEqual([]);
    // The idea page names who decides, by id too (so it can tell when that's the reader).
    expect((await interviews().view(ME, IDEA)).betDecisions).toEqual([
      expect.objectContaining({ status: 'open', deciderUserId: PO }),
    ]);
  });

  it('is raised at most once per piece and check while it waits', async () => {
    await answerOutside();
    await answerOutside(
      'Still outside the bets, because funders ask for these reports every quarter.',
    );
    expect(bets.rows).toHaveLength(1);
  });

  it('an answer that names a bet in the strategy is met with that bet as its source, and nobody is asked (prod 12-09)', async () => {
    model = PROD_STRATEGY;
    const out = await answerOutside(NAMED_BET_ANSWER, NAMED_BET_ANSWER);
    expect(bets.rows).toEqual([]);
    expect(notes).toEqual([]);
    expect(out).toMatchObject({ ok: true, gaps: ['wont_do_check'] });
    const { criterion } = await verdictOf('names_bet');
    expect(criterion.verdict).toBe('met');
    expect(criterion.evidence).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'source',
          recordedByCheck: BET_NAMED_CHECK,
          quote: PROD_STRATEGY[1].statement,
        }),
      ]),
    );
  });

  it('an answer that names no bet still goes to the product owner when the strategy has bets', async () => {
    model = PROD_STRATEGY;
    await answerOutside();
    expect(bets.rows).toHaveLength(1);
    expect((await verdictOf('names_bet')).criterion.verdict).toBe('partly_met');
  });

  it('chunk 10q: "Outside the current bets" picked from a card goes to the product owner even when graded short', () => {
    const facts: BetPieceFacts = {
      id: 'ip-1',
      agent: 'strategy',
      state: 'open',
      criteria: [
        {
          key: 'names_bet',
          required: true,
          evidenceRule: 'answer_and_source',
          verdict: 'partly_met',
          evidence: [
            {
              id: 'e1',
              kind: 'answer',
              grade: 'partly_met',
              counts: true,
              quote: 'Outside the current bets',
              withdrawn: null,
            },
          ],
        },
      ],
    };
    const none = { decisions: [], conflictHeld: [], questions: [] };
    expect(
      outsideBetsCandidates({ piece: facts, ...none }).map(
        (c) => c.criterionKey,
      ),
    ).toEqual(['names_bet']);
    // Any other partly-met answer is not a decision for the product owner.
    expect(
      outsideBetsCandidates({
        piece: {
          ...facts,
          criteria: [
            {
              ...facts.criteria[0],
              evidence: [{ ...facts.criteria[0].evidence![0], quote: 'Maybe' }],
            },
          ],
        },
        ...none,
      }),
    ).toEqual([]);
  });

  it('is not raised for a check that already has a met source, or on another piece', async () => {
    // A named bet that matches a strategy source: the rule is met the usual way.
    const facts: BetPieceFacts = {
      id: 'ip-1',
      agent: 'strategy',
      state: 'open',
      criteria: [
        {
          key: 'names_bet',
          required: true,
          evidenceRule: 'answer_and_source',
          verdict: 'partly_met',
          evidence: [
            {
              id: 'e1',
              kind: 'answer',
              grade: 'met',
              counts: true,
              quote: 'x',
              withdrawn: null,
            },
            {
              id: 'e2',
              kind: 'source',
              grade: 'met',
              counts: true,
              quote: 'y',
              withdrawn: null,
            },
          ],
        },
      ],
    };
    const none = { decisions: [], conflictHeld: [], questions: [] };
    expect(outsideBetsCandidates({ piece: facts, ...none })).toEqual([]);
    expect(
      outsideBetsCandidates({
        piece: {
          ...facts,
          agent: 'prd',
          criteria: [
            {
              ...facts.criteria[0],
              evidence: [facts.criteria[0].evidence![0]],
            },
          ],
        },
        ...none,
      }),
    ).toEqual([]);
    // A strategy conflict holds it: the strategy owner decides that one.
    expect(
      outsideBetsCandidates({
        piece: {
          ...facts,
          criteria: [
            {
              ...facts.criteria[0],
              evidence: [facts.criteria[0].evidence![0]],
            },
          ],
        },
        ...none,
        conflictHeld: ['names_bet'],
      }),
    ).toEqual([]);
  });

  it('with no product owner nothing is raised and the interview asks as before', async () => {
    w.productOwner = null;
    await answerOutside();
    expect(bets.rows).toEqual([]);
    expect(notes).toEqual([]);
    const ctx = await call('hub_interview_context', {}, lastRun().id);
    expect(ctx.askedEnough).not.toContain('names_bet');
  });

  it('a product owner without the Hub toggle is never asked (rule 9)', async () => {
    toggleOn.delete(PO);
    await answerOutside();
    expect(bets.rows).toEqual([]);
    expect(notes).toEqual([]);
    const ctx = await call('hub_interview_context', {}, lastRun().id);
    expect(ctx.askedEnough).not.toContain('names_bet');
  });

  it('accept records a code-check source, the piece locks through the lock rule, and the interview carries on', async () => {
    await pieces.recordFromCheck(IDEA, strategy().id, {
      check: 'test',
      criterionKey: 'wont_do_check',
      kind: 'source',
      grade: 'met',
      quote: 'Checked against what we will not do.',
      sourceRef: 'strategy_element:1',
    });
    await answerOutside();
    const [d] = bets.rows;
    lastRun().status = 'finished';
    const before = ai.requests.length;

    await expect(service.decide(ME, d.id, true)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.decide(PO, d.id, true)).resolves.toEqual({
      ok: true,
      status: 'accepted',
    });
    expect(bets.rows[0]).toMatchObject({
      status: 'accepted',
      decidedByUserId: PO,
    });
    const { piece, criterion } = await verdictOf('names_bet');
    expect(criterion.verdict).toBe('met');
    expect(criterion.evidence.find((e) => e.kind === 'source')).toMatchObject({
      recordedByCheck: BET_DECISION_CHECK,
      quote: `Outside the bets: ${QUOTE} (accepted by Pat)`,
    });
    expect(piece.state).toBe('locked');
    expect(w.events.some((e) => e.kind === 'locked')).toBe(true);
    // The owner is told; a quick pass runs for them (nothing left on Strategy fit here).
    expect(notes[notes.length - 1]).toMatchObject({
      userId: ME,
      kind: 'answered',
      text: 'Pat accepted "Quarterly funder reports" as worth doing outside the strategy bets.',
    });
    await flush();
    expect(ai.requests.length).toBeGreaterThanOrEqual(before);
    // Decided once.
    await expect(service.decide(PO, d.id, false)).rejects.toThrow(
      'already decided',
    );
  });

  it('accept without every other check met keeps the piece open and asks the next check', async () => {
    await answerOutside();
    lastRun().status = 'finished';
    await service.decide(PO, bets.rows[0].id, true);
    const { piece, criterion } = await verdictOf('names_bet');
    expect(criterion.verdict).toBe('met');
    expect(piece.state).toBe('open');
    await flush();
    expect(lastRun()).toMatchObject({
      ideaPieceId: strategy().id,
      pass: 'fast',
      trigger: 'answer',
    });
  });

  it('decline withdraws the outside-the-bets answer, releases the hold and asks the owner again', async () => {
    // Asked twice already: without the decline, the check would wait to be passed on.
    await answerOutside(ANSWER, QUOTE, new Date(Date.now() - 60_000));
    const q2 = (await store.insertQuestion({
      ideaId: IDEA,
      ideaPieceId: strategy().id,
      runId: lastRun().id,
      criterionKeys: ['names_bet'],
      text: 'Is there a bet this serves?',
      why: 'w',
      researchNote: null,
      format: 'open',
      options: [],
    }))!;
    await store.settleQuestion(IDEA, q2, 'skipped', null);
    store.questionRows.find((q) => q.id === q2)!.createdAt = new Date(
      Date.now() - 50_000,
    );
    const [d] = bets.rows;
    lastRun().status = 'finished';

    await service.decide(PO, d.id, false, 'Name the reporting bet');
    expect(bets.rows[0]).toMatchObject({
      status: 'declined',
      note: 'Name the reporting bet',
    });
    const { criterion } = await verdictOf('names_bet');
    expect(criterion.verdict).toBe('missing');
    expect(criterion.evidence.filter((e) => e.kind === 'answer')).toEqual([
      expect.objectContaining({
        withdrawn: expect.objectContaining({
          reason: 'Declined by Pat: Name the reporting bet',
        }),
      }),
    ]);
    expect(notes[notes.length - 1]).toMatchObject({
      userId: ME,
      kind: 'answered',
      text: 'Pat declined "Quarterly funder reports" as outside the strategy bets: "Name the reporting bet" Name the bet it serves.',
    });
    await flush();
    // The quick pass on Strategy fit may ask names_bet again: not held, asks counted afresh.
    expect(lastRun()).toMatchObject({
      ideaPieceId: strategy().id,
      trigger: 'answer',
    });
    const ctx = await call('hub_interview_context', {}, lastRun().id);
    expect(ctx.askedEnough).not.toContain('names_bet');

    // The critic re-reading the old answer doesn't raise it again…
    await grade(store.questionRows[0].id);
    expect(bets.rows).toHaveLength(1);
    // …a new answer after the decline does.
    await answerOutside(
      'Still outside the bets, because funders ask for these reports every quarter.',
      'outside the bets, because funders ask for these reports every quarter',
      new Date(Date.now() + 60_000),
    );
    expect(bets.rows.map((r) => r.status)).toEqual(['declined', 'open']);
  });

  it('with the toggle off nothing is decided and nothing is listed', async () => {
    await answerOutside();
    toggleOn.delete(PO);
    await expect(
      service.decide(PO, bets.rows[0].id, true),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(bets.rows[0].status).toBe('open');
    expect((await verdictOf('names_bet')).criterion.verdict).toBe('partly_met');
  });

  it('a decision on a check settled another way is put away', async () => {
    await answerOutside();
    await pieces.recordFromCheck(IDEA, strategy().id, {
      check: 'test',
      criterionKey: 'names_bet',
      kind: 'source',
      grade: 'met',
      quote: 'Serves the reporting bet.',
      sourceRef: 'strategy_element:2',
    });
    await expect(service.decide(PO, bets.rows[0].id, true)).rejects.toThrow(
      'No longer needed',
    );
    expect(bets.rows[0].status).toBe('withdrawn');
  });
});

describe('"outside the bets" rules', () => {
  const card = (o: Partial<QuestionFacts>): QuestionFacts => ({
    id: 'q',
    criterionKeys: ['names_bet'],
    text: 't',
    status: 'answered',
    answer: 'a',
    createdAt: new Date('2026-12-01'),
    answeredAt: new Date('2026-12-01'),
    ideaPieceId: 'ip',
    ...o,
  });
  const decision = (o: Partial<BetDecisionRow>) =>
    ({
      id: 'd',
      ideaPieceId: 'ip',
      criterionKey: 'names_bet',
      status: 'open',
      decidedAt: null,
      ...o,
    }) as BetDecisionRow;

  it('holds only open decisions, on their own piece', () => {
    expect(heldByBetDecision([decision({})], 'ip')).toEqual(['names_bet']);
    expect(heldByBetDecision([decision({})], 'other')).toEqual([]);
    expect(heldByBetDecision([decision({ status: 'declined' })], 'ip')).toEqual(
      [],
    );
  });

  it('a decline restarts the ask count for its check', () => {
    const since = declinedSince(
      [decision({ status: 'declined', decidedAt: new Date('2026-12-05') })],
      'ip',
    );
    const two = [card({ id: 'a' }), card({ id: 'b' })];
    expect(askedEnough(two, ['names_bet'])).toEqual(['names_bet']);
    expect(askedEnough(two, ['names_bet'], since)).toEqual([]);
    expect(
      askedEnough(
        [...two, card({ id: 'c', createdAt: new Date('2026-12-06') })],
        ['names_bet'],
        since,
      ),
    ).toEqual([]);
  });

  describe('betNamedIn: the bet an answer names', () => {
    it('finds the decided bet the prod answer named, in its own words', () => {
      expect(betNamedIn([NAMED_BET_ANSWER], PROD_STRATEGY)?.id).toBe(
        PROD_STRATEGY[1].id,
      );
    });

    it('reads only the Bets section: a statement elsewhere with the same words is not a bet', () => {
      const notBets = PROD_STRATEGY.filter((s) => s.sectionKey !== 'bets');
      expect(betNamedIn([NAMED_BET_ANSWER], notBets)).toBeNull();
      // An older read without section keys names nothing (the product owner decides, as before).
      expect(
        betNamedIn(
          [NAMED_BET_ANSWER],
          PROD_STRATEGY.map((s) => ({ ...s, sectionKey: undefined })),
        ),
      ).toBeNull();
    });

    it('counts a hypothesis bet, never an unknown one', () => {
      const pause =
        'It supports the bet to pause new Course Copilot / Roleplay Agent roadmap items and re-align the roadmap to the MVP scope of core workflow automation until product-market-fit risks are mitigated.';
      expect(betNamedIn([pause], PROD_STRATEGY)?.id).toBe(PROD_STRATEGY[2].id);
      expect(
        betNamedIn(
          [pause],
          PROD_STRATEGY.map((s) => ({ ...s, status: 'unknown' as const })),
        ),
      ).toBeNull();
    });

    it('an "outside the bets" reason, or a passing word, names no bet', () => {
      expect(betNamedIn([QUOTE], PROD_STRATEGY)).toBeNull();
      expect(
        betNamedIn(
          ['Outside the bets: NGOs asked for it after the pilot.'],
          PROD_STRATEGY,
        ),
      ).toBeNull();
      expect(betNamedIn([''], PROD_STRATEGY)).toBeNull();
    });

    it('reads every met answer, not only the newest', () => {
      expect(
        betNamedIn(['See my earlier answer.', NAMED_BET_ANSWER], PROD_STRATEGY)
          ?.id,
      ).toBe(PROD_STRATEGY[1].id);
    });
  });
});

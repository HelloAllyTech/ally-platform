import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OwnerDecisionsService } from '../owner-decisions/owner-decisions.service';
import type {
  DecisionClaim,
  OwnerDecisionListRow,
  OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';

/**
 * 12-15 (plan.md HP11): the product owners' decisions, with fakes. Who may decide, what Accept and
 * Reject need, the first decision winning, sending again after a rejection, and that nothing
 * reaches anyone without PRODUCT_HUB (rule 9). The SQL is proven in owner-decisions.pg.spec.ts.
 */
const CREATOR = 3;
const OWNER = 1;
const OTHER_OWNER = 5;
const BUILDER_PERSON = 9;
const NO_HUB = 11;
const IDEA = '00000000-0000-4000-8000-000000000001';

const DRAFT = '00000000-0000-4000-8000-00000000d0a1';

function world(
  opts: {
    hub?: number[];
    owners?: number[];
    settled?: boolean;
    generated?: boolean;
    /** 12-22: the interview's agent wrote part of it. */
    agentWrote?: boolean;
    /** 12-29: there is a metric, so its page passes the checks first. */
    page?: { passed: boolean };
  } = {},
) {
  const hub = new Set(
    opts.hub ?? [CREATOR, OWNER, OTHER_OWNER, BUILDER_PERSON],
  );
  const idea = { id: IDEA, ownerUserId: CREATOR, state: 'in_interview' };
  const rows: OwnerDecisionListRow[] = [];
  const notices: unknown[] = [];
  const ideaStates: string[] = [];
  const afterWrites: unknown[] = [];
  let seq = 0;
  const feedbackLimits: number[] = [];
  const draftCalls: { kind: string; o: unknown }[] = [];
  const generatedPort = {
    accept: async (_m: unknown, o: unknown) => {
      draftCalls.push({ kind: 'accept', o });
      return { opportunityId: 'opp-g', code: 'OPP-0099', title: 'Agent draft' };
    },
    reject: async (_m: unknown, o: unknown) => {
      draftCalls.push({ kind: 'reject', o });
    },
    sendBack: async (_m: unknown, o: unknown) => {
      draftCalls.push({ kind: 'sendBack', o });
    },
    placeFree: jest.fn(),
  };
  const listRow = (r: Partial<OwnerDecisionListRow>): OwnerDecisionListRow =>
    ({
      title: '[TEST] idea',
      ideaState: idea.state,
      ownerUserId: CREATOR,
      ownerName: 'Creator',
      decidedByName: r.decidedBy ? `User ${r.decidedBy}` : null,
      assigneeName: null,
      code: r.opportunityId ? 'OPP-0001' : null,
      ...r,
    }) as OwnerDecisionListRow;
  const store: OwnerDecisionStorePort = {
    forIdea: async () =>
      [...rows].sort((a, b) => b.round - a.round).map((r) => listRow(r)),
    one: async (id) => {
      const r = rows.find((x) => x.id === id);
      return r ? listRow(r) : null;
    },
    waiting: async () =>
      rows.filter((r) => r.status === 'waiting').map(listRow),
    assignedTo: async (userId) =>
      rows
        .filter(
          (r) =>
            r.status === 'accepted' &&
            r.assigneeUserId === userId &&
            !r.assigneeSeenAt,
        )
        .map(listRow),
    setNotNow: async (id, _by, on) => {
      const r = rows.find((x) => x.id === id && x.status === 'waiting');
      if (r) r.notNowAt = on ? new Date() : null;
      return !!r;
    },
    decidedBy: async (userId) =>
      rows
        .filter((r) => r.decidedBy === userId)
        .map(listRow)
        .reverse(),
    submit: async (ideaId, by, o) => {
      if (rows.some((r) => r.status === 'waiting')) return null;
      // As the SQL: automatic only when never sent, or the last round was withdrawn.
      if (
        o.firstOnly &&
        rows.length &&
        rows[rows.length - 1].status !== 'withdrawn'
      )
        return null;
      const r = {
        id: `d${++seq}`,
        origin: 'manual',
        ideaId,
        generatedDraftId: null,
        round: rows.length + 1,
        submittedBy: by,
        submittedAt: new Date(),
        status: 'waiting',
        decidedBy: null,
        decidedAt: null,
        assignee: null,
        assigneeUserId: null,
        assigneeSeenAt: null,
        feedback: null,
        opportunityId: null,
        ideaPageId: o.pageId ?? null,
      } as OwnerDecisionListRow;
      rows.push(r);
      return r;
    },
    decide: async <T>(
      id: string,
      _ideaId: string,
      claim: DecisionClaim,
      then: (tx: never, m: never) => Promise<T>,
    ) => {
      const r = rows.find((x) => x.id === id && x.status === 'waiting');
      if (!r) return null;
      const before = { ...r };
      Object.assign(r, {
        status: claim.status,
        decidedBy: claim.decidedBy,
        decidedAt: new Date(),
        assignee: claim.status === 'accepted' ? claim.assignee : null,
        assigneeUserId:
          claim.status === 'accepted' ? claim.assigneeUserId : null,
        feedback: claim.status === 'accepted' ? null : claim.feedback,
        reason: claim.status === 'accepted' ? null : claim.reason,
      });
      const tx = {
        opportunity: () => ({
          setIdeaState: async (s: string) => {
            ideaStates.push(s);
            idea.state = s;
          },
          withdrawOutCards: async () => 0,
          notify: async (n: unknown) => {
            notices.push(n);
          },
        }),
      };
      try {
        return { row: r, out: await then(tx as never, {} as never) };
      } catch (e) {
        Object.assign(r, before);
        throw e;
      }
    },
    decideGenerated: async <T>(
      id: string,
      draftId: string,
      claim: DecisionClaim,
      then: (m: never) => Promise<T>,
    ) => {
      const r = rows.find(
        (x) =>
          x.id === id &&
          x.generatedDraftId === draftId &&
          x.status === 'waiting',
      );
      if (!r) return null;
      const before = { ...r };
      Object.assign(r, {
        status: claim.status,
        decidedBy: claim.decidedBy,
        decidedAt: new Date(),
        assignee: claim.status === 'accepted' ? claim.assignee : null,
        assigneeUserId:
          claim.status === 'accepted' ? claim.assigneeUserId : null,
        feedback: claim.status === 'accepted' ? null : claim.feedback,
        reason: claim.status === 'accepted' ? null : claim.reason,
      });
      try {
        return { row: r, out: await then({} as never) };
      } catch (e) {
        Object.assign(r, before);
        throw e;
      }
    },
    rejectionFeedbackSince: async (since, limit) => {
      feedbackLimits.push(limit);
      return rows
        .filter(
          (r) => r.status === 'rejected' && r.decidedAt! > since && r.feedback,
        )
        .map((r) => ({
          decisionId: r.id,
          origin: r.origin,
          ideaId: r.ideaId,
          generatedDraftId: r.generatedDraftId,
          round: r.round,
          feedback: r.feedback!,
          decidedBy: r.decidedBy,
          decidedAt: r.decidedAt!,
        }));
    },
    setOpportunity: async (_m, id, opportunityId) => {
      rows.find((x) => x.id === id)!.opportunityId = opportunityId;
    },
    withdrawWaiting: async () => {
      let n = 0;
      for (const r of rows)
        if (r.status === 'waiting') {
          r.status = 'withdrawn';
          n += 1;
        }
      return n;
    },
    markSeen: async (id, userId) => {
      const r = rows.find((x) => x.id === id && x.assigneeUserId === userId);
      if (!r || r.assigneeSeenAt) return false;
      r.assigneeSeenAt = new Date();
      return true;
    },
    names: async (ids) => new Map(ids.map((i) => [i, `User ${i}`])),
    ownerIds: async () => opts.owners ?? [OWNER, OTHER_OWNER],
    insertChange: async () => 'c1',
    finishChange: async () => undefined,
    changes: async () => [],
    reapChanges: async () => undefined,
  };
  let ready = true;
  const generator = {
    afterWrite: async (_tx: unknown, o: unknown) => {
      afterWrites.push(o);
      return ready
        ? {
            move: 'generate',
            code: 'OPP-0001',
            opportunityId: 'opp-1',
            ownerChoosesLeader: false,
          }
        : null;
    },
    pending: async () => opts.settled ?? true,
  };
  const captures = {
    find: async (id: string) => (id === IDEA ? { ...idea } : null),
    update: async (_id: string, patch: { state?: string }) => {
      if (patch.state) idea.state = patch.state;
    },
  };
  const pieces = {
    read: async (_id: string, fn: (tx: never) => unknown) =>
      fn({
        pieces: async () => [
          {
            id: 'p1',
            pieceAgent: 'idea',
            criteriaSetId: 's1',
            state: 'locked',
          },
        ],
        criteria: async () => [
          {
            setId: 's1',
            criteriaSetId: 's1',
            key: 'outcome',
            label: 'Outcome',
            required: true,
            position: 0,
          },
        ],
        evidence: async () =>
          opts.agentWrote
            ? [
                {
                  id: 'e1',
                  ideaPieceId: 'p1',
                  criterionKey: 'outcome',
                  kind: 'answer',
                  grade: 'met',
                  counts: true,
                  recordedBy: 'code_check',
                  sourceRef: 'agent_written:answer',
                  quote: 'Fewer give up.',
                  withdrawnAt: null,
                },
              ]
            : [],
      } as never),
  };
  const toggles = { hasToggle: async (userId: number) => hub.has(userId) };
  const pages = {
    on: async () => true,
    one: async (id: string) => ({
      id,
      onePage: { bet: {} },
      miniPrd: null,
      checks: [],
    }),
    forWriter: jest.fn(async () => ({ state: 'ready', ...opts.page })),
    toSend: jest.fn(async () => {
      if (!opts.page!.passed) throw new ConflictException('Not passed.');
      return 'page-1';
    }),
    change: jest.fn(async () => undefined),
    keepBet: jest.fn(async () => undefined),
  };
  const service = new OwnerDecisionsService(
    store,
    pieces as never,
    generator as never,
    captures as never,
    {} as never,
    toggles as never,
    { isEligiblePerson: async (id: number) => hub.has(id) } as never,
    undefined,
    opts.generated ? generatedPort : undefined,
    undefined,
    opts.page ? (pages as never) : undefined,
  );
  /** A waiting decision on a draft the Hub agent wrote: no idea, no creator. */
  const addAgentRow = () => {
    const r = {
      id: `g${++seq}`,
      origin: 'agent',
      ideaId: null,
      generatedDraftId: DRAFT,
      round: 1,
      submittedBy: null,
      submittedAt: new Date(),
      status: 'waiting',
      decidedBy: null,
      decidedAt: null,
      assignee: null,
      assigneeUserId: null,
      assigneeSeenAt: null,
      feedback: null,
      opportunityId: null,
      title: null,
      draftSummary: 'Setup takes too long for new counsellors.',
      ideaState: null,
      ownerUserId: null,
      ownerName: null,
    } as unknown as OwnerDecisionListRow;
    rows.push(r);
    return r;
  };
  return {
    service,
    pages,
    rows,
    notices,
    ideaStates,
    afterWrites,
    idea,
    addAgentRow,
    placeFree: generatedPort.placeFree,
    draftCalls,
    feedbackLimits,
    notReady: () => {
      ready = false;
    },
  };
}

describe('Product owner decisions (HP11)', () => {
  it('sends a settled idea by itself the first time only', async () => {
    const w = world();
    expect(await w.service.autoSubmit(IDEA)).toMatchObject({ round: 1 });
    expect(await w.service.autoSubmit(IDEA)).toBeNull();
    expect(w.rows).toHaveLength(1);
  });

  it('sends nothing while some of it is unsettled, or when its creator lacks the Hub', async () => {
    expect(await world({ settled: false }).service.autoSubmit(IDEA)).toBeNull();
    expect(await world({ hub: [OWNER] }).service.autoSubmit(IDEA)).toBeNull();
  });

  it('waits for its creator to send it when the agent wrote part of it (12-22)', async () => {
    const w = world({ agentWrote: true });
    expect(await w.service.autoSubmit(IDEA)).toBeNull();
    // Opening the page doesn't send it either.
    const mine = await w.service.forIdea(CREATOR, IDEA);
    expect(mine).toMatchObject({ canSend: true });
    expect(mine.parts).toEqual([
      expect.objectContaining({ key: 'outcome', by: 'agent' }),
    ]);
    expect(w.rows).toHaveLength(0);
    await w.service.sendAgain(CREATOR, IDEA);
    expect(w.rows).toHaveLength(1);
    expect((await w.service.forIdea(CREATOR, IDEA)).canSend).toBe(false);
  });

  it('with a metric, is submitted by its writer, only once every check passed (12-29)', async () => {
    const no = world({ page: { passed: false } });
    // Settled, and still not sent by itself: not after a piece, not when it is opened.
    expect(await no.service.autoSubmit(IDEA)).toBeNull();
    expect(await no.service.forIdea(CREATOR, IDEA)).toMatchObject({
      canSend: false,
      page: { passed: false },
    });
    await expect(no.service.sendAgain(CREATOR, IDEA)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(no.rows).toHaveLength(0);

    const w = world({ page: { passed: true } });
    expect((await w.service.forIdea(CREATOR, IDEA)).canSend).toBe(true);
    // Another reader neither sees the page nor starts a check.
    w.pages.forWriter.mockClear();
    expect((await w.service.forIdea(OWNER, IDEA)).page).toBeNull();
    expect(w.pages.forWriter).not.toHaveBeenCalled();
    await expect(w.service.checkPage(OWNER, IDEA, null)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const sent = await w.service.sendAgain(CREATOR, IDEA);
    expect(sent).toMatchObject({ canSend: false, page: null });
    expect(w.rows[0].ideaPageId).toBe('page-1');
    expect(await w.service.detail(OWNER, w.rows[0].id)).toMatchObject({
      page: { onePage: { bet: {} } },
    });
    await w.service.accept(OWNER, w.rows[0].id, { assignee: 'builder' });
    expect(w.pages.keepBet).toHaveBeenCalledWith(IDEA, 'page-1', OWNER);
  });

  it('lists a waiting idea for every product owner, and for nobody else', async () => {
    const w = world();
    await w.service.autoSubmit(IDEA);
    expect((await w.service.decisionsFor(OWNER)).owner).toHaveLength(1);
    expect((await w.service.decisionsFor(OTHER_OWNER)).owner).toHaveLength(1);
    expect((await w.service.decisionsFor(BUILDER_PERSON)).owner).toHaveLength(
      0,
    );
    // Rule 9: no Hub, nothing at all, even for a listed owner.
    const off = world({ hub: [CREATOR], owners: [NO_HUB] });
    await off.service.autoSubmit(IDEA);
    expect(await off.service.decisionsFor(NO_HUB)).toEqual({
      owner: [],
      assigned: [],
    });
  });

  it('accepts for a person: they lead it, Accepted for building, and get a card and a notice', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    const out = await w.service.accept(OWNER, d!.id, {
      assignee: 'person',
      assigneeUserId: BUILDER_PERSON,
    });
    expect(out).toEqual({
      code: 'OPP-0001',
      opportunityId: 'opp-1',
      assignee: 'person',
    });
    expect(w.afterWrites).toEqual([
      { acceptedBy: OWNER, assign: { leaderUserId: BUILDER_PERSON } },
    ]);
    expect(w.rows[0]).toMatchObject({
      status: 'accepted',
      opportunityId: 'opp-1',
    });
    expect(w.notices).toEqual([
      expect.objectContaining({ userId: BUILDER_PERSON, kind: 'leading' }),
    ]);
    expect(
      (await w.service.decisionsFor(BUILDER_PERSON)).assigned,
    ).toHaveLength(1);
    await w.service.seen(BUILDER_PERSON, d!.id);
    expect(
      (await w.service.decisionsFor(BUILDER_PERSON)).assigned,
    ).toHaveLength(0);
    // It left the other owner's queue.
    expect((await w.service.decisionsFor(OTHER_OWNER)).owner).toHaveLength(0);
  });

  it('accepts for Builder: the decider leads it', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await w.service.accept(OWNER, d!.id, { assignee: 'builder' });
    expect(w.afterWrites).toEqual([
      { acceptedBy: OWNER, assign: { leaderUserId: OWNER } },
    ]);
    expect(w.notices).toEqual([]);
  });

  it('first decision wins: the second owner is told who decided', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await w.service.accept(OWNER, d!.id, { assignee: 'builder' });
    await expect(
      w.service.reject(OTHER_OWNER, d!.id, { feedback: 'Not now please.' }),
    ).rejects.toThrow(
      new ConflictException(`User ${OWNER} already accepted it.`),
    );
  });

  it('refuses a non-owner, a missing assignee and an assignee without the Hub', async () => {
    const w = world({ hub: [CREATOR, OWNER, OTHER_OWNER, BUILDER_PERSON] });
    const d = await w.service.autoSubmit(IDEA);
    await expect(
      w.service.accept(BUILDER_PERSON, d!.id, { assignee: 'builder' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(w.service.accept(OWNER, d!.id, {})).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      w.service.accept(OWNER, d!.id, {
        assignee: 'person',
        assigneeUserId: NO_HUB,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(w.rows[0].status).toBe('waiting');
  });

  it('Decided lists what the caller decided, and only that (12-24)', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    expect(await w.service.decidedFor(OWNER)).toEqual([]);
    await w.service.accept(OWNER, d!.id, {
      assignee: 'person',
      assigneeUserId: BUILDER_PERSON,
    });
    expect(await w.service.decidedFor(OWNER)).toEqual([
      expect.objectContaining({ id: d!.id, status: 'accepted' }),
    ]);
    expect(await w.service.decidedFor(OTHER_OWNER)).toEqual([]);
  });

  it('undoes the claim when the idea is no longer ready', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    w.notReady();
    await expect(
      w.service.accept(OWNER, d!.id, { assignee: 'builder' }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(w.rows[0].status).toBe('waiting');
  });

  it('rejects only with feedback: the idea closes and its creator is told why', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await expect(
      w.service.reject(OWNER, d!.id, { feedback: ' ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await w.service.reject(OWNER, d!.id, { feedback: 'Too broad for now.' });
    expect(w.ideaStates).toEqual(['closed']);
    expect(w.notices).toEqual([
      expect.objectContaining({
        userId: CREATOR,
        kind: 'set_aside',
        text: expect.stringContaining('Too broad for now.'),
      }),
    ]);
    const view = await w.service.forIdea(CREATOR, IDEA);
    expect(view.latest).toMatchObject({
      status: 'rejected',
      feedback: 'Too broad for now.',
    });
    expect(view.canSendAgain).toBe(false);
  });

  it('after a rejection: reopen resumes the interview, then the creator sends it again as round 2', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await w.service.reject(OWNER, d!.id, { feedback: 'Narrow it.' });
    // CaptureService.reopen moves a closed idea to Not started, then asks the hook.
    w.idea.state = 'not_started';
    expect(await w.service.resumeAfterReject(CREATOR, IDEA)).toBe(true);
    expect(w.idea.state).toBe('in_interview');
    expect((await w.service.forIdea(CREATOR, IDEA)).canSendAgain).toBe(true);
    expect(await w.service.readyToSendAgain(IDEA)).toBe(true);
    await expect(w.service.sendAgain(OWNER, IDEA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const again = await w.service.sendAgain(CREATOR, IDEA);
    expect(again.latest).toMatchObject({ round: 2, status: 'waiting' });
    // The owner sees the earlier feedback beside it.
    expect((await w.service.decisionsFor(OWNER)).owner[0]).toMatchObject({
      round: 2,
      earlierFeedback: 'Narrow it.',
    });
  });

  it('12-28: one click is reason enough, except Other, and it is kept in words', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await expect(
      w.service.reject(OWNER, d!.id, { reason: 'other' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      w.service.reject(OWNER, d!.id, { reason: 'made_up', feedback: 'words' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await w.service.reject(OWNER, d!.id, {
      reason: 'not_priority',
      feedback: 'Maybe in spring.',
    });
    expect(w.rows[0]).toMatchObject({
      status: 'rejected',
      reason: 'not_priority',
      feedback: 'Not a priority. Maybe in spring.',
    });
  });

  it('12-28: Not now keeps it waiting, at the back, for product owners only', async () => {
    const w = world();
    const d = await w.service.autoSubmit(IDEA);
    await expect(w.service.notNow(CREATOR, d!.id, true)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await w.service.notNow(OWNER, d!.id, true);
    const { owner } = await w.service.decisionsFor(OWNER);
    expect(owner).toMatchObject([{ id: d!.id, notNow: true, why: null }]);
    await w.service.reject(OWNER, d!.id, { reason: 'unclear' });
    await expect(w.service.notNow(OWNER, d!.id, true)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('a closed idea leaves the queue', async () => {
    const w = world();
    await w.service.autoSubmit(IDEA);
    await w.service.withdraw(IDEA);
    expect((await w.service.decisionsFor(OWNER)).owner).toHaveLength(0);
  });

  it('reopened after it was withdrawn and settled again: it goes out by itself as round 2', async () => {
    const w = world();
    await w.service.autoSubmit(IDEA);
    await w.service.withdraw(IDEA);
    expect(await w.service.autoSubmit(IDEA)).toMatchObject({ round: 2 });
  });

  it("the creator's read sends a settled idea whose automatic send never landed", async () => {
    const w = world();
    expect(w.rows).toHaveLength(0);
    const view = await w.service.forIdea(CREATOR, IDEA);
    expect(view.latest).toMatchObject({ round: 1, status: 'waiting' });
    // An owner's read never sends it.
    const v = world();
    expect((await v.service.forIdea(OWNER, IDEA)).latest).toBeNull();
    expect(v.rows).toHaveLength(0);
  });

  it('toggle off: every read and decision refuses, and nothing is sent', async () => {
    const w = world({ hub: [] });
    expect(await w.service.autoSubmit(IDEA)).toBeNull();
    await expect(w.service.forIdea(CREATOR, IDEA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(
      w.service.accept(OWNER, 'd1', { assignee: 'builder' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      w.service.reject(OWNER, 'd1', { feedback: 'Nope nope.' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(w.service.sendAgain(CREATOR, IDEA)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(w.service.decidedFor(OWNER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(w.rows).toEqual([]);
  });

  it('hides an idea from someone who is neither its creator nor an owner', async () => {
    const w = world();
    await w.service.autoSubmit(IDEA);
    await expect(
      w.service.forIdea(BUILDER_PERSON, IDEA),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('hand-off to the weekly generator (origin, generatedDraftId)', () => {
    it('a manual idea is sent with origin manual and no generated draft', async () => {
      const w = world();
      expect(await w.service.autoSubmit(IDEA)).toMatchObject({
        origin: 'manual',
        generatedDraftId: null,
      });
    });

    it('an agent row cannot be decided until the generator registers its port', async () => {
      const w = world();
      const g = w.addAgentRow();
      await expect(
        w.service.accept(OWNER, g.id, { assignee: 'builder' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(w.rows.find((r) => r.id === g.id)!.status).toBe('waiting');
    });

    it('accepts an agent draft without a creator: the port writes the Opportunity, nobody else is told', async () => {
      const w = world({ generated: true });
      const g = w.addAgentRow();
      const out = await w.service.accept(OWNER, g.id, {
        assignee: 'person',
        assigneeUserId: BUILDER_PERSON,
      });
      expect(out).toEqual({
        code: 'OPP-0099',
        opportunityId: 'opp-g',
        assignee: 'person',
      });
      expect(w.draftCalls).toEqual([
        {
          kind: 'accept',
          o: {
            decisionId: g.id,
            generatedDraftId: DRAFT,
            decidedBy: OWNER,
            leaderUserId: BUILDER_PERSON,
          },
        },
      ]);
      expect(w.rows.find((r) => r.id === g.id)).toMatchObject({
        status: 'accepted',
        opportunityId: 'opp-g',
      });
      // The idea path never ran: no idea Opportunity, no idea state, no creator notice.
      expect(w.afterWrites).toEqual([]);
      expect(w.ideaStates).toEqual([]);
      expect(w.notices).toEqual([]);
      // The first decision still wins.
      await expect(
        w.service.reject(OTHER_OWNER, g.id, { feedback: 'Too late now' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects an agent draft with feedback: closed for good, no idea closed, no notice', async () => {
      const w = world({ generated: true });
      const g = w.addAgentRow();
      await expect(
        w.service.reject(OWNER, g.id, { feedback: '' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(
        await w.service.reject(OWNER, g.id, { feedback: 'Not a real pain' }),
      ).toEqual({ status: 'rejected' });
      expect(w.draftCalls).toEqual([
        {
          kind: 'reject',
          o: {
            decisionId: g.id,
            generatedDraftId: DRAFT,
            decidedBy: OWNER,
            feedback: 'Not a real pain',
          },
        },
      ]);
      expect(w.ideaStates).toEqual([]);
      expect(w.notices).toEqual([]);
    });

    it('12-29: sent back with a comment: undecided, written again, and a place is free', async () => {
      const w = world({ generated: true });
      const g = w.addAgentRow();
      for (const c of ['', '  ', 'x'.repeat(2001), null])
        await expect(w.service.sendBack(OWNER, g.id, c)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      await expect(
        w.service.sendBack(CREATOR, g.id, 'Make it smaller'),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(w.draftCalls).toEqual([]);
      expect(
        await w.service.sendBack(OWNER, g.id, ' Make it smaller '),
      ).toEqual({ status: 'sent_back' });
      expect(w.draftCalls).toEqual([
        {
          kind: 'sendBack',
          o: {
            generatedDraftId: DRAFT,
            decidedBy: OWNER,
            comment: 'Make it smaller',
          },
        },
      ]);
      expect(w.rows.find((r) => r.id === g.id)).toMatchObject({
        status: 'withdrawn',
        reason: 'sent_back',
        feedback: 'Make it smaller',
      });
      expect(w.placeFree).toHaveBeenCalledTimes(1);
      // Not a rejection: nothing learns "no" from it.
      expect(await w.service.rejectionFeedbackSince(new Date(0))).toEqual([]);
      await expect(
        w.service.accept(OWNER, g.id, { assignee: 'builder' }),
      ).rejects.toThrow(/sent back/);
    });

    it("12-29: a person's own can't be sent back this way", async () => {
      const w = world({ generated: true });
      const d = await w.service.autoSubmit(IDEA);
      await expect(
        w.service.sendBack(OWNER, d!.id, 'Make it smaller'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('12-29: only the parts the owner ticked are passed on', async () => {
      const w = world({ generated: true });
      const g = w.addAgentRow();
      await w.service.accept(OWNER, g.id, {
        assignee: 'person',
        assigneeUserId: BUILDER_PERSON,
        keep: [1],
        version: 'v1',
      });
      expect(w.draftCalls[0].o).toMatchObject({ keep: [1], version: 'v1' });
    });

    it.each([
      ['sent_back', 'It was sent back to be written again.'],
      ['recheck', 'It was sent back to be written again.'],
      [null, 'It was withdrawn.'],
    ])(
      '12-29: one gone from the list (%s) says what became of it',
      async (reason, words) => {
        const w = world({ generated: true });
        const g = w.addAgentRow();
        Object.assign(g, { status: 'withdrawn', reason });
        await expect(
          w.service.reject(OWNER, g.id, { feedback: 'No thanks' }),
        ).rejects.toThrow(words);
      },
    );

    it('reads rejection feedback since a time, for both origins, with the decision id', async () => {
      const w = world({ generated: true });
      const since = new Date(Date.now() - 1000);
      const d = await w.service.autoSubmit(IDEA);
      await w.service.reject(OWNER, d!.id, { feedback: 'Needs a user' });
      const g = w.addAgentRow();
      await w.service.reject(OWNER, g.id, { feedback: 'Duplicate' });
      const out = await w.service.rejectionFeedbackSince(since);
      expect(out).toEqual([
        expect.objectContaining({
          decisionId: d!.id,
          origin: 'manual',
          ideaId: IDEA,
          feedback: 'Needs a user',
        }),
        expect.objectContaining({
          decisionId: g.id,
          origin: 'agent',
          generatedDraftId: DRAFT,
          feedback: 'Duplicate',
        }),
      ]);
      expect(
        await w.service.rejectionFeedbackSince(new Date(Date.now() + 60_000)),
      ).toEqual([]);
      await w.service.rejectionFeedbackSince(since, 10_000);
      expect(w.feedbackLimits).toEqual([500, 500, 500]);
    });

    it("chunk 13g: an agent row is in the owner's list as a generated draft, from nobody", async () => {
      const w = world({ generated: true });
      w.addAgentRow();
      const owner = (await w.service.decisionsFor(OWNER)).owner;
      expect(owner).toHaveLength(1);
      expect(owner[0]).toMatchObject({
        generatedDraftId: DRAFT,
        from: null,
        summary: 'Setup takes too long for new counsellors.',
      });
    });
  });

  it('a change asked for in words is made at once, and the chat says only that it was made', async () => {
    const finished: unknown[] = [];
    const base = world();
    const store = {
      ...(base.service as unknown as { store: object }).store,
      insertChange: async () => 'c1',
      finishChange: async (_id: string, patch: unknown) => {
        finished.push(patch);
      },
    };
    const prd = {
      ideaSections: async () => ({
        title: 'T',
        version: 5,
        sections: [{ key: 'scope', heading: 'Scope', markdown: 'Old.' }],
      }),
      editIdeaFromChat: async () => 6,
    };
    const suggester = {
      suggest: async () => ({
        section: 'scope',
        markdown: 'New.',
        reply: "I haven't changed the PRD. Here's the edit I'd make:",
      }),
    };
    const service = new OwnerDecisionsService(
      store as never,
      { read: async () => true } as never,
      { pending: async () => true } as never,
      {
        find: async () => ({
          id: IDEA,
          ownerUserId: CREATOR,
          state: 'in_interview',
        }),
      } as never,
      prd as never,
      { hasToggle: async () => true } as never,
      { isEligiblePerson: async () => true } as never,
      suggester as never,
    );
    await service.askChange(CREATOR, IDEA, 'Scope: one cohort first.');
    await Promise.all([...service.running]);
    expect(finished).toEqual([
      expect.objectContaining({
        status: 'applied',
        reply: null,
        heading: 'Scope',
        version: 6,
      }),
    ]);
  });
});

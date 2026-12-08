import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PieceStateService } from '../pieces/piece-state.service';
import {
  JUDGE_UNAVAILABLE,
  UnavailableGradingJudge,
  type PieceGradingJudge,
  type PieceGradingResult,
} from '../pieces/piece-grading.judge';
import type {
  CriterionRow,
  EventRow,
  EvidenceRow,
  IdeaFacts,
  IdeaPieceRow,
  PieceStorePort,
  PieceTx,
  ReopenHolderRow,
} from '../pieces/pieces.store';
import type { MatrixCell, PinRow } from '../pieces/pieces.rules';

const ME = 7;
const OTHER = 8;
const PO = 9;
const IDEA = 'idea-1';

/** Settings and Hub rows, in memory, with the same scoping and writes as PieceStore. */
class World {
  ideas = new Map<string, IdeaFacts>();
  pieces = [
    {
      id: 'p-case',
      key: 'opportunity_case',
      name: 'Opportunity case',
      agent: 'idea',
      position: 0,
    },
    {
      id: 'p-design',
      key: 'design_doc',
      name: 'Design doc',
      agent: 'design',
      position: 1,
    },
  ];
  sets: { id: string; pieceId: string; version: number; isCurrent: boolean }[] =
    [
      { id: 's-case-1', pieceId: 'p-case', version: 1, isCurrent: true },
      { id: 's-design-1', pieceId: 'p-design', version: 1, isCurrent: true },
    ];
  criteria: CriterionRow[] = [
    crit('s-case-1', 'who_it_affects', 'answer'),
    crit('s-case-1', 'how_we_know', 'source'),
    crit('s-case-1', 'nice_to_have', 'answer', false),
    {
      ...crit('s-design-1', 'screen_states', 'answer'),
      answeredBy: 'piece_expertise',
    },
  ];
  matrix: { id: string; cells: (MatrixCell & { typeId: string })[] } | null = {
    id: 'm-1',
    cells: [
      { typeId: 't-feature', pieceId: 'p-case', requirement: 'required' },
      {
        typeId: 't-feature',
        pieceId: 'p-design',
        requirement: 'required_if_ui',
      },
    ],
  };
  ideaPieces: Omit<
    IdeaPieceRow,
    | 'pieceKey'
    | 'pieceName'
    | 'pieceAgent'
    | 'piecePosition'
    | 'criteriaVersion'
    | 'currentCriteriaSetId'
    | 'currentCriteriaVersion'
  >[] = [];
  evidence: EvidenceRow[] = [];
  events: EventRow[] = [];
  holder: ReopenHolderRow | null = null;
  productOwner: number | null = PO;
  tags = new Map<number, string[]>();
  pieceTagRows = [{ pieceId: 'p-design', tagId: 'tag-design' }];
  links: { ideaId: string; id: string; title: string; words: string }[] = [];
  locks = 0;
  private n = 0;
  id(prefix: string) {
    this.n += 1;
    return `${prefix}-${this.n}`;
  }
}

function crit(
  criteriaSetId: string,
  key: string,
  evidenceRule: CriterionRow['evidenceRule'],
  required = true,
): CriterionRow {
  return {
    criteriaSetId,
    key,
    label: key.replace(/_/g, ' '),
    check: `${key} is clear`,
    required,
    evidenceRule,
    answeredBy: 'idea_owner',
    expertiseTagId: null,
    position: 0,
  };
}

class MemoryTx implements PieceTx {
  constructor(
    private readonly w: World,
    private readonly ideaId: string,
  ) {}
  async idea() {
    return this.w.ideas.get(this.ideaId) ?? null;
  }
  async pieces(): Promise<IdeaPieceRow[]> {
    return this.w.ideaPieces
      .filter((p) => p.ideaId === this.ideaId)
      .map((p) => {
        const piece = this.w.pieces.find((x) => x.id === p.pieceId)!;
        const set = this.w.sets.find((s) => s.id === p.criteriaSetId)!;
        const cur = this.w.sets.find(
          (s) =>
            s.pieceId === p.pieceId && s.isCurrent && s.id !== p.criteriaSetId,
        );
        return {
          ...p,
          pieceKey: piece.key,
          pieceName: piece.name,
          pieceAgent: piece.agent as IdeaPieceRow['pieceAgent'],
          piecePosition: piece.position,
          criteriaVersion: set.version,
          currentCriteriaSetId: cur?.id ?? null,
          currentCriteriaVersion: cur?.version ?? null,
        };
      });
  }
  async criteria(ids: string[]) {
    return this.w.criteria.filter((c) => ids.includes(c.criteriaSetId));
  }
  async evidence() {
    return this.w.evidence.filter((e) =>
      this.w.ideaPieces.some(
        (p) => p.id === e.ideaPieceId && p.ideaId === this.ideaId,
      ),
    );
  }
  async events() {
    return this.w.events
      .filter((e) =>
        this.w.ideaPieces.some(
          (p) => p.id === e.ideaPieceId && p.ideaId === this.ideaId,
        ),
      )
      .slice()
      .reverse();
  }
  async currentMatrixForType(typeId: string) {
    if (!this.w.matrix) return null;
    return {
      matrixVersionId: this.w.matrix.id,
      cells: this.w.matrix.cells
        .filter((c) => c.typeId === typeId)
        .map(({ pieceId, requirement }) => ({ pieceId, requirement })),
    };
  }
  async currentSets(pieceIds: string[]) {
    return this.w.sets
      .filter((s) => s.isCurrent && pieceIds.includes(s.pieceId))
      .map((s) => ({ pieceId: s.pieceId, criteriaSetId: s.id }));
  }
  async reopenHolder() {
    return this.w.holder;
  }
  async productOwnerUserId() {
    return this.w.productOwner;
  }
  async tagsOf(userId: number) {
    return new Set(this.w.tags.get(userId) ?? []);
  }
  async pieceTags(pieceIds: string[]) {
    const out = new Map<string, string[]>();
    for (const r of this.w.pieceTagRows.filter((r) =>
      pieceIds.includes(r.pieceId),
    )) {
      out.set(r.pieceId, [...(out.get(r.pieceId) ?? []), r.tagId]);
    }
    return out;
  }
  async linkedIdeas() {
    return this.w.links
      .filter((l) => l.ideaId === this.ideaId)
      .map(({ id, title, words }) => ({ id, title, words }));
  }
  async insertPieces(matrixVersionId: string, rows: PinRow[]) {
    for (const r of rows) {
      this.w.ideaPieces.push({
        id: this.w.id('ip'),
        ideaId: this.ideaId,
        pieceId: r.pieceId,
        criteriaSetId: r.criteriaSetId,
        matrixVersionId,
        requirement: r.requirement,
        needed: r.needed,
        state: 'open',
        lockedAt: null,
      });
    }
  }
  async updatePiece(id: string, patch: Partial<IdeaPieceRow>) {
    const row = this.w.ideaPieces.find(
      (p) => p.id === id && p.ideaId === this.ideaId,
    )!;
    Object.assign(
      row,
      Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined),
      ),
    );
    if (row.state === 'open') row.lockedAt = null;
  }
  async insertEvidence(row: Parameters<PieceTx['insertEvidence']>[0]) {
    const id = this.w.id('ev');
    this.w.evidence.push({
      ...row,
      id,
      recordedByName: row.recordedByUserId
        ? `User ${row.recordedByUserId}`
        : null,
      withdrawnAt: null,
      withdrawnBy: null,
      withdrawnByName: null,
      withdrawnReason: null,
      createdAt: new Date(),
    });
    return id;
  }
  async withdrawEvidence(ids: string[], by: number | null, reason: string) {
    for (const e of this.w.evidence.filter(
      (e) => ids.includes(e.id) && !e.withdrawnAt,
    )) {
      Object.assign(e, {
        withdrawnAt: new Date(),
        withdrawnBy: by,
        withdrawnReason: reason,
      });
    }
  }
  async insertEvent(row: Parameters<PieceTx['insertEvent']>[0]) {
    const id = this.w.id('evt');
    this.w.events.push({
      ...row,
      id,
      actorName: null,
      decidedBy: null,
      decidedByName: null,
      decidedAt: null,
      createdAt: new Date(),
    });
    return id;
  }
  async decideProposal(
    id: string,
    status: 'accepted' | 'declined',
    by: number,
  ) {
    const e = this.w.events.find((x) => x.id === id && x.status === 'open');
    if (e) Object.assign(e, { status, decidedBy: by, decidedAt: new Date() });
  }
}

class MemoryStore implements PieceStorePort {
  constructor(private readonly w: World) {}
  async read<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>) {
    return fn(new MemoryTx(this.w, ideaId));
  }
  async write<T>(ideaId: string, fn: (tx: PieceTx) => Promise<T>) {
    this.w.locks += 1;
    return fn(new MemoryTx(this.w, ideaId));
  }
  async summaries() {
    return [];
  }
}

class FakeJudge implements PieceGradingJudge {
  result: PieceGradingResult = { verdicts: [], model: 'fake-critic' };
  calls = 0;
  onGrade?: () => void;
  async grade() {
    this.calls += 1;
    this.onGrade?.();
    return this.result;
  }
}

describe('PieceStateService (chunk 05)', () => {
  let w: World;
  let judge: FakeJudge;
  let service: PieceStateService;

  beforeEach(() => {
    w = new World();
    w.ideas.set(IDEA, {
      id: IDEA,
      ownerUserId: ME,
      state: 'in_interview',
      typeId: 't-feature',
    });
    judge = new FakeJudge();
    service = new PieceStateService(new MemoryStore(w), judge);
  });

  const casePiece = () => w.ideaPieces.find((p) => p.pieceId === 'p-case')!;
  const answer = (key: string, extra: Record<string, unknown> = {}) =>
    service.recordEvidence(ME, IDEA, casePiece().id, {
      criterionKey: key,
      kind: 'answer',
      quote: 'Counsellors in Pune lose ten minutes a session.',
      ...extra,
    });
  const source = (key: string, ref = 'https://example.org/survey') =>
    service.recordEvidence(ME, IDEA, casePiece().id, {
      criterionKey: key,
      kind: 'source',
      sourceRef: ref,
    });
  const lockCase = async () => {
    await service.pin(ME, IDEA);
    await answer('who_it_affects');
    return source('how_we_know');
  };

  describe('pinning (HP5)', () => {
    it("pins every piece the idea's type uses, at its current criteria, once", async () => {
      const view = await service.pin(ME, IDEA);
      expect(view.pinned).toBe(true);
      expect(
        view.pieces.map((p) => [
          p.piece.key,
          p.requirement,
          p.needed,
          p.criteriaVersion,
        ]),
      ).toEqual([
        ['opportunity_case', 'required', true, 1],
        ['design_doc', 'required_if_ui', null, 1],
      ]);
      await service.pin(ME, IDEA);
      expect(w.ideaPieces).toHaveLength(2);
    });

    it('needs a started interview and a type, and refuses a closed idea', async () => {
      w.ideas.get(IDEA)!.state = 'not_started';
      await expect(service.pin(ME, IDEA)).rejects.toThrow(
        /Start the interview/,
      );
      w.ideas.get(IDEA)!.state = 'in_interview';
      w.ideas.get(IDEA)!.typeId = null;
      await expect(service.pin(ME, IDEA)).rejects.toThrow(/Pick a type/);
      expect((await service.view(ME, IDEA)).waitingFor).toBe('type');
      w.ideas.get(IDEA)!.state = 'closed';
      await expect(service.pin(ME, IDEA)).rejects.toThrow(/closed/);
      expect((await service.view(ME, IDEA)).waitingFor).toBe('closed');
    });

    it('pinIfReady is quiet when it cannot pin', async () => {
      w.ideas.get(IDEA)!.typeId = null;
      await expect(service.pinIfReady(ME, IDEA)).resolves.toBeUndefined();
      expect(w.ideaPieces).toHaveLength(0);
    });

    it('refuses a type change once pinned, and allows the same type', async () => {
      await service.pin(ME, IDEA);
      await expect(
        service.assertTypeChange(ME, IDEA, 't-bug'),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.assertTypeChange(ME, IDEA, 't-feature'),
      ).resolves.toBeUndefined();
      await expect(
        service.assertTypeChange(ME, IDEA, undefined),
      ).resolves.toBeUndefined();
    });

    it('a Settings edit never moves a pinned piece; moving is explicit', async () => {
      await service.pin(ME, IDEA);
      w.sets[0].isCurrent = false;
      w.sets.push({
        id: 's-case-2',
        pieceId: 'p-case',
        version: 2,
        isCurrent: true,
      });
      const view = await service.view(ME, IDEA);
      expect(view.pieces[0].criteriaVersion).toBe(1);
      expect(view.pieces[0].newerVersion).toBe(2);
    });
  });

  describe('evidence and the lock rule (HP3)', () => {
    it('locks the piece once every required criterion is met, in code', async () => {
      await service.pin(ME, IDEA);
      let view = await answer('who_it_affects');
      expect(view.pieces[0].state).toBe('open');
      expect(view.pieces[0].counts).toMatchObject({
        requiredMet: 1,
        required: 2,
      });
      view = await source('how_we_know');
      expect(view.pieces[0].state).toBe('locked');
      expect(view.pieces[0].lockedAt).toBeTruthy();
      expect(w.events.filter((e) => e.kind === 'locked')).toEqual([
        expect.objectContaining({
          actor: 'code_check',
          actorCheck: 'lock_rule',
          actorUserId: ME,
        }),
      ]);
      expect(view.summary).toEqual({ pinned: 2, needed: 2, locked: 1 });
      expect(w.locks).toBeGreaterThan(0);
    });

    it("an answer from someone who doesn't answer the check is kept but doesn't count", async () => {
      await service.pin(ME, IDEA);
      const design = w.ideaPieces.find((p) => p.pieceId === 'p-design')!;
      const view = await service.recordEvidence(ME, IDEA, design.id, {
        criterionKey: 'screen_states',
        kind: 'answer',
        quote: 'Empty, loading and error states are drawn.',
      });
      const c = view.pieces[1].criteria[0];
      expect(c.verdict).toBe('partly_met');
      expect(c.evidence[0].counts).toBe(false);
      expect(c.youAnswer).toBe(false);

      w.tags.set(ME, ['tag-design']);
      const after = await service.recordEvidence(ME, IDEA, design.id, {
        criterionKey: 'screen_states',
        kind: 'answer',
        quote: 'Empty, loading and error states are drawn.',
      });
      expect(after.pieces[1].state).toBe('locked');
    });

    it('a quote from a linked idea must be in it word for word', async () => {
      await service.pin(ME, IDEA);
      w.links.push({
        ideaId: IDEA,
        id: 'note-1',
        title: 'Survey note',
        words:
          'Nine of twelve counsellors said they re-type notes after each call.',
      });
      const input = {
        criterionKey: 'how_we_know',
        kind: 'source',
        linkedIdeaId: 'note-1',
      };
      await expect(
        service.recordEvidence(ME, IDEA, casePiece().id, {
          ...input,
          quote: 'all counsellors re-type notes',
        }),
      ).rejects.toThrow(/word for word/);
      await expect(
        service.recordEvidence(ME, IDEA, casePiece().id, {
          ...input,
          linkedIdeaId: 'note-x',
          quote: 'x',
        }),
      ).rejects.toThrow(/Link that idea/);
      const view = await service.recordEvidence(ME, IDEA, casePiece().id, {
        ...input,
        quote: 'they re-type notes after each call',
      });
      expect(view.pieces[0].criteria[1].evidence[0]).toMatchObject({
        linkedNote: { id: 'note-1', title: 'Survey note' },
        sourceLabel: 'Survey note',
      });
    });

    it('refuses unknown checks, kinds, grades, and empty answers or sources', async () => {
      await service.pin(ME, IDEA);
      await expect(answer('not_a_check')).rejects.toThrow(/isn't part of/);
      await expect(
        answer('who_it_affects', { kind: 'vibe' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        answer('who_it_affects', { grade: 'great' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(answer('who_it_affects', { quote: '  ' })).rejects.toThrow(
        /Write the answer/,
      );
      await expect(source('how_we_know', '')).rejects.toThrow(
        /Say where the source is/,
      );
    });

    it('a locked piece still takes a person’s evidence and stays locked', async () => {
      await lockCase();
      const view = await answer('nice_to_have');
      expect(view.pieces[0].state).toBe('locked');
    });

    it('withdrawing evidence works on an open piece; on a locked piece it is a reopen', async () => {
      await service.pin(ME, IDEA);
      const v1 = await answer('who_it_affects');
      const id = v1.pieces[0].criteria[0].evidence[0].id;
      const v2 = await service.withdrawEvidence(
        ME,
        IDEA,
        casePiece().id,
        id,
        'Wrong idea',
      );
      expect(v2.pieces[0].criteria[0]).toMatchObject({ verdict: 'missing' });
      expect(v2.pieces[0].criteria[0].evidence[0].withdrawn).toMatchObject({
        reason: 'Wrong idea',
      });
      await expect(
        service.withdrawEvidence(ME, IDEA, casePiece().id, id, null),
      ).rejects.toBeInstanceOf(NotFoundException);

      await answer('who_it_affects');
      const locked = await source('how_we_know');
      const lockedId = locked.pieces[0].criteria[0].evidence[1].id;
      await expect(
        service.withdrawEvidence(ME, IDEA, casePiece().id, lockedId, null),
      ).rejects.toThrow(/Reopen it/);
    });

    it('says whether a required-if-screens piece is needed', async () => {
      await service.pin(ME, IDEA);
      const design = w.ideaPieces.find((p) => p.pieceId === 'p-design')!;
      const view = await service.setNeeded(ME, IDEA, design.id, false);
      expect(view.summary).toEqual({ pinned: 2, needed: 1, locked: 0 });
      await expect(
        service.setNeeded(ME, IDEA, casePiece().id, false),
      ).rejects.toThrow(/comes from the idea's type/);
      await expect(
        service.setNeeded(ME, IDEA, design.id, 'yes'),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('reopen (rule 6)', () => {
    it('the holder reopens the named checks: their evidence is withdrawn and it relocks only on new evidence', async () => {
      await lockCase();
      const view = await service.reopen(ME, IDEA, casePiece().id, {
        criterionKeys: ['how_we_know'],
        reason: 'The survey was withdrawn.',
      });
      expect(view.pieces[0].state).toBe('open');
      expect(view.pieces[0].criteria.map((c) => c.verdict)).toEqual([
        'met',
        'missing',
        'missing',
      ]);
      expect(w.events.find((e) => e.kind === 'reopened')).toMatchObject({
        actor: 'person',
        actorUserId: ME,
        detail: {
          criterionKeys: ['how_we_know'],
          reason: 'The survey was withdrawn.',
          withdrawn: 1,
        },
      });
      const relocked = await source(
        'how_we_know',
        'https://example.org/new-survey',
      );
      expect(relocked.pieces[0].state).toBe('locked');
    });

    it('needs a reason and known checks, and a locked piece', async () => {
      await service.pin(ME, IDEA);
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'x',
        }),
      ).rejects.toThrow(/already open/);
      await lockCase();
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: ' ',
        }),
      ).rejects.toThrow(/Say why/);
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: [],
          reason: 'x',
        }),
      ).rejects.toThrow(/Pick the checks/);
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['nope'],
          reason: 'x',
        }),
      ).rejects.toThrow(/isn't part of/);
    });

    it('follows the reopen_piece decision: moved to the product owner, the idea owner cannot', async () => {
      await lockCase();
      w.holder = {
        holderKind: 'role',
        holderRole: 'product_owner',
        holderUserId: null,
      };
      expect((await service.view(ME, IDEA)).pieces[0].canReopen).toBe(false);
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'x',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      w.productOwner = ME;
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'x',
        }),
      ).resolves.toBeTruthy();
    });
  });

  describe('code checks and proposals: never a silent change', () => {
    it('a code check records on an open piece and can lock it', async () => {
      await service.pin(ME, IDEA);
      await answer('who_it_affects');
      const out = await service.recordFromCheck(IDEA, casePiece().id, {
        check: 'linked_pr_merged',
        criterionKey: 'how_we_know',
        kind: 'source',
        grade: 'met',
        sourceRef: 'PR 123',
      });
      expect(out).toBe('recorded');
      expect(casePiece().state).toBe('locked');
      expect(w.evidence[w.evidence.length - 1]).toMatchObject({
        recordedBy: 'code_check',
        recordedByCheck: 'linked_pr_merged',
      });
    });

    it('on a locked piece a check records nothing; finding a check no longer met, it proposes (once)', async () => {
      await lockCase();
      const evidenceBefore = w.evidence.length;
      expect(
        await service.recordFromCheck(IDEA, casePiece().id, {
          check: 'c',
          criterionKey: 'how_we_know',
          kind: 'source',
          grade: 'met',
          sourceRef: 'x',
        }),
      ).toBe('ignored');
      const input = {
        check: 'link_check',
        criterionKey: 'how_we_know',
        kind: 'source' as const,
        grade: 'missing' as const,
        sourceRef: 'x',
      };
      expect(await service.recordFromCheck(IDEA, casePiece().id, input)).toBe(
        'proposed',
      );
      expect(await service.recordFromCheck(IDEA, casePiece().id, input)).toBe(
        'proposed',
      );
      expect(w.evidence).toHaveLength(evidenceBefore);
      expect(casePiece().state).toBe('locked');
      const view = await service.view(ME, IDEA);
      expect(view.pieces[0].proposals).toHaveLength(1);
      expect(view.pieces[0].proposals[0].detail.question).toMatch(
        /Reopen Opportunity case\?/,
      );
    });

    it('an agent proposal on an open piece is not needed', async () => {
      await service.pin(ME, IDEA);
      expect(
        await service.proposeReopen(IDEA, casePiece().id, {
          actor: 'agent',
          criterionKeys: ['how_we_know'],
          question: 'Reopen?',
        }),
      ).toBeNull();
    });

    it('accepting reopens its checks; declining keeps the piece locked', async () => {
      await lockCase();
      const id = (await service.proposeReopen(IDEA, casePiece().id, {
        actor: 'agent',
        criterionKeys: ['how_we_know'],
        question: 'The survey link is dead. Reopen?',
      }))!;
      const declined = await service.decideProposal(
        ME,
        IDEA,
        casePiece().id,
        id,
        false,
      );
      expect(declined.pieces[0].state).toBe('locked');
      expect(w.events.find((e) => e.id === id)).toMatchObject({
        status: 'declined',
        decidedBy: ME,
      });
      await expect(
        service.decideProposal(ME, IDEA, casePiece().id, id, true),
      ).rejects.toThrow(/already been answered/);

      const again = (await service.proposeReopen(IDEA, casePiece().id, {
        actor: 'agent',
        criterionKeys: ['how_we_know'],
        question: 'Still dead. Reopen?',
      }))!;
      const accepted = await service.decideProposal(
        ME,
        IDEA,
        casePiece().id,
        again,
        true,
      );
      expect(accepted.pieces[0].state).toBe('open');
      expect(accepted.pieces[0].criteria[1].verdict).toBe('missing');
      expect(w.events.find((e) => e.id === again)).toMatchObject({
        status: 'accepted',
      });
    });

    it('a proposal needs the reopen holder to answer it', async () => {
      await lockCase();
      const id = (await service.proposeReopen(IDEA, casePiece().id, {
        actor: 'agent',
        criterionKeys: ['how_we_know'],
        question: 'Reopen?',
      }))!;
      w.holder = { holderKind: 'person', holderRole: null, holderUserId: PO };
      await expect(
        service.decideProposal(ME, IDEA, casePiece().id, id, false),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('moving to a newer criteria version (HP5)', () => {
    beforeEach(() => {
      w.criteria.push(
        crit('s-case-2', 'who_it_affects', 'answer'),
        crit('s-case-2', 'how_we_know', 'source'),
        crit('s-case-2', 'cost_of_not_doing', 'answer'),
      );
    });
    const newVersion = () => {
      w.sets[0].isCurrent = false;
      w.sets.push({
        id: 's-case-2',
        pieceId: 'p-case',
        version: 2,
        isCurrent: true,
      });
    };

    it('a locked piece opens when the new version asks for more; evidence follows by key', async () => {
      await lockCase();
      newVersion();
      const view = await service.moveToCurrent(ME, IDEA, casePiece().id);
      expect(view.pieces[0]).toMatchObject({
        criteriaVersion: 2,
        newerVersion: null,
        state: 'open',
      });
      expect(view.pieces[0].criteria.map((c) => c.verdict)).toEqual([
        'met',
        'met',
        'missing',
      ]);
      expect(w.events.find((e) => e.kind === 'version_moved')).toMatchObject({
        detail: { from: 1, to: 2, wasLocked: true, state: 'open' },
      });
    });

    it('an open piece can lock on the move', async () => {
      await service.pin(ME, IDEA);
      await answer('who_it_affects');
      await source('how_we_know');
      // locked on v1; reopen, then move to a v2 that the evidence meets
      await service.reopen(ME, IDEA, casePiece().id, {
        criterionKeys: ['who_it_affects'],
        reason: 'x',
      });
      await answer('who_it_affects');
      expect(casePiece().state).toBe('locked');
      await service.reopen(ME, IDEA, casePiece().id, {
        criterionKeys: ['who_it_affects'],
        reason: 'y',
      });
      w.criteria = w.criteria.filter(
        (c) => !(c.criteriaSetId === 's-case-2' && c.key === 'who_it_affects'),
      );
      w.criteria = w.criteria.filter(
        (c) =>
          !(c.criteriaSetId === 's-case-2' && c.key === 'cost_of_not_doing'),
      );
      newVersion();
      const view = await service.moveToCurrent(ME, IDEA, casePiece().id);
      expect(view.pieces[0].state).toBe('locked');
    });

    it('refuses when already on the newest', async () => {
      await service.pin(ME, IDEA);
      await expect(
        service.moveToCurrent(ME, IDEA, casePiece().id),
      ).rejects.toThrow(/newest/);
    });
  });

  describe("the grading judge's seat (port chunk 16)", () => {
    const sources = [
      {
        id: 'S1',
        kind: 'answer' as const,
        label: 'Owner answer',
        text: 'Counsellors in Pune lose ten minutes a session.',
      },
      {
        id: 'S2',
        kind: 'source' as const,
        label: 'Survey',
        text: 'Nine of twelve counsellors re-type notes.',
        sourceRef: 'https://example.org/s',
      },
    ];

    it('the bound judge refuses: no model call is possible yet', async () => {
      await expect(new UnavailableGradingJudge().grade()).rejects.toThrow(
        JUDGE_UNAVAILABLE,
      );
    });

    it('records only quotes found word for word in their source, then the lock rule decides', async () => {
      await service.pin(ME, IDEA);
      judge.result = {
        model: 'fake-critic',
        verdicts: [
          {
            criterion: 'who_it_affects',
            verdict: 'met',
            evidence: [
              { source: 'S1', quote: 'counsellors in Pune lose ten minutes' },
            ],
            reason: '',
          },
          {
            criterion: 'how_we_know',
            verdict: 'met',
            evidence: [{ source: 'S2', quote: 'a survey of 400 people' }],
            reason: '',
          },
          {
            criterion: 'not_in_rubric',
            verdict: 'met',
            evidence: [],
            reason: '',
          },
        ],
      };
      const tally = await service.applyJudgeGrades(
        IDEA,
        casePiece().id,
        sources,
      );
      expect(tally).toEqual({ recorded: 1, proposed: 0, ignored: 2 });
      expect(w.evidence).toEqual([
        expect.objectContaining({
          recordedBy: 'judge',
          recordedByCheck: 'fake-critic',
          kind: 'answer',
          criterionKey: 'who_it_affects',
        }),
      ]);
      expect(casePiece().state).toBe('open');

      judge.result.verdicts = [
        {
          criterion: 'how_we_know',
          verdict: 'met',
          evidence: [
            { source: 'S2', quote: 'nine of twelve counsellors re-type notes' },
          ],
          reason: '',
        },
      ];
      await service.applyJudgeGrades(IDEA, casePiece().id, sources);
      expect(casePiece().state).toBe('locked');
      expect(w.evidence[w.evidence.length - 1]).toMatchObject({
        sourceRef: 'https://example.org/s',
        kind: 'source',
      });
    });

    it('on a locked piece the judge only proposes, and only for a check it finds not met', async () => {
      await lockCase();
      const before = w.evidence.length;
      judge.result.verdicts = [
        {
          criterion: 'who_it_affects',
          verdict: 'met',
          evidence: [],
          reason: '',
        },
        {
          criterion: 'how_we_know',
          verdict: 'partly_met',
          evidence: [],
          reason: 'The survey is two years old.',
        },
      ];
      expect(
        await service.applyJudgeGrades(IDEA, casePiece().id, sources),
      ).toEqual({
        recorded: 0,
        proposed: 1,
        ignored: 1,
      });
      expect(w.evidence).toHaveLength(before);
      expect(casePiece().state).toBe('locked');
      expect(w.events.find((e) => e.kind === 'reopen_proposed')).toMatchObject({
        actor: 'judge',
        status: 'open',
      });
    });

    it('drops grades made against a version the piece left while the judge ran', async () => {
      await service.pin(ME, IDEA);
      judge.onGrade = () => {
        casePiece().criteriaSetId = 's-case-2';
      };
      judge.result.verdicts = [
        {
          criterion: 'who_it_affects',
          verdict: 'met',
          evidence: [
            { source: 'S1', quote: 'counsellors in Pune lose ten minutes' },
          ],
          reason: '',
        },
      ];
      w.sets.push({
        id: 's-case-2',
        pieceId: 'p-case',
        version: 2,
        isCurrent: false,
      });
      expect(
        await service.applyJudgeGrades(IDEA, casePiece().id, sources),
      ).toEqual({
        recorded: 0,
        proposed: 0,
        ignored: 1,
      });
      expect(w.evidence).toHaveLength(0);
    });
  });

  describe('grades that arrive already made (an ally-ai graph through the gateway, chunk 06)', () => {
    it('go through the same quote check and lock rule, without calling the judge', async () => {
      await service.pin(ME, IDEA);
      await answer('who_it_affects');
      const tally = await service.recordJudgeResult(
        IDEA,
        casePiece().id,
        's-case-1',
        [
          {
            id: 'S2',
            kind: 'source',
            label: 'Survey',
            text: 'Nine of twelve counsellors re-type notes.',
            sourceRef: 'https://example.org/s',
          },
        ],
        {
          model: 'critic-x',
          verdicts: [
            {
              criterion: 'how_we_know',
              verdict: 'met',
              evidence: [{ source: 'S2', quote: 'nine of twelve counsellors' }],
              reason: '',
            },
          ],
        },
      );
      expect(tally).toEqual({ recorded: 1, proposed: 0, ignored: 0 });
      expect(judge.calls).toBe(0);
      expect(casePiece().state).toBe('locked');
    });
  });

  describe('ownership', () => {
    it("someone else's idea is a 404 on every route", async () => {
      await service.pin(ME, IDEA);
      const pieceId = casePiece().id;
      const calls = [
        () => service.view(OTHER, IDEA),
        () => service.pin(OTHER, IDEA),
        () => service.assertTypeChange(OTHER, IDEA, 't-bug'),
        () =>
          service.recordEvidence(OTHER, IDEA, pieceId, {
            criterionKey: 'who_it_affects',
            kind: 'answer',
            quote: 'x',
          }),
        () => service.withdrawEvidence(OTHER, IDEA, pieceId, 'ev-1', null),
        () => service.setNeeded(OTHER, IDEA, pieceId, true),
        () =>
          service.reopen(OTHER, IDEA, pieceId, {
            criterionKeys: ['how_we_know'],
            reason: 'x',
          }),
        () => service.decideProposal(OTHER, IDEA, pieceId, 'evt-1', true),
        () => service.moveToCurrent(OTHER, IDEA, pieceId),
      ];
      for (const call of calls) {
        await expect(call()).rejects.toBeInstanceOf(NotFoundException);
      }
      await expect(service.view(ME, 'missing-idea')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});

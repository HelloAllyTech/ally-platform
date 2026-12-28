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
} from '../pieces/piece-grading.judge';
import {
  ME,
  OTHER,
  PO,
  IDEA,
  World,
  testJobs,
  crit,
  MemoryStore,
  FakeJudge,
} from './piece-world';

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

  describe('manual checks from Settings, not from the type (12-23)', () => {
    beforeEach(() => {
      w.manualPins = {
        matrixVersionId: 'm-1',
        rows: [
          {
            pieceId: 'p-case',
            criteriaSetId: w.sets.find((s) => s.pieceId === 'p-case')!.id,
            requirement: 'required',
            needed: true,
          },
        ],
      };
    });

    it('pins the same checks with no type at all', async () => {
      w.ideas.get(IDEA)!.typeId = null;
      expect((await service.view(ME, IDEA)).waitingFor).toBe('setup');
      await service.pinIfReady(ME, IDEA);
      const view = await service.view(ME, IDEA);
      expect(view.pieces.map((p) => p.piece.key)).toEqual(['opportunity_case']);
      expect(view.waitingFor).toBeNull();
    });

    it('lets a type change after pinning: it is only a label', async () => {
      await service.pin(ME, IDEA);
      await expect(
        service.assertTypeChange(ME, IDEA, 't-bug'),
      ).resolves.toBeUndefined();
      expect(w.ideaPieces).toHaveLength(1);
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
      // The design piece has no agent yet, so it isn't counted in "n of m".
      expect(view.summary).toEqual({ pinned: 2, needed: 1, locked: 1 });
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

      w.jobs = testJobs({}, [ME]);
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

    it('follows who Settings lets reopen: only the product owner role, then the idea owner by name', async () => {
      await lockCase();
      w.jobs = testJobs({ reopen_piece: [{ kind: 'role', roleId: 'r-po' }] });
      expect((await service.view(ME, IDEA)).pieces[0].canReopen).toBe(false);
      await expect(
        service.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'x',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      w.jobs = testJobs({ reopen_piece: [{ kind: 'person', userId: ME }] });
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
      w.jobs = testJobs({ reopen_piece: [{ kind: 'person', userId: PO }] });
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

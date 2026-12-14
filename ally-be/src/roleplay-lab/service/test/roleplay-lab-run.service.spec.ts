import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { FindOperator, IsNull, MoreThanOrEqual, Not } from 'typeorm';
import {
  RoleplayLabRunService,
  cleanActivity,
  cleanTranscript,
  playedBy,
  selectionIn,
} from '../roleplay-lab-run.service';

const RUN_ID = '0b8c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
const started = new Date('2026-12-01T10:00:00Z');

const aRun = (over: Record<string, unknown> = {}) => ({
  id: RUN_ID,
  runNumber: 12,
  roleplayId: 'priya-exam-anxiety',
  roleplayCode: 'LAB-001',
  roleplayTitle: 'Priya',
  roleplayVersion: '0.1.0',
  userId: 7,
  language: 'en',
  roomName: 'lab-priya-exam-anxiety-0000abcd',
  startedAt: started,
  endedAt: null,
  endReason: null,
  durationS: null,
  transcript: null,
  activity: null,
  report: null,
  trimmed: null,
  logReceivedAt: null,
  ...over,
});

const build = () => {
  const runs = {
    insert: jest.fn().mockResolvedValue({ identifiers: [{ id: RUN_ID }] }),
    findOneByOrFail: jest.fn().mockResolvedValue(aRun()),
    findOneBy: jest.fn().mockResolvedValue(aRun()),
    delete: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(),
  };
  const feedback = {
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => ({
      id: 'f1',
      createdAt: new Date('2026-12-01T10:10:00Z'),
      ...row,
    })),
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(),
  };
  const comments = {
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => ({
      id: 'c1',
      createdAt: new Date('2026-12-01T10:12:00Z'),
      ...row,
    })),
    find: jest.fn().mockResolvedValue([]),
    createQueryBuilder: jest.fn(),
  };
  const users = {
    find: jest.fn().mockResolvedValue([{ id: 7, name: 'Asha' }]),
  };
  const service = new RoleplayLabRunService(
    runs as never,
    feedback as never,
    comments as never,
    users as never,
  );
  return { service, runs, feedback, comments, users };
};

const line = (seq: number, speaker: 'player' | 'character', text: string) => ({
  seq,
  t: seq,
  speaker,
  text,
  interrupted: false,
});

const CONVERSATION = [
  line(1, 'player', 'Hi Priya, what brings you in?'),
  line(2, 'character', "I guess... exams. I can't sleep."),
  line(3, 'player', 'That sounds hard.'),
];

/** A query builder whose every call chains, ending in `getRawAndEntities`. */
const chainable = (result: unknown) => {
  const qb: Record<string, jest.Mock> = {};
  for (const m of [
    'innerJoin',
    'addSelect',
    'where',
    'andWhere',
    'orderBy',
    'limit',
  ])
    qb[m] = jest.fn(() => qb);
  qb.getRawAndEntities = jest.fn().mockResolvedValue(result);
  return qb;
};

describe('RoleplayLabRunService', () => {
  describe('begin', () => {
    it('records the roleplay, player, language and room', async () => {
      const { service, runs } = build();
      await service.begin({
        roleplay: {
          id: 'priya-exam-anxiety',
          code: 'LAB-001',
          version: '0.1.0',
          title: 'Priya',
        } as never,
        userId: 7,
        language: 'en',
        roomName: 'lab-x',
      });
      expect(runs.insert).toHaveBeenCalledWith({
        roleplayId: 'priya-exam-anxiety',
        roleplayCode: 'LAB-001',
        roleplayVersion: '0.1.0',
        roleplayTitle: 'Priya',
        userId: 7,
        language: 'en',
        roomName: 'lab-x',
      });
      expect(runs.findOneByOrFail).toHaveBeenCalledWith({ id: RUN_ID });
    });

    it('records the practice player of a practice run', async () => {
      const { service, runs } = build();
      await service.begin({
        roleplay: {
          id: 'priya-exam-anxiety',
          code: 'LAB-001',
          version: '0.1.0',
          title: 'Priya',
        } as never,
        userId: 7,
        language: 'en',
        roomName: 'practice-priya-exam-anxiety-0000abcd',
        practicePlayer: 'listener',
      });
      expect(runs.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 7,
          roomName: 'practice-priya-exam-anxiety-0000abcd',
          practicePlayer: 'listener',
        }),
      );
    });
  });

  describe('practiceRunsStartedSince', () => {
    it('counts the practice runs started since then, across the Lab', async () => {
      const { service, runs } = build();
      runs.count.mockResolvedValue(9);
      const since = new Date('2026-12-14T00:00:00Z');
      await expect(service.practiceRunsStartedSince(since)).resolves.toBe(9);
      expect(runs.count).toHaveBeenCalledWith({
        where: {
          practicePlayer: Not(IsNull()),
          startedAt: MoreThanOrEqual(since),
        },
      });
    });
  });

  describe('recordLog', () => {
    const log = {
      roomName: 'lab-priya-exam-anxiety-0000abcd',
      endReason: 'player_left',
      endedAt: '2026-12-01T10:05:00Z',
      transcript: [
        { seq: 1, t: 1.5, speaker: 'player', text: 'Hi', interrupted: false },
      ],
      activity: [{ seq: 1, t: 0, agent: 'Director', kind: 'beat', text: 'x' }],
      report: { skills: [] },
      roleplayVersion: '0.1.1',
    };

    it('stores the cleaned log once, with the version that ran', async () => {
      const { service, runs } = build();
      await expect(service.recordLog(RUN_ID, log)).resolves.toEqual({
        ref: 'LAB-001-R12',
      });
      const [id, patch] = runs.update.mock.calls[0];
      expect(id).toBe(RUN_ID);
      expect(patch).toMatchObject({
        endReason: 'player_left',
        durationS: 300,
        transcript: [
          { seq: 1, t: 1.5, speaker: 'player', text: 'Hi', interrupted: false },
        ],
        activity: [
          {
            seq: 1,
            t: 0,
            agent: 'Director',
            kind: 'beat',
            text: 'x',
            data: {},
          },
        ],
        report: { skills: [] },
        trimmed: null,
        roleplayVersion: '0.1.1',
      });
      expect(patch.logReceivedAt).toBeInstanceOf(Date);
      // An older worker sends no signals.
      expect(patch.signals).toBeNull();
    });

    it("keeps a practice run's signals.practice, cleaned", async () => {
      const { service, runs } = build();
      runs.findOneBy.mockResolvedValue(
        aRun({
          roomName: 'practice-priya-exam-anxiety-1a2b3c4d',
          practicePlayer: 'listener',
        }),
      );
      await service.recordLog(RUN_ID, {
        ...log,
        roomName: 'practice-priya-exam-anxiety-1a2b3c4d',
        endReason: 'practice_done',
        signals: {
          v: 1,
          replies: { count: 0, overBudget: 0 },
          practice: {
            player: 'listener',
            turns: 12,
            intended: { curious_open: 3, validating: 6, neutral: 3 },
            landed: { curious_open: 2, validating: 7, neutral: 3 },
            matched: 10,
            agreement: 0.8333,
            transcript: 'never kept',
          },
        },
      });
      const [, patch] = runs.update.mock.calls[0];
      expect(patch.endReason).toBe('practice_done');
      expect(patch.signals.practice).toEqual({
        player: 'listener',
        turns: 12,
        intended: { curious_open: 3, validating: 6, neutral: 3 },
        landed: { curious_open: 2, validating: 7, neutral: 3 },
        matched: 10,
        agreement: 0.83,
      });
      expect(patch.signals.replies.count).toBe(0);
    });

    it("keeps the run's signals, cleaned", async () => {
      const { service, runs } = build();
      await service.recordLog(RUN_ID, {
        ...log,
        signals: {
          v: 1,
          turns: { player: 6, character: 7, interrupted: 0 },
          pins: ['ING-005@1.1.0', 'not a pin'],
          who: 'Asha',
        },
      });
      const [, patch] = runs.update.mock.calls[0];
      expect(patch.signals).toEqual({
        v: 1,
        turns: { player: 6, character: 7, interrupted: 0 },
        pins: ['ING-005@1.1.0'],
      });
    });

    it('is a 404 for an unknown run', async () => {
      const { service, runs } = build();
      runs.findOneBy.mockResolvedValue(null);
      await expect(service.recordLog(RUN_ID, log)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(service.recordLog('not-a-uuid', log)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("is a 403 for another room's log", async () => {
      const { service, runs } = build();
      await expect(
        service.recordLog(RUN_ID, { ...log, roomName: 'lab-other' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(runs.update).not.toHaveBeenCalled();
    });

    it('is a 409 for a second log', async () => {
      const { service, runs } = build();
      runs.findOneBy.mockResolvedValue(aRun({ logReceivedAt: new Date() }));
      await expect(service.recordLog(RUN_ID, log)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(runs.update).not.toHaveBeenCalled();
    });
  });

  describe('addFeedback', () => {
    it('appends feedback by run reference and names who gave it', async () => {
      const { service, runs, feedback } = build();
      const item = await service.addFeedback('LAB-001-R12', 7, {
        rating: 4,
        whatWorked: '  Felt real ',
        whatToChange: 'Slower to open up',
      });
      expect(runs.findOneBy).toHaveBeenCalledWith({ runNumber: 12 });
      expect(feedback.save).toHaveBeenCalledWith({
        runId: RUN_ID,
        userId: 7,
        rating: 4,
        whatWorked: 'Felt real',
        whatToChange: 'Slower to open up',
      });
      expect(item).toMatchObject({
        runId: RUN_ID,
        rating: 4,
        by: { id: 7, name: 'Asha' },
      });
    });

    it('is a 400 when there is nothing to save', async () => {
      const { service, feedback } = build();
      await expect(
        service.addFeedback('LAB-001-R12', 7, { whatWorked: '   ' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(feedback.save).not.toHaveBeenCalled();
    });

    it("is a 404 when the reference names another roleplay's run", async () => {
      const { service } = build();
      await expect(
        service.addFeedback('LAB-002-R12', 7, { rating: 3 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('addComment', () => {
    const withLog = () =>
      aRun({ transcript: CONVERSATION, logReceivedAt: new Date() });

    it('copies the selected words from the stored line and names who wrote it', async () => {
      const { service, runs, comments } = build();
      runs.findOneBy.mockResolvedValue(withLog());
      const item = await service.addComment('LAB-001-R12', 7, {
        startSeq: 2,
        startOffset: 18,
        endSeq: 2,
        endOffset: 31,
        body: '  Good: she names the symptom, not the feeling. ',
      });
      expect(comments.save).toHaveBeenCalledWith({
        runId: RUN_ID,
        userId: 7,
        startSeq: 2,
        startOffset: 18,
        endSeq: 2,
        endOffset: 31,
        quote: "I can't sleep",
        speaker: 'character',
        body: 'Good: she names the symptom, not the feeling.',
      });
      expect(item).toMatchObject({
        quote: "I can't sleep",
        by: { id: 7, name: 'Asha' },
      });
    });

    it('says "both" for a selection across the two speakers', async () => {
      const { service, runs, comments } = build();
      runs.findOneBy.mockResolvedValue(withLog());
      await service.addComment(RUN_ID, 7, {
        startSeq: 2,
        startOffset: 18,
        endSeq: 3,
        endOffset: 4,
        body: 'Too quick',
      });
      expect(comments.save).toHaveBeenCalledWith(
        expect.objectContaining({
          quote: "I can't sleep.\nThat",
          speaker: 'both',
        }),
      );
    });

    it('is a 400 for a run with no saved conversation', async () => {
      const { service, comments } = build();
      await expect(
        service.addComment('LAB-001-R12', 7, {
          startSeq: 1,
          startOffset: 0,
          endSeq: 1,
          endOffset: 2,
          body: 'x',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(comments.save).not.toHaveBeenCalled();
    });

    it('is a 400 for a selection outside the conversation, or a blank comment', async () => {
      const { service, runs, comments } = build();
      runs.findOneBy.mockResolvedValue(withLog());
      await expect(
        service.addComment('LAB-001-R12', 7, {
          startSeq: 9,
          startOffset: 0,
          endSeq: 9,
          endOffset: 2,
          body: 'x',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.addComment('LAB-001-R12', 7, {
          startSeq: 1,
          startOffset: 0,
          endSeq: 1,
          endOffset: 2,
          body: '   ',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(comments.save).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('pages newest first and averages ratings', async () => {
      const { service, runs, feedback, comments } = build();
      runs.find.mockResolvedValue([
        aRun({ id: 'a', runNumber: 14 }),
        aRun({ id: 'b', runNumber: 13 }),
        aRun({ id: 'c', runNumber: 12 }),
      ]);
      feedback.find.mockResolvedValue([
        { runId: 'a', rating: 4 },
        { runId: 'a', rating: 5 },
        { runId: 'a', rating: null },
      ]);
      comments.find.mockResolvedValue([{ runId: 'a' }, { runId: 'b' }]);
      const page = await service.list(
        { code: 'LAB-001', limit: 2, mine: true },
        { userId: 7 },
        { names: true },
      );
      expect(runs.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { roleplayCode: 'LAB-001', userId: 7 },
          order: { runNumber: 'DESC' },
          take: 3,
        }),
      );
      expect(page.nextBefore).toBe(13);
      expect(page.runs.map((r) => r.ref)).toEqual([
        'LAB-001-R14',
        'LAB-001-R13',
      ]);
      expect(page.runs[0]).toMatchObject({
        feedbackCount: 3,
        averageRating: 4.5,
        commentCount: 1,
        playedBy: { id: 7, name: 'Asha' },
        hasLog: false,
      });
      expect(page.runs[1]).toMatchObject({
        feedbackCount: 0,
        averageRating: null,
        commentCount: 1,
      });
    });

    it.each([
      ['people', { practicePlayer: IsNull() }],
      ['practice', { practicePlayer: Not(IsNull()) }],
      ['all', {}],
      [undefined, {}],
    ] as const)('lists %s runs', async (players, where) => {
      const { service, runs } = build();
      await service.list({ players }, {}, { names: false });
      expect(runs.find.mock.calls[0][0].where).toEqual(where);
    });

    it("names each run's practice player, or null when a person played", async () => {
      const { service, runs } = build();
      runs.find.mockResolvedValue([
        aRun({ id: 'a', runNumber: 14, practicePlayer: 'fixer' }),
        aRun({ id: 'b', runNumber: 13, practicePlayer: null }),
      ]);
      const page = await service.list({}, {}, { names: false });
      expect(page.runs.map((r) => r.practicePlayer)).toEqual(['fixer', null]);
      expect(runs.find.mock.calls[0][0].select).toContain('practicePlayer');
    });

    it('leaves out names for the MCP', async () => {
      const { service, runs, users } = build();
      runs.find.mockResolvedValue([aRun()]);
      const page = await service.list({}, {}, { names: false });
      expect(page.runs[0].playedBy).toBeNull();
      expect(page.nextBefore).toBeNull();
      expect(users.find).not.toHaveBeenCalled();
    });
  });

  describe('detail', () => {
    it('returns the log, every piece of feedback (oldest first) and every comment', async () => {
      const { service, runs, feedback, comments } = build();
      runs.findOneBy.mockResolvedValue(
        aRun({
          transcript: [{ seq: 1 }],
          logReceivedAt: new Date(),
          signals: { v: 1, turns: { player: 4, character: 4, interrupted: 0 } },
        }),
      );
      feedback.find.mockResolvedValue([
        {
          id: 'f1',
          runId: RUN_ID,
          userId: 7,
          rating: 3,
          whatWorked: 'a',
          whatToChange: 'b',
          createdAt: new Date(),
        },
      ]);
      comments.find.mockResolvedValue([
        {
          id: 'c1',
          runId: RUN_ID,
          userId: 7,
          startSeq: 1,
          startOffset: 0,
          endSeq: 1,
          endOffset: 2,
          quote: 'Hi',
          speaker: 'player',
          body: 'Warm open',
          createdAt: new Date(),
        },
      ]);
      const run = await service.detail(RUN_ID, { names: false });
      expect(runs.findOneBy).toHaveBeenCalledWith({ id: RUN_ID });
      expect(feedback.find).toHaveBeenCalledWith({
        where: { runId: RUN_ID },
        order: { createdAt: 'ASC' },
      });
      expect(comments.find).toHaveBeenCalledWith({
        where: { runId: RUN_ID },
        order: { startSeq: 'ASC', startOffset: 'ASC', createdAt: 'ASC' },
      });
      expect(run).toMatchObject({
        ref: 'LAB-001-R12',
        hasLog: true,
        transcript: [{ seq: 1 }],
        activity: [],
        signals: { v: 1, turns: { player: 4, character: 4, interrupted: 0 } },
        feedbackCount: 1,
        averageRating: 3,
        commentCount: 1,
        playedBy: null,
      });
      expect(run.feedback[0].by).toBeNull();
      expect(run.comments).toEqual([
        expect.objectContaining({ quote: 'Hi', body: 'Warm open', by: null }),
      ]);
    });

    it('names the practice player of a practice run', async () => {
      const { service, runs } = build();
      runs.findOneBy.mockResolvedValue(aRun({ practicePlayer: 'judge' }));
      await expect(
        service.detail(RUN_ID, { names: false }),
      ).resolves.toMatchObject({ practicePlayer: 'judge' });
    });

    it('is a 404 for nonsense', async () => {
      const { service } = build();
      await expect(
        service.detail('hello', { names: true }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('feedbackFor', () => {
    it("labels each piece with its run's reference and version", async () => {
      const { service, feedback } = build();
      const qb = chainable({
        entities: [
          {
            id: 'f1',
            runId: RUN_ID,
            userId: 7,
            rating: 2,
            whatWorked: '',
            whatToChange: 'Too quick to trust',
            createdAt: new Date(),
          },
        ],
        raw: [
          {
            run_number: 12,
            roleplay_code: 'LAB-001',
            roleplay_version: '0.1.0',
          },
        ],
      });
      feedback.createQueryBuilder.mockReturnValue(qb);
      const items = await service.feedbackFor('LAB-001', {
        version: '0.1.0',
        limit: 999,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('r.roleplayVersion = :version', {
        version: '0.1.0',
      });
      expect(qb.limit).toHaveBeenCalledWith(200);
      expect(items).toEqual([
        expect.objectContaining({
          runRef: 'LAB-001-R12',
          roleplayVersion: '0.1.0',
          whatToChange: 'Too quick to trust',
          by: null,
        }),
      ]);
    });

    it('marks feedback on a practice run with its player, and only that', async () => {
      const { service, feedback } = build();
      const note = (id: string) => ({
        id,
        runId: RUN_ID,
        userId: 7,
        rating: 3,
        whatWorked: '',
        whatToChange: '',
        createdAt: new Date(),
      });
      const qb = chainable({
        entities: [note('f1'), note('f2')],
        raw: [
          {
            run_number: 14,
            roleplay_code: 'LAB-001',
            roleplay_version: '0.1.0',
            practice_player: 'fixer',
          },
          {
            run_number: 12,
            roleplay_code: 'LAB-001',
            roleplay_version: '0.1.0',
            practice_player: null,
          },
        ],
      });
      feedback.createQueryBuilder.mockReturnValue(qb);
      const items = await service.feedbackFor('LAB-001', {});
      expect(qb.addSelect).toHaveBeenCalledWith(
        'r.practicePlayer',
        'practice_player',
      );
      expect(items[0].practicePlayer).toBe('fixer');
      expect(items[1]).not.toHaveProperty('practicePlayer');
    });

    it('reads across every roleplay when no code is given', async () => {
      const { service, feedback } = build();
      const qb = chainable({
        entities: [
          {
            id: 'f2',
            runId: RUN_ID,
            userId: 7,
            rating: 4,
            whatWorked: 'Felt real',
            whatToChange: '',
            createdAt: new Date(),
          },
        ],
        raw: [
          {
            run_number: 40,
            roleplay_code: 'LAB-002',
            roleplay_version: '0.1.0',
          },
        ],
      });
      feedback.createQueryBuilder.mockReturnValue(qb);
      const items = await service.feedbackFor(undefined, {});
      expect(qb.where).not.toHaveBeenCalled();
      expect(items[0].runRef).toBe('LAB-002-R40');
    });
  });

  describe('commentsFor', () => {
    it("labels each comment with its run's reference and version", async () => {
      const { service, comments } = build();
      const qb = chainable({
        entities: [
          {
            id: 'c1',
            runId: RUN_ID,
            userId: 7,
            startSeq: 2,
            startOffset: 0,
            endSeq: 2,
            endOffset: 5,
            quote: 'I gue',
            speaker: 'character',
            body: 'Hesitation works',
            createdAt: new Date(),
          },
        ],
        raw: [
          {
            run_number: 12,
            roleplay_code: 'LAB-001',
            roleplay_version: '0.1.0',
          },
        ],
      });
      comments.createQueryBuilder.mockReturnValue(qb);
      const items = await service.commentsFor('LAB-001', {});
      expect(qb.where).toHaveBeenCalledWith('r.roleplayCode = :code', {
        code: 'LAB-001',
      });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(items).toEqual([
        expect.objectContaining({
          runRef: 'LAB-001-R12',
          roleplayVersion: '0.1.0',
          body: 'Hesitation works',
          by: null,
        }),
      ]);
    });
  });
});

describe('selectionIn', () => {
  it('takes the words between the offsets, joining lines with a newline', () => {
    expect(
      selectionIn(CONVERSATION, {
        startSeq: 1,
        startOffset: 10,
        endSeq: 2,
        endOffset: 5,
      }),
    ).toEqual({
      quote: 'what brings you in?\nI gue',
      speaker: 'both',
    });
  });

  it('names the one speaker when only their words have text', () => {
    expect(
      selectionIn(CONVERSATION, {
        startSeq: 1,
        startOffset: 29,
        endSeq: 2,
        endOffset: 10,
      }),
    ).toEqual({ quote: 'I guess...', speaker: 'character' });
  });

  it('refuses a selection that is backwards, past a line or blank', () => {
    const at = (
      startSeq: number,
      startOffset: number,
      endSeq: number,
      endOffset: number,
    ) =>
      selectionIn(CONVERSATION, { startSeq, startOffset, endSeq, endOffset });
    expect(at(2, 0, 1, 3)).toBeNull();
    expect(at(1, 5, 1, 5)).toBeNull();
    expect(at(1, 0, 1, 500)).toBeNull();
    expect(at(3, 4, 3, 5)).toBeNull();
    expect(at(4, 0, 4, 1)).toBeNull();
  });

  it('caps a very long quote', () => {
    const long = [line(1, 'player', 'x'.repeat(3000))];
    const picked = selectionIn(long, {
      startSeq: 1,
      startOffset: 0,
      endSeq: 1,
      endOffset: 3000,
    });
    expect(picked?.quote).toHaveLength(2000);
    expect(picked?.quote.endsWith('…')).toBe(true);
  });
});

describe('cleaning a run log', () => {
  it('keeps only well-formed transcript lines', () => {
    expect(
      cleanTranscript([
        { seq: 1, t: 2, speaker: 'character', text: ' Hello ' },
        { seq: 2, t: 3, speaker: 'player', text: '   ' },
        'nonsense',
        { text: 'no numbers', speaker: 'system' },
      ]),
    ).toEqual([
      { seq: 1, t: 2, speaker: 'character', text: 'Hello', interrupted: false },
      {
        seq: 2,
        t: 0,
        speaker: 'player',
        text: 'no numbers',
        interrupted: false,
      },
    ]);
    expect(cleanTranscript('nope')).toEqual([]);
  });

  it('caps long text and gives activity an agent', () => {
    const [entry] = cleanActivity([
      { seq: 1, t: 0, kind: 'beat', text: 'x'.repeat(5000), data: [1] },
    ]);
    expect(entry.agent).toBe('Roleplay');
    expect(entry.text).toHaveLength(4000);
    expect(entry.data).toEqual({});
    expect(entry).not.toHaveProperty('ingredient');
  });

  it('keeps the ingredient that made an entry, when it is one', () => {
    const [made, odd] = cleanActivity([
      { seq: 1, agent: 'mind', kind: 'unlock', ingredient: 'ING-005' },
      { seq: 2, agent: 'mind', kind: 'unlock', ingredient: 'memory' },
    ]);
    expect(made.ingredient).toBe('ING-005');
    expect(odd).not.toHaveProperty('ingredient');
  });
});

describe('RoleplayLabRunService.statsByCode', () => {
  it('counts practice runs beside all runs, per code', async () => {
    const { service, runs } = build();
    const qb: Record<string, jest.Mock> = {};
    for (const m of ['select', 'addSelect', 'leftJoin', 'where', 'groupBy'])
      qb[m] = jest.fn(() => qb);
    qb.getRawMany = jest.fn().mockResolvedValue([
      {
        code: 'LAB-001',
        runs: '7',
        practice_runs: '4',
        feedback: '2',
        comments: '1',
        last_played_at: '2026-12-14T10:00:00Z',
        latest_version: '0.2.0',
        roleplay_id: 'priya-exam-anxiety',
        title: 'Priya',
      },
    ]);
    runs.createQueryBuilder.mockReturnValue(qb);
    const stats = await service.statsByCode();
    expect(stats.get('LAB-001')).toMatchObject({ runs: 7, practiceRuns: 4 });
    expect(qb.addSelect).toHaveBeenCalledWith(
      'COUNT(DISTINCT r.id) FILTER (WHERE r.practice_player IS NOT NULL)',
      'practice_runs',
    );
  });
});

describe('playedBy', () => {
  it("reads people's runs, practice runs, or both", () => {
    expect(playedBy('people')).toEqual(IsNull());
    expect(playedBy('practice')).toEqual(Not(IsNull()));
    expect(playedBy('practice')).toBeInstanceOf(FindOperator);
    expect(playedBy('all')).toBeUndefined();
    expect(playedBy(undefined)).toBeUndefined();
  });
});

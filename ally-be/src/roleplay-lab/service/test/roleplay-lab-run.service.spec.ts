import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  RoleplayLabRunService,
  cleanActivity,
  cleanTranscript,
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
  const users = {
    find: jest.fn().mockResolvedValue([{ id: 7, name: 'Asha' }]),
  };
  const service = new RoleplayLabRunService(
    runs as never,
    feedback as never,
    users as never,
  );
  return { service, runs, feedback, users };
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

  describe('list', () => {
    it('pages newest first and averages ratings', async () => {
      const { service, runs, feedback } = build();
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
        playedBy: { id: 7, name: 'Asha' },
        hasLog: false,
      });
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
    it('returns the log and every piece of feedback, oldest first', async () => {
      const { service, runs, feedback } = build();
      runs.findOneBy.mockResolvedValue(
        aRun({ transcript: [{ seq: 1 }], logReceivedAt: new Date() }),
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
      const run = await service.detail(RUN_ID, { names: false });
      expect(runs.findOneBy).toHaveBeenCalledWith({ id: RUN_ID });
      expect(feedback.find).toHaveBeenCalledWith({
        where: { runId: RUN_ID },
        order: { createdAt: 'ASC' },
      });
      expect(run).toMatchObject({
        ref: 'LAB-001-R12',
        hasLog: true,
        transcript: [{ seq: 1 }],
        activity: [],
        feedbackCount: 1,
        averageRating: 3,
        playedBy: null,
      });
      expect(run.feedback[0].by).toBeNull();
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
      qb.getRawAndEntities = jest.fn().mockResolvedValue({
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
  });
});

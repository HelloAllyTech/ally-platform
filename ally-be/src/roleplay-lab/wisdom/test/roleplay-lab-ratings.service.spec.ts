import { BadRequestException } from '@nestjs/common';
import { RoleplayLabRatingsService } from '../service/roleplay-lab-ratings.service';

const run = {
  id: '00000000-0000-4000-8000-000000000001',
  runNumber: 12,
  roleplayCode: 'LAB-002',
  roleplayVersion: '0.2.0',
  roleplayTitle: 'Arjun',
  signals: {
    pins: ['ING-005@1.0.0', 'ING-026@1.0.0'],
    progress: { gateFeeling: 'trust' },
  },
  transcript: [
    { seq: 1, t: 0, speaker: 'character', text: 'Hello?', interrupted: false },
    {
      seq: 2,
      t: 4,
      speaker: 'player',
      text: 'What brings you here?',
      interrupted: false,
    },
    {
      seq: 3,
      t: 7,
      speaker: 'character',
      text: 'My manager called me in.',
      interrupted: false,
    },
  ],
  activity: [
    {
      seq: 1,
      t: 5,
      agent: 'mind',
      kind: 'appraisal',
      text: '',
      data: { landed: 'curious_open', trust: 0.4, stage: 'guarded' },
    },
    {
      seq: 2,
      t: 5.5,
      agent: 'observer',
      kind: 'skill',
      text: '',
      data: { behaviour: 'MS-02.B1' },
    },
  ],
};

const build = () => {
  const runs = {
    findOneBy: jest.fn(async (where: Record<string, unknown>) =>
      where.runNumber === 12 || where.id === run.id ? run : null,
    ),
    find: jest.fn().mockResolvedValue([run]),
  };
  const ratings = {
    upsert: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
  };
  const labels = {
    upsert: jest.fn().mockResolvedValue(undefined),
    find: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
  };
  const verdicts = { find: jest.fn().mockResolvedValue([]), upsert: jest.fn() };
  const failures = {
    record: jest.fn().mockResolvedValue({}),
    forget: jest.fn().mockResolvedValue(undefined),
  };
  const service = new RoleplayLabRatingsService(
    runs as never,
    ratings as never,
    labels as never,
    verdicts as never,
    failures as never,
  );
  return { service, runs, ratings, labels, verdicts, failures };
};

describe('RoleplayLabRatingsService', () => {
  it('rates a character line real, with its situation, and drops any failure it made before', async () => {
    const { service, ratings, failures } = build();
    await service.rateLine('LAB-002-R12', 3, 7, { verdict: 'real' });
    expect(ratings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: run.id,
        seq: 3,
        userId: 7,
        verdict: 'real',
        reason: null,
        situation: expect.objectContaining({
          before: 'What brings you here?',
          landed: 'curious_open',
          behaviours: ['MS-02.B1'],
          gateFeeling: 'trust',
        }),
      }),
      { conflictPaths: ['runId', 'seq', 'userId'] },
    );
    expect(failures.forget).toHaveBeenCalledWith('rating', `${run.id}:3:7`);
    expect(failures.record).not.toHaveBeenCalled();
  });

  it('turns a not-real rating into a failure of its reason, with the pins', async () => {
    const { service, failures } = build();
    await service.rateLine('R12', 3, 7, {
      verdict: 'not_real',
      reason: 'too_polished',
      note: 'nobody says that',
    });
    expect(failures.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'too_polished',
        source: 'rating',
        sourceRef: `${run.id}:3:7`,
        roleplayCode: 'LAB-002',
        runRef: 'LAB-002-R12',
        ingredients: ['ING-005', 'ING-026'],
        quote: 'My manager called me in.',
        detail: 'nobody says that',
      }),
      { userId: 7, keyId: null },
      { replace: true },
    );
  });

  it('needs a reason for not real, and a note for "other"', async () => {
    const { service } = build();
    await expect(
      service.rateLine('R12', 3, 7, { verdict: 'not_real' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.rateLine('R12', 3, 7, { verdict: 'not_real', reason: 'other' }),
    ).rejects.toThrow(/note/);
    await expect(
      service.rateLine('R12', 3, 7, { verdict: 'maybe' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rates only the character's lines and labels only the counselor's", async () => {
    const { service } = build();
    await expect(
      service.rateLine('R12', 2, 7, { verdict: 'real' }),
    ).rejects.toThrow(/character/);
    await expect(
      service.labelTurn('R12', 3, 7, { behaviours: [] }),
    ).rejects.toThrow(/counselor/);
    await expect(
      service.rateLine('R12', 99, 7, { verdict: 'real' }),
    ).rejects.toThrow(/no line 99/);
  });

  it('labels a turn with known behaviour ids only', async () => {
    const { service, labels } = build();
    await service.labelTurn('R12', 2, 7, {
      behaviours: ['ms-02.b1', 'MS-02.B1'],
    });
    expect(labels.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ seq: 2, userId: 7, behaviours: ['MS-02.B1'] }),
      { conflictPaths: ['runId', 'seq', 'userId'] },
    );
    await expect(
      service.labelTurn('R12', 2, 7, { behaviours: ['be nice'] }),
    ).rejects.toThrow(/Not a behaviour id/);
  });

  it("counts everyone's ratings equally and shows the viewer their own", async () => {
    const { service, ratings, labels } = build();
    ratings.find.mockResolvedValue([
      {
        runId: run.id,
        seq: 3,
        userId: 7,
        verdict: 'real',
        reason: null,
        note: '',
      },
      {
        runId: run.id,
        seq: 3,
        userId: 8,
        verdict: 'not_real',
        reason: 'too_polished',
        note: '',
      },
    ]);
    labels.find.mockResolvedValue([
      { runId: run.id, seq: 2, userId: 8, behaviours: ['MS-02.B1'], note: '' },
    ]);
    const view = await service.forRun('R12', 7);
    expect(view.lines).toEqual([
      {
        seq: 3,
        real: 1,
        notReal: 1,
        reasons: { too_polished: 1 },
        golden: false,
        mine: { verdict: 'real', reason: null, note: '' },
      },
    ]);
    expect(view.turns[0]).toMatchObject({
      seq: 2,
      labelled: 1,
      staff: { 'MS-02.B1': 1 },
      observer: ['MS-02.B1'],
      mine: null,
    });
  });

  it('finds golden lines by situation and leaves out disputed ones', async () => {
    const { service, ratings } = build();
    const situation = {
      before: 'What brings you here?',
      landed: 'curious_open',
      stage: 'guarded',
      feelings: { trust: 0.4 },
      gateFeeling: 'trust',
      behaviours: ['MS-02.B1'],
      turn: 1,
    };
    ratings.find.mockResolvedValue([
      { runId: run.id, seq: 3, userId: 7, verdict: 'real', situation },
      { runId: run.id, seq: 1, userId: 7, verdict: 'real', situation: null },
      {
        runId: run.id,
        seq: 1,
        userId: 8,
        verdict: 'not_real',
        situation: null,
      },
    ]);
    const found = await service.goldenLines({ feeling: 'trust:mid' });
    expect(found.lines.map((l) => [l.run, l.seq, l.text])).toEqual([
      ['LAB-002-R12', 3, 'My manager called me in.'],
    ]);
    expect(
      (await service.goldenLines({ feeling: 'trust:high' })).lines,
    ).toEqual([]);
    expect(
      (await service.goldenLines({ ingredient: 'ING-099' })).lines,
    ).toEqual([]);
  });

  it('reports the gold set: staff labels against the observer', async () => {
    const { service, labels } = build();
    labels.find.mockResolvedValue([
      {
        runId: run.id,
        seq: 2,
        userId: 8,
        behaviours: ['MS-02.B1', 'MS-02.A1'],
      },
    ]);
    const gold = await service.goldSet({ withTurns: true });
    expect(gold.turns).toBe(1);
    expect(gold.behaviours['MS-02.B1']).toMatchObject({ both: 1 });
    expect(gold.behaviours['MS-02.A1']).toMatchObject({
      staffOnly: 1,
      tooFew: true,
    });
    expect(gold.items?.[0]).toMatchObject({
      run: 'LAB-002-R12',
      counselor: 'What brings you here?',
      characterBefore: 'Hello?',
    });
  });

  it('calibrates a judge on the lines staff agree about', async () => {
    const { service, ratings, verdicts } = build();
    ratings.find.mockResolvedValue([
      { runId: run.id, seq: 3, userId: 7, verdict: 'not_real' },
    ]);
    verdicts.find.mockResolvedValue([
      {
        runId: run.id,
        seq: 3,
        judge: 'realism',
        judgeVersion: 'v1',
        verdict: 'not_real',
      },
    ]);
    const result = await service.calibration();
    expect(result.judges.realism).toMatchObject({
      version: 'v1',
      status: 'uncalibrated',
      lines: 1,
      agreement: 1,
    });
  });
});

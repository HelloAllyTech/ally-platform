import { BadRequestException } from '@nestjs/common';
import { FindOperator } from 'typeorm';
import { STATS_LIMITS } from '../roleplay-lab-stats';
import {
  RoleplayLabStatsService,
  parseSince,
} from '../roleplay-lab-stats.service';

const aRow = (n: number, over: Record<string, unknown> = {}) => ({
  id: `run-${n}`,
  runNumber: n,
  roleplayCode: 'LAB-001',
  roleplayVersion: '0.2.1',
  roleplayTitle: 'Priya',
  startedAt: new Date('2026-12-10T10:00:00Z'),
  endReason: 'roleplay_lab_closed_user_initiated',
  durationS: 200,
  logReceivedAt: new Date('2026-12-10T10:04:00Z'),
  signals: {
    v: 1,
    progress: {
      gateFeeling: 'trust',
      level: 0.2,
      stage: 'guarded',
      stageIndex: 0,
      stagesTotal: 3,
      secretsUnlocked: 0,
      secretsTotal: 2,
      landed: {},
    },
    pins: ['ING-005@1.1.0'],
  },
  ...over,
});

const build = (rows: unknown[] = [aRow(2), aRow(1)]) => {
  const runs = { find: jest.fn().mockResolvedValue(rows) };
  const feedback = {
    find: jest.fn().mockResolvedValue([
      { runId: 'run-2', rating: 2 },
      { runId: 'run-2', rating: null },
    ]),
  };
  const comments = {
    find: jest.fn().mockResolvedValue([{ runId: 'run-1' }]),
  };
  const service = new RoleplayLabStatsService(
    runs as never,
    feedback as never,
    comments as never,
  );
  return { service, runs, feedback, comments };
};

describe('RoleplayLabStatsService', () => {
  it('reads only the small columns of one roleplay, newest first', async () => {
    const { service, runs } = build();
    const result = await service.roleplay('LAB-001');
    const query = runs.find.mock.calls[0][0];
    expect(query.where).toEqual({ roleplayCode: 'LAB-001' });
    expect(query.select).toContain('signals');
    expect(query.select).not.toContain('transcript');
    expect(query.select).not.toContain('activity');
    expect(query.order).toEqual({ runNumber: 'DESC' });
    expect(query.take).toBe(STATS_LIMITS.RUNS_MAX + 1);
    expect(result.window).toEqual({
      runs: 2,
      capped: false,
      max: STATS_LIMITS.RUNS_MAX,
      since: null,
    });
    expect(result.versions[0]).toMatchObject({
      version: '0.2.1',
      runs: 2,
      feedback: { count: 2, ratedRuns: 1, averageRating: 2, comments: 1 },
    });
  });

  it('reads from a date when asked, and refuses one that is not a date', async () => {
    const { service, runs } = build();
    const result = await service.overview({ since: '2026-12-01' });
    const where = runs.find.mock.calls[0][0].where;
    expect(where.roleplayCode).toBeInstanceOf(FindOperator);
    expect(where.startedAt).toBeInstanceOf(FindOperator);
    expect(result.window.since).toBe('2026-12-01');
    await expect(service.overview({ since: 'last week' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('says when it read only the newest runs', async () => {
    const rows = Array.from({ length: STATS_LIMITS.RUNS_MAX + 1 }, (_, i) =>
      aRow(STATS_LIMITS.RUNS_MAX + 1 - i, { signals: null }),
    );
    const { service, feedback } = build(rows);
    const result = await service.ingredient('ING-005');
    expect(result.window).toMatchObject({
      runs: STATS_LIMITS.RUNS_MAX,
      capped: true,
    });
    // Feedback is fetched for the runs read, a thousand ids at a time.
    expect(feedback.find).toHaveBeenCalledTimes(5);
    expect(result.groups).toEqual([]);
  });

  it('finds runs by their signals, with references and a capped count', async () => {
    const { service, runs } = build([
      aRow(3),
      aRow(2),
      aRow(1, { roleplayVersion: '0.2.0' }),
    ]);
    const result = await service.find(
      { code: 'LAB-001', version: '0.2.1', secrets: 'none' },
      500,
    );
    expect(runs.find.mock.calls[0][0].where).toEqual({
      roleplayCode: 'LAB-001',
      roleplayVersion: '0.2.1',
    });
    // The version is checked again on each run, whatever the query returned.
    expect(result.matched).toBe(2);
    expect(result.runs.map((r) => r.ref)).toEqual(['LAB-001-R3', 'LAB-001-R2']);
    const capped = await service.find({}, 1);
    expect(capped.runs).toHaveLength(1);
  });

  it('gives the matching runs themselves, for reading their conversations', async () => {
    const { service } = build([aRow(3), aRow(2, { roleplayVersion: '0.2.0' })]);
    const result = await service.matching({ version: '0.2.1' });
    expect(result.runs.map((r) => r.runNumber)).toEqual([3]);
    expect(result.window).toMatchObject({ runs: 2, capped: false });
  });

  it("compares two of a roleplay's versions from its own runs", async () => {
    const { service, runs } = build([
      aRow(3),
      aRow(2, { roleplayVersion: '0.2.0' }),
    ]);
    const result = await service.compareVersions('LAB-001', '0.2.0', '0.2.1');
    expect(runs.find.mock.calls[0][0].where).toEqual({
      roleplayCode: 'LAB-001',
    });
    expect(result).toMatchObject({
      code: 'LAB-001',
      before: { version: '0.2.0', runs: 1 },
      after: { version: '0.2.1', runs: 1 },
      enough: false,
    });
  });

  it("compares an ingredient's pins across every roleplay's runs", async () => {
    const { service, runs } = build([
      aRow(3),
      aRow(2, {
        roleplayVersion: '0.2.0',
        signals: { v: 1, pins: ['ING-005@1.0.0'] },
      }),
    ]);
    const result = await service.compareIngredient('ING-005', '1.0.0', '1.1.0');
    expect(runs.find.mock.calls[0][0].where).toEqual({
      roleplayCode: expect.any(FindOperator),
    });
    expect(result.roleplays).toHaveLength(1);
    expect(result.roleplays[0].roleplayVersions).toEqual({
      before: ['0.2.0'],
      after: ['0.2.1'],
    });
  });
});

describe('parseSince', () => {
  it('takes a date, nothing, or refuses', () => {
    expect(parseSince(undefined)).toBeNull();
    expect(parseSince('')).toBeNull();
    expect(parseSince('2026-12-01')?.toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    );
    expect(() => parseSince('2026-13-45')).toThrow(BadRequestException);
    expect(() => parseSince('yesterday')).toThrow(BadRequestException);
  });
});

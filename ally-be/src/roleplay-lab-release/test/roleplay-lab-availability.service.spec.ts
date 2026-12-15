import { ScenarioEngine } from 'src/learn/enum/scenario-engine.enum';
import {
  LAB_CATALOG_CACHE_KEY,
  RoleplayLabAvailabilityService,
  digestOf,
} from '../service/roleplay-lab-availability.service';

const passing = {
  cases: 1,
  passed: 1,
  runsPerCase: 3,
  ranAt: '2026-12-01T00:00:00Z',
  version: '1.0.0',
  current: true,
  items: [{ id: 'T01', safety: true, result: { passed: true } }],
};

const roleplay = (current = true) => ({
  id: 'exam_stress',
  code: 'LAB-001',
  version: '1.0.0',
  title: 'Exam stress',
  summary: 'Summary',
  setting: 'phone',
  cast: [{ name: 'mind', role: 'secret persona', lane: 'hot' }],
  focusSkills: [
    {
      code: 'MS-02',
      name: 'Reflecting',
      definition: 'd',
      behaviours: [{ id: 'x' }],
    },
  ],
  tests: { ...passing, current },
  budgets: {
    first_audio_p95_s: 2.5,
    model_calls_per_learner_turn: 4,
    cost_per_minute_usd: 0.05,
  },
  scorecard: {
    ranAt: '2026-12-01T00:00:00Z',
    version: '1.0.0',
    current: true,
    gap: 40,
    gapNeeded: 25,
    closest: 'fixer',
    passed: true,
    callsPerPlayer: 3,
    turns: 12,
    players: [],
    costUsd: 0.3,
  },
  story: { version: '1.0', fingerprint: 'sha256:story', stamped: true },
});

/** A staff sign-off that holds for the roleplay above. */
const signoff = {
  id: 's1',
  roleplayId: 'exam_stress',
  roleplayCode: 'LAB-001',
  version: '1.0.0',
  storyVersion: '1.0',
  storyFingerprint: 'sha256:story',
  note: null,
  signedBy: 7,
  createdAt: new Date('2026-12-02T00:00:00Z'),
};

const build = () => {
  const ai = {
    listRoleplayLabRoleplays: jest
      .fn()
      .mockResolvedValue({ roleplays: [roleplay()] }),
  };
  const redis = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  };
  const releases = {
    find: jest.fn().mockResolvedValue([
      {
        scenarioId: 42,
        roleplayId: 'exam_stress',
        roleplayCode: 'LAB-001',
        status: 'released',
      },
    ]),
  };
  const signoffs = { find: jest.fn().mockResolvedValue([signoff]) };
  const runs = { find: jest.fn().mockResolvedValue([]) };
  const users = {
    find: jest.fn().mockResolvedValue([{ id: 7, name: 'Asha Staff' }]),
  };
  const dataSource = { query: jest.fn().mockResolvedValue([]) };
  const service = new RoleplayLabAvailabilityService(
    ai as never,
    redis as never,
    releases as never,
    signoffs as never,
    runs as never,
    users as never,
    dataSource as never,
  );
  return { service, ai, redis, releases, signoffs, runs, dataSource };
};

describe('RoleplayLabAvailabilityService', () => {
  it('caches digests without persona, cast or case samples', async () => {
    const { service, redis } = build();
    await service.digests();
    const [key, value] = redis.set.mock.calls[0];
    expect(key).toBe(LAB_CATALOG_CACHE_KEY);
    expect(value).not.toContain('secret persona');
    expect(value).not.toContain('behaviours');
    expect(JSON.parse(value)[0].gate.ok).toBe(true);
  });

  it('reads fresh past the cache when asked', async () => {
    const { service, redis, ai } = build();
    redis.get.mockResolvedValue(
      JSON.stringify([digestOf(roleplay() as never)]),
    );
    await service.digests();
    expect(ai.listRoleplayLabRoleplays).not.toHaveBeenCalled();
    await service.digests({ fresh: true });
    expect(ai.listRoleplayLabRoleplays).toHaveBeenCalled();
  });

  it('decorates only Lab entries, marking a stale one as being updated', async () => {
    const { service, ai } = build();
    ai.listRoleplayLabRoleplays.mockResolvedValue({
      roleplays: [roleplay(false)],
    });
    const items = await service.decorate([
      { id: 1, engine: ScenarioEngine.SIMULATION },
      { id: 42, engine: ScenarioEngine.ROLEPLAY_LAB },
    ]);
    expect(items[0]).toEqual({ id: 1, engine: ScenarioEngine.SIMULATION });
    expect(items[1]).toMatchObject({
      labRoleplay: { code: 'LAB-001', playState: 'updating' },
    });
  });

  it('marks it available when every case passes', async () => {
    const { service } = build();
    const [item] = await service.decorate([
      { id: 42, engine: ScenarioEngine.ROLEPLAY_LAB },
    ]);
    expect(item.labRoleplay).toEqual({
      code: 'LAB-001',
      playState: 'available',
      focusSkills: [{ code: 'MS-02', name: 'Reflecting', definition: 'd' }],
    });
  });

  it('keeps the list when the worker is down', async () => {
    const { service, ai } = build();
    ai.listRoleplayLabRoleplays.mockRejectedValue(new Error('down'));
    const [item] = await service.decorate([
      { id: 42, engine: ScenarioEngine.ROLEPLAY_LAB },
    ]);
    expect(item.labRoleplay?.playState).toBe('unavailable');
  });

  it('keeps a roleplay with no staff sign-off from counselors', async () => {
    const { service, signoffs } = build();
    signoffs.find.mockResolvedValue([]);
    const [item] = await service.decorate([
      { id: 42, engine: ScenarioEngine.ROLEPLAY_LAB },
    ]);
    expect(item.labRoleplay?.playState).toBe('updating');
  });

  it('honours a sign-off only for its story version and fingerprint', async () => {
    const { service, signoffs } = build();
    signoffs.find.mockResolvedValue([
      { ...signoff, storyFingerprint: 'sha256:a-patch-that-changed-the-story' },
    ]);
    const digests = await service.digests({ fresh: true });
    const digest = digests!.get('exam_stress')!;
    expect(digest.gate.state).toBe('unsigned');
    expect(digest.scorecard?.signoff.canSign).toBe(true);
  });

  it('shows the signer and warns while budgets have too few calls', async () => {
    const { service } = build();
    const digest = (await service.digests({ fresh: true }))!.get(
      'exam_stress',
    )!;
    expect(digest.gate.ok).toBe(true);
    expect(digest.scorecard?.signoff.current?.by?.name).toBe('Asha Staff');
    expect(digest.gate.warnings[0]).toContain('it has 0 so far');
  });

  it('blocks over budget across the last 10 calls', async () => {
    const { service, runs, dataSource } = build();
    runs.find.mockResolvedValue(
      Array.from({ length: 10 }, (_, i) => ({
        roomName: `lab-${i}`,
        durationS: 120,
        activity: [],
        signals: {
          turns: { player: 8 },
          replies: { count: 8, overBudget: 0 },
        },
      })),
    );
    // $0.50 of model usage per 2-minute call: $0.25 a minute, budget $0.05.
    dataSource.query.mockResolvedValue(
      Array.from({ length: 10 }, (_, i) => ({
        roomId: `lab-${i}`,
        service: 'tts',
        provider: 'google',
        model: 'chirp',
        task: 'roleplay_lab_tts',
        calls: 8,
        characters: 31_250,
      })),
    );
    const digest = (await service.digests({ fresh: true }))!.get(
      'exam_stress',
    )!;
    expect(digest.gate.state).toBe('over_budget');
    expect(digest.gate.message).toContain('per minute');
    const [sql, params] = dataSource.query.mock.calls[0];
    expect(sql).toContain('"roomId" = ANY');
    expect(params[0]).toHaveLength(10);
  });

  it('does no work for a list without Lab entries', async () => {
    const { service, releases, ai } = build();
    await service.decorate([{ id: 1, engine: ScenarioEngine.SIMULATION }]);
    expect(releases.find).not.toHaveBeenCalled();
    expect(ai.listRoleplayLabRoleplays).not.toHaveBeenCalled();
  });
});

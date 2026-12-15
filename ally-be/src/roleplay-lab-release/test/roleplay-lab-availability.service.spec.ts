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
});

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
  const service = new RoleplayLabAvailabilityService(
    ai as never,
    redis as never,
    releases as never,
  );
  return { service, ai, redis, releases };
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

  it('does no work for a list without Lab entries', async () => {
    const { service, releases, ai } = build();
    await service.decorate([{ id: 1, engine: ScenarioEngine.SIMULATION }]);
    expect(releases.find).not.toHaveBeenCalled();
    expect(ai.listRoleplayLabRoleplays).not.toHaveBeenCalled();
  });
});

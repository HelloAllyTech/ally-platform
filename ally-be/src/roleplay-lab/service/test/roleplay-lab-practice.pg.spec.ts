import { randomUUID } from 'crypto';
import { DataSource, Repository } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { RoleplayLabComment } from '../../entity/roleplay-lab-comment.entity';
import { RoleplayLabFeedback } from '../../entity/roleplay-lab-feedback.entity';
import { RoleplayLabRun } from '../../entity/roleplay-lab-run.entity';
import { RoleplayLabRunService } from '../roleplay-lab-run.service';
import { RoleplayLabStatsService } from '../roleplay-lab-stats.service';

/**
 * The practice-player queries against the migrated schema: `statsByCode`'s raw
 * `FILTER (WHERE r.practice_player …)` and the `practice_player` conditions the
 * lists, the daily limit and the stats put on `roleplay_lab_runs`. A mocked
 * repository cannot tell a wrong column name from a right one.
 */
describePg('Roleplay Lab practice runs (Postgres)', () => {
  let ds: DataSource;
  let repo: Repository<RoleplayLabRun>;
  let runs: RoleplayLabRunService;
  let stats: RoleplayLabStatsService;

  beforeAll(async () => {
    ds = await openTestDataSource([
      RoleplayLabRun,
      RoleplayLabFeedback,
      RoleplayLabComment,
    ]);
    repo = ds.getRepository(RoleplayLabRun);
    // Names are never read here: the users repository is a stand-in.
    runs = new RoleplayLabRunService(
      repo,
      ds.getRepository(RoleplayLabFeedback),
      ds.getRepository(RoleplayLabComment),
      { find: async () => [] } as never,
    );
    stats = new RoleplayLabStatsService(
      repo,
      ds.getRepository(RoleplayLabFeedback),
      ds.getRepository(RoleplayLabComment),
    );
  });

  afterAll(async () => {
    await closeTestDataSource(ds);
  });

  beforeEach(async () => {
    await ds.query(
      `TRUNCATE roleplay_lab_comments, roleplay_lab_feedback, roleplay_lab_runs CASCADE`,
    );
  });

  const add = async (
    over: Partial<
      Pick<
        RoleplayLabRun,
        'roleplayId' | 'roleplayCode' | 'practicePlayer' | 'startedAt'
      >
    > = {},
  ) => {
    const result = await repo.insert({
      roleplayId: 'priya-exam-anxiety',
      roleplayCode: 'LAB-001',
      roleplayVersion: '0.1.0',
      roleplayTitle: 'Priya',
      userId: null,
      language: 'en',
      roomName: `${over.practicePlayer ? 'practice' : 'lab'}-${randomUUID()}`,
      ...over,
    });
    return String(result.identifiers[0].id);
  };

  it('counts practice runs apart in statsByCode, with feedback joined', async () => {
    const person = await add();
    const practice = await add({ practicePlayer: 'listener' });
    await add({ practicePlayer: 'fixer' });
    await add({ roleplayCode: 'LAB-002', roleplayId: 'arjun-laid-off' });
    await ds.getRepository(RoleplayLabFeedback).insert([
      { runId: person, rating: 4, whatWorked: '', whatToChange: '' },
      { runId: practice, rating: 2, whatWorked: '', whatToChange: '' },
      { runId: practice, rating: 3, whatWorked: '', whatToChange: '' },
    ]);
    const byCode = await runs.statsByCode();
    expect(byCode.get('LAB-001')).toMatchObject({
      runs: 3,
      practiceRuns: 2,
      feedback: 3,
    });
    expect(byCode.get('LAB-002')).toMatchObject({ runs: 1, practiceRuns: 0 });
  });

  it('counts only the practice runs started since a time for the daily limit', async () => {
    const today = new Date('2026-12-14T00:00:00Z');
    await add({
      practicePlayer: 'listener',
      startedAt: new Date('2026-12-14T08:00:00Z'),
    });
    await add({
      practicePlayer: 'judge',
      startedAt: new Date('2026-12-13T23:59:00Z'),
    });
    await add({ startedAt: new Date('2026-12-14T09:00:00Z') });
    await expect(runs.practiceRunsStartedSince(today)).resolves.toBe(1);
  });

  it("lists people's runs, practice runs or both, each with its practice player", async () => {
    await add();
    await add({ practicePlayer: 'rusher' });
    const people = await runs.list({ players: 'people' }, {}, { names: false });
    const practice = await runs.list(
      { players: 'practice' },
      {},
      { names: false },
    );
    const all = await runs.list({}, {}, { names: false });
    expect(people.runs.map((r) => r.practicePlayer)).toEqual([null]);
    expect(practice.runs.map((r) => r.practicePlayer)).toEqual(['rusher']);
    expect(all.runs).toHaveLength(2);
  });

  it('marks feedback on a practice run with its player', async () => {
    const practice = await add({ practicePlayer: 'warms-up' });
    await ds.getRepository(RoleplayLabFeedback).insert({
      runId: practice,
      rating: 3,
      whatWorked: '',
      whatToChange: 'Too even',
    });
    const [item] = await runs.feedbackFor('LAB-001', {});
    expect(item).toMatchObject({
      practicePlayer: 'warms-up',
      whatToChange: 'Too even',
    });
  });

  it("sums people's runs by default, and practice runs when asked", async () => {
    await add();
    await add({ practicePlayer: 'listener' });
    await add({ practicePlayer: 'listener' });
    const people = await stats.roleplay('LAB-001');
    const practice = await stats.roleplay('LAB-001', { players: 'practice' });
    const all = await stats.roleplay('LAB-001', { players: 'all' });
    expect(people.versions[0].runs).toBe(1);
    expect(practice.versions[0].runs).toBe(2);
    expect(practice.versions[0].byPlayer?.listener.runs).toBe(2);
    expect(all.versions[0].runs).toBe(3);
    const found = await stats.find({ practicePlayer: 'listener' });
    expect(found.matched).toBe(2);
    const overview = await stats.overview();
    expect(overview.roleplays[0].runs).toBe(1);
    expect(overview.practice).toEqual({
      runs: 2,
      byRoleplay: { 'LAB-001': 2 },
    });
  });
});

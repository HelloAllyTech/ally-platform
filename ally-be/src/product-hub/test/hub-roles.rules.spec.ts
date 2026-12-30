import {
  HubJobs,
  jobDefs,
  type JobHolder,
  nextToAsk,
} from '../roles/hub-roles.rules';

const role = (roleId: string): JobHolder => ({ kind: 'role', roleId });
const person = (userId: number): JobHolder => ({ kind: 'person', userId });

describe('Hub roles and jobs (12-25)', () => {
  const jobs = new HubJobs(
    [
      { id: 'po', name: 'Product owner', userIds: [1, 2] },
      { id: 'eng', name: 'Engineering', userIds: [3, 2] },
      { id: 'empty', name: 'Design', userIds: [] },
    ],
    new Map<string, JobHolder[]>([
      ['decide_opportunity', [role('po')]],
      ['reopen_piece', [{ kind: 'auto', auto: 'answerers' }, person(9)]],
      ['answers_engineering_doc', [role('eng'), role('po')]],
      ['answers_design_doc', [role('empty')]],
    ]),
  );

  it('lists who does a job in order, each person once', () => {
    expect(jobs.answerers('engineering_doc')).toEqual([3, 2, 1]);
    expect(jobs.ids('reopen_piece', { pieceKey: 'engineering_doc' })).toEqual([
      3, 2, 1, 9,
    ]);
  });

  it("a piece nobody set up: the idea's owner, then whoever decides opportunities", () => {
    expect(jobs.answerers('prd', { ideaOwnerId: 7 })).toEqual([7, 1, 2]);
  });

  it('a role with nobody in it leaves its job uncovered', () => {
    expect(jobs.covered('answers_design_doc')).toBe(false);
    expect(jobs.covered('answers_engineering_doc')).toBe(true);
  });

  it('has the agreed jobs, with the idea owner and leader fixed on builds', () => {
    const defs = jobDefs(['a', 'b', 'c', 'd', 'e']);
    expect(defs).toHaveLength(12);
    expect(defs.find((d) => d.key === 'told_build')).toMatchObject({
      key: 'told_build',
      locked: ['idea_owner', 'opportunity_leader'],
    });
  });

  it('12-30: the Roadmap is updated as before until Settings names who does', () => {
    const facts = { ideaOwnerId: 7, leaderUserId: 8 };
    const role = { id: 'r', name: 'Builders', userIds: [5, 6] };
    const pick: [string, JobHolder[]] = [
      'pick_leader',
      [{ kind: 'person', userId: 1 }],
    ];
    expect(new HubJobs([role], new Map([pick])).ids('update_roadmap', facts))
      // The leader, the idea's owner, and whoever picks leaders.
      .toEqual([8, 7, 1]);
    const named = new HubJobs(
      [role],
      new Map([
        pick,
        [
          'update_roadmap',
          [
            { kind: 'auto', auto: 'opportunity_leader' },
            { kind: 'role', roleId: 'r' },
          ] as JobHolder[],
        ],
      ]),
    );
    expect(named.ids('update_roadmap', facts)).toEqual([8, 5, 6]);
  });

  it('asks the first who has not been asked and can open the Hub', () => {
    expect(nextToAsk([1, 2, 3], new Set([1]), new Set([1, 3]))).toBe(3);
    expect(nextToAsk([1, 2], new Set([1]), new Set([1]))).toBeNull();
  });
});

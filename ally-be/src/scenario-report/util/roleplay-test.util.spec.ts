import { ScenarioReportStatus } from '../enum/scenario-report.enum';
import {
  roleplayTestHelperPrompts,
  roleplayTestPassScore,
  RoleplayTestRun,
  roleplayTestVerdict,
} from './roleplay-test.util';

const run = (
  score: number | null,
  status: string = ScenarioReportStatus.COMPLETED,
): RoleplayTestRun => ({ reportId: 'r', status, score });

describe('roleplayTestHelperPrompts', () => {
  const rubric = [
    {
      category: 'SHOULD_DO',
      names: ['Reflect feelings', 'Ask open questions'],
    },
    { category: 'SHOULD_NOT_DO', names: ['Give advice too soon'] },
  ];

  it('writes the good helper from should-do and the poor helper from should-not-do', () => {
    const p = roleplayTestHelperPrompts(
      '<p>A caller&nbsp;in distress</p>',
      rubric,
    );
    expect(p.good).toContain('A caller in distress');
    expect(p.good).toContain('- Reflect feelings');
    expect(p.good).toContain(
      'You never do any of these:\n- Give advice too soon',
    );
    expect(p.poor).toContain(
      'You fall into these habits during the conversation:\n- Give advice too soon',
    );
    expect(p.poor).toContain('You do not do these');
    expect(p.poor).toContain('- Ask open questions');
  });

  it('gives the poor helper generic bad habits when there are no should-not-do behaviours', () => {
    const p = roleplayTestHelperPrompts('x', [rubric[0]]);
    expect(p.poor).toContain('You give advice too soon');
    expect(p.good).not.toContain('You never do');
  });
});

describe('roleplayTestPassScore', () => {
  it('is the start of the last state', () => {
    expect(
      roleplayTestPassScore([
        { scoreLower: 0, scoreUpper: 40 },
        { scoreLower: 40, scoreUpper: 100 },
      ]),
    ).toBe(40);
  });
});

describe('roleplayTestVerdict', () => {
  it('is running until both runs finish', () => {
    expect(roleplayTestVerdict(run(80), run(null, 'IN_PROGRESS'), 60)).toBe(
      'running',
    );
  });
  it('is failed when a run did not complete or has no score', () => {
    expect(roleplayTestVerdict(run(80), run(null, 'FAILED'), 60)).toBe(
      'failed',
    );
    expect(roleplayTestVerdict(run(80), run(null), 60)).toBe('failed');
  });
  it('reads the gap first, then the pass mark', () => {
    expect(roleplayTestVerdict(run(50), run(50), 60)).toBe('no_gap');
    expect(roleplayTestVerdict(run(90), run(70), 60)).toBe('poor_passes');
    expect(roleplayTestVerdict(run(55), run(20), 60)).toBe('good_fails');
    expect(roleplayTestVerdict(run(80), run(20), 60)).toBe('works');
  });
  it('reads only the gap without a pass mark', () => {
    expect(roleplayTestVerdict(run(80), run(70), null)).toBe('works');
  });
});

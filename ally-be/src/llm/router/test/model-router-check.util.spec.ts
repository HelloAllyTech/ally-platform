import {
  assessRouterModels,
  describeRouterFinding,
  failingJobs,
  modelsFrom,
} from '../model-router-check.util';
import { PrivacyLevel } from '../router.types';

const today = new Date('2026-12-14T00:00:00Z');
const use = (model: string, levels: PrivacyLevel[], where = 'job x') => ({
  model,
  levels: new Set(levels),
  where: new Set([where]),
});

describe('MESH1 model check', () => {
  const catalogue = {
    models: modelsFrom([
      { id: 'openai/gpt-5.4-mini' },
      { id: 'openai/gpt-old', expiration_date: '2026-12-01' },
      { id: 'openai/gpt-soon', expiration_date: '2027-01-02' },
      { id: 'mistralai/m', expiration_date: null },
    ]),
    zeroRetention: new Set(['openai/gpt-5.4-mini', 'openai/gpt-soon']),
  };

  it('alerts 30 days before an expiration date, and marks a passed one gone', () => {
    const findings = assessRouterModels(
      [
        use('openai/gpt-old', [PrivacyLevel.STANDARD]),
        use('openai/gpt-soon', [PrivacyLevel.STANDARD]),
        use('openai/gpt-5.4-mini', [PrivacyLevel.STRICT]),
      ],
      catalogue,
      today,
    );
    expect(findings.map((f) => [f.model, f.status])).toEqual([
      ['openai/gpt-old', 'gone'],
      ['openai/gpt-soon', 'soon'],
    ]);
  });

  it('marks a model missing from the list gone', () => {
    expect(
      assessRouterModels(
        [use('openai/gpt-x', [PrivacyLevel.OPEN])],
        catalogue,
        today,
      ),
    ).toEqual([
      expect.objectContaining({ model: 'openai/gpt-x', status: 'gone' }),
    ]);
  });

  it('flags a model used at Strict with no zero-retention provider left', () => {
    const [finding] = assessRouterModels(
      [use('mistralai/m', [PrivacyLevel.STRICT, PrivacyLevel.STANDARD])],
      catalogue,
      today,
    );
    expect(finding).toMatchObject({
      status: 'no_provider',
      level: PrivacyLevel.STRICT,
    });
    expect(describeRouterFinding(finding)).toContain('Strict');
    expect(
      assessRouterModels(
        [use('mistralai/m', [PrivacyLevel.STANDARD])],
        catalogue,
        today,
      ),
    ).toEqual([]);
  });

  it('alerts on a job failing 10% or more, once it has 20 calls', () => {
    expect(
      failingJobs([
        { job: 'a', calls: 100, failed: 10 },
        { job: 'b', calls: 100, failed: 9 },
        { job: 'c', calls: 10, failed: 10 },
      ]).map((j) => j.job),
    ).toEqual(['a']);
  });
});

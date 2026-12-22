import { buildDigest } from '../service/roleplay-lab-play-digest.service';

describe('buildDigest', () => {
  const rows = [
    {
      code: 'LAB-001',
      audience: 'counselor',
      runs: 10,
      ended: 6,
      avgDurationS: 300,
      lastPlayedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      code: 'LAB-001',
      audience: 'staff',
      runs: 3,
      ended: 3,
      avgDurationS: 200,
      lastPlayedAt: '2026-12-05T00:00:00.000Z',
    },
    {
      code: 'LAB-002',
      audience: 'counselor',
      runs: 20,
      ended: 19,
      avgDurationS: 400,
      lastPlayedAt: null,
    },
  ];

  it('shows per roleplay the play, end reasons and failures, worst first', () => {
    const out = buildDigest(
      rows,
      [
        { code: 'LAB-001', reason: 'hung_up', n: 4 },
        { code: 'LAB-001', reason: 'completed', n: 6 },
      ],
      [
        { code: 'LAB-001', kind: 'too_polished' },
        { code: 'LAB-001', kind: 'too_polished' },
        { code: 'LAB-001', kind: 'repetitive' },
        { code: null, kind: 'other' },
      ],
    );
    expect(out.map((e) => e.code)).toEqual(['LAB-001', 'LAB-002']);
    expect(out[0]).toMatchObject({
      counselorRuns: 10,
      staffRuns: 3,
      counselorEndedShare: 0.6,
      endReasons: { hung_up: 4, completed: 6 },
      failures: { too_polished: 2, repetitive: 1 },
      failureTotal: 3,
      lastPlayedAt: '2026-12-05T00:00:00.000Z',
    });
    expect(out[1].counselorEndedShare).toBe(0.95);
    expect(out[1].failureTotal).toBe(0);
  });

  it('has no ended share without counselor runs and ignores failures with no roleplay', () => {
    const out = buildDigest(
      [
        {
          code: 'LAB-003',
          audience: 'staff',
          runs: 2,
          ended: 2,
          avgDurationS: null,
          lastPlayedAt: null,
        },
      ],
      [],
      [{ code: null, kind: 'other' }],
    );
    expect(out).toHaveLength(1);
    expect(out[0].counselorEndedShare).toBeNull();
  });
});

import {
  BugRow,
  BugHunterMetricsService,
  computeBugHunterMetrics,
  median,
  outcomeOf,
  weekOf,
} from '../service/bug-hunter-metrics.service';

const NOW = new Date('2026-12-07T06:00:00Z');

const bug = (over: Partial<BugRow>): BugRow => ({
  id: 1,
  source: 'error_log',
  status: 'backlog',
  reason: null,
  created_at: '2026-12-01T06:00:00Z',
  started_at: null,
  pr_number: null,
  pr_opened_at: null,
  pr_opened_by: null,
  updated_at: null,
  finished_at: null,
  report_at: null,
  ...over,
});

describe('Bug Hunter metrics', () => {
  it('sorts each status into one outcome', () => {
    expect(outcomeOf({ status: 'merged', reason: null })).toBe('fixMerged');
    expect(outcomeOf({ status: 'released', reason: null })).toBe('fixMerged');
    expect(outcomeOf({ status: 'done', reason: 'no bug' })).toBe(
      'closedByBugHunter',
    );
    expect(outcomeOf({ status: 'done', reason: 'duplicate' })).toBe(
      'closedByBugHunter',
    );
    expect(outcomeOf({ status: 'done', reason: 'dismissed' })).toBe(
      'closedAfterReview',
    );
    expect(outcomeOf({ status: 'needs_you', reason: null })).toBe(
      'waitingOnPerson',
    );
    for (const s of ['backlog', 'queued', 'running', 'failed', 'pr_open']) {
      expect(outcomeOf({ status: s, reason: null })).toBe('stillOpen');
    }
  });

  it('puts a moment in its IST Monday week', () => {
    // Sunday 20:00 UTC is Monday 01:30 IST: the new week.
    expect(weekOf('2026-12-06T20:00:00Z')).toBe('2026-12-07');
    expect(weekOf('2026-12-06T18:00:00Z')).toBe('2026-11-30');
  });

  it('takes the median of odd and even lists, and none of an empty one', () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('counts totals, PRs, sources and weeks', () => {
    const m = computeBugHunterMetrics(
      [
        bug({
          id: 1,
          status: 'merged',
          pr_number: 10,
          pr_opened_by: 'agent',
          pr_opened_at: '2026-12-01T07:00:00Z',
        }),
        bug({
          id: 2,
          status: 'pr_open',
          pr_number: 11,
          pr_opened_by: 'admin',
          pr_opened_at: '2026-12-02T07:00:00Z',
        }),
        bug({
          id: 3,
          status: 'done',
          reason: 'wrong fix',
          pr_number: 12,
          pr_opened_by: 'agent',
          pr_opened_at: '2026-12-02T07:00:00Z',
        }),
        bug({
          id: 4,
          status: 'done',
          reason: 'no bug',
          source: 'commit_sweep',
          created_at: '2026-11-24T06:00:00Z',
        }),
      ],
      [],
      [],
      NOW,
    );
    expect(m.totals).toMatchObject({
      checked: 4,
      fixMerged: 1,
      closedByBugHunter: 1,
      closedAfterReview: 1,
      stillOpen: 1,
    });
    expect(m.prs).toEqual({
      opened: 3,
      merged: 1,
      open: 1,
      closedUnmerged: 1,
      openedByBugHunter: 2,
      openedOnRequest: 1,
    });
    expect(m.sources.map((s) => [s.source, s.checked])).toEqual([
      ['error_log', 3],
      ['commit_sweep', 1],
    ]);
    expect(m.weeks.map((w) => [w.week, w.checked, w.prsOpened])).toEqual([
      ['2026-11-23', 1, 0],
      ['2026-11-30', 3, 3],
    ]);
    expect(m.since).toBe('2026-11-24T06:00:00.000Z');
  });

  it('times staff reports from filing to start and to the first result', () => {
    const m = computeBugHunterMetrics(
      [
        bug({
          id: 7,
          source: 'reported',
          status: 'pr_open',
          created_at: '2026-12-05T10:00:00Z',
          started_at: '2026-12-05T10:00:17Z',
          report_at: '2026-12-05T10:30:00Z',
          pr_opened_at: '2026-12-05T10:23:00Z',
          pr_number: 436,
        }),
        bug({
          id: 8,
          source: 'reported',
          status: 'queued',
          created_at: '2026-12-06T10:00:00Z',
        }),
      ],
      [],
      [],
      NOW,
    );
    expect(m.staffReports.count).toBe(2);
    expect(m.staffReports.items[0]).toMatchObject({
      id: 8,
      startSeconds: null,
      resultMinutes: null,
    });
    expect(m.staffReports.items[1]).toMatchObject({
      id: 7,
      startSeconds: 17,
      resultMinutes: 23,
      prNumber: 436,
    });
    expect(m.staffReports.medianStartSeconds).toBe(17);
    expect(m.staffReports.medianResultMinutes).toBe(23);
  });

  it('ages bugs waiting on a person into buckets', () => {
    const m = computeBugHunterMetrics(
      [
        bug({
          id: 1,
          status: 'needs_you',
          finished_at: '2026-12-07T00:00:00Z',
        }),
        bug({
          id: 2,
          status: 'needs_you',
          finished_at: '2026-12-05T06:00:00Z',
        }),
        bug({ id: 3, status: 'needs_you', updated_at: '2026-12-02T06:00:00Z' }),
        bug({ id: 4, status: 'needs_you', created_at: '2026-11-20T06:00:00Z' }),
      ],
      [],
      [],
      NOW,
    );
    expect(m.needsYou.buckets).toEqual({
      underOneDay: 1,
      oneToThree: 1,
      threeToSeven: 1,
      overSeven: 1,
    });
    expect(m.needsYou.oldestDays).toBe(17);
  });

  it('counts verdicts and splits cost by run, fix and week', () => {
    const m = computeBugHunterMetrics(
      [bug({ id: 1, status: 'released' })],
      [
        { diagnosis: 'correct', fix: 'worked' },
        { diagnosis: 'correct', fix: 'needed_edits' },
        { diagnosis: 'not_a_bug', fix: 'none' },
        { diagnosis: 'wrong', fix: 'wrong' },
      ],
      [
        { created_at: '2026-12-01T06:00:00Z', cost_usd: '0.50' },
        { created_at: '2026-12-02T06:00:00Z', cost_usd: 1.25 },
        { created_at: '2026-12-03T06:00:00Z', cost_usd: null },
      ],
      NOW,
    );
    expect(m.verdicts).toEqual({
      judged: 4,
      diagnosis: { correct: 2, wrong: 1, notABug: 1 },
      fix: { worked: 1, neededEdits: 1, wrong: 1, none: 1 },
    });
    expect(m.cost).toEqual({
      totalUsd: 1.75,
      runs: 3,
      perRunUsd: 0.58,
      perFixUsd: 1.75,
    });
    expect(m.weeks[0].costUsd).toBe(1.75);
  });

  it('counts AI verdicts apart from those by people', () => {
    const m = computeBugHunterMetrics(
      [],
      [
        { diagnosis: 'correct', fix: 'none', source: 'ai' },
        { diagnosis: 'correct', fix: 'none', source: 'ai' },
        { diagnosis: 'wrong', fix: 'none', source: 'dashboard' },
        { diagnosis: 'correct', fix: 'worked', source: 'github' },
      ],
      [],
      NOW,
      5,
    );
    expect(m.verdicts.judged).toBe(2);
    expect(m.verdicts.diagnosis).toEqual({ correct: 1, wrong: 1, notABug: 0 });
    expect(m.ai).toEqual({ applied: 2, draftsWaiting: 5 });
  });

  it('returns empty metrics with nothing to count', () => {
    const m = computeBugHunterMetrics([], [], [], NOW);
    expect(m.totals.checked).toBe(0);
    expect(m.weeks).toEqual([]);
    expect(m.cost.perFixUsd).toBeNull();
    expect(m.needsYou.oldestDays).toBeNull();
    expect(m.staffReports.medianStartSeconds).toBeNull();
  });

  it('reads active, non-simulated verdicts only', async () => {
    const sql: string[] = [];
    const ds = {
      query: jest.fn(async (q: string) => {
        sql.push(q);
        if (q.includes('verdict_drafts'))
          throw new Error('relation does not exist');
        return [];
      }),
    };
    const svc = new BugHunterMetricsService({ get: async () => ds } as any);
    const m = await svc.metrics(NOW);
    const verdictSql = sql.find((q) => q.includes('bughunter.verdicts'))!;
    expect(verdictSql).toMatch(/superseded_by IS NULL/);
    expect(verdictSql).toMatch(/retracted_at IS NULL/);
    expect(verdictSql).toMatch(/source <> 'simulated'/);
    expect(m.ai.draftsWaiting).toBe(0); // no drafts table yet: zero, not an error
  });
});

import {
  comparableContent,
  CourseCopilotMetricsService,
  sameContent,
} from '../course-copilot-metrics.service';

const NOW = new Date('2026-12-06T12:00:00Z');
const at = (minutesAfterStart: number, start = '2026-12-01T10:00:00Z') =>
  new Date(new Date(start).getTime() + minutesAfterStart * 60_000);

const session = (over: Record<string, unknown>) => ({
  id: 's1',
  created_by: 1,
  created_at: new Date('2026-12-01T10:00:00Z'),
  track_id: null,
  track_status: null,
  has_blueprint: false,
  approved: false,
  brief_at: null,
  questions: null,
  publish: null,
  published_at: null,
  approved_at: null,
  built_at: null,
  trainer_messages: 0,
  has_learners: false,
  ...over,
});

function build(rows: {
  sessions?: any[];
  items?: any[];
  jobs?: any;
  learners?: any[];
  adoption?: any;
  costs?: Map<string, number>;
}) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[]) => {
    calls.push({ sql, params });
    if (sql.includes('AS via_copilot')) return [rows.adoption ?? {}];
    if (sql.includes('FROM course_copilot_sessions s\n'))
      return rows.sessions ?? [];
    if (sql.includes("j.result->'content' AS generated"))
      return rows.items ?? [];
    if (sql.includes('AS build_jobs')) return [rows.jobs ?? {}];
    if (sql.includes('WITH copilot AS')) return rows.learners ?? [];
    return [];
  });
  const cost = {
    spentBySession: jest.fn(async () => rows.costs ?? new Map()),
  };
  const service = new CourseCopilotMetricsService(
    { query } as any,
    cost as any,
  );
  return { service, calls, cost };
}

describe('comparableContent / sameContent', () => {
  it('ignores the editor re-wrapping article HTML', () => {
    expect(
      sameContent(
        {
          html: '<blockquote>Survivor: I keep shaking.</blockquote>\n\n<p>Next</p>',
        },
        {
          html: '<blockquote><p>Survivor: I keep shaking.</p></blockquote><p>Next</p>',
        },
      ),
    ).toBe(true);
  });

  it('ignores settings and cover, which code and the editor set', () => {
    expect(
      sameContent(
        { questions: [{ prompt: 'Q1' }], settings: { passScore: 70 } },
        {
          questions: [{ prompt: 'Q1' }],
          settings: { passScore: 0 },
          cover: 'x.png',
        },
      ),
    ).toBe(true);
  });

  it('counts a changed question as an edit', () => {
    expect(
      sameContent(
        { questions: [{ prompt: 'Q1' }] },
        { questions: [{ prompt: 'Q1 reworded' }] },
      ),
    ).toBe(false);
  });

  it('treats empty and missing fields alike and ignores key order', () => {
    expect(comparableContent({ b: 'x', a: '', c: null })).toEqual({ b: 'x' });
    expect(sameContent({ a: 'x', b: 'y' }, { b: 'y', a: 'x' })).toBe(true);
  });
});

describe('CourseCopilotMetricsService.summary', () => {
  it('builds the funnel, speed, effort and headline from sessions', async () => {
    const { service } = build({
      sessions: [
        // Interview only.
        session({ id: 'a', brief_at: null }),
        // Brief done, never approved.
        session({ id: 'b', has_blueprint: true, brief_at: at(4) }),
        // Built and published in 2 hours, with learners; warnings on the publish card.
        session({
          id: 'c',
          created_by: 2,
          has_blueprint: true,
          approved: true,
          brief_at: at(6),
          approved_at: at(10),
          built_at: at(30),
          track_id: 't1',
          track_status: 'ACTIVE',
          published_at: at(120),
          publish: {
            published: true,
            at: at(120).toISOString(),
            checks: [{ result: 'warning' }],
          },
          trainer_messages: 6,
          questions: { 'brief.learners': 2, 'brief.outcomes': 3 },
          has_learners: true,
        }),
        // Built, published from the editor 10 days later.
        session({
          id: 'd',
          created_by: 2,
          approved: true,
          approved_at: at(20),
          built_at: at(40),
          track_id: 't2',
          track_status: 'ACTIVE',
          published_at: at(10 * 24 * 60),
          trainer_messages: 8,
        }),
      ],
      costs: new Map([
        ['c', 3],
        ['d', 2],
        ['a', 0.2],
      ]),
    });

    const m = await service.summary({ days: 30, now: NOW });

    expect(m.funnel).toEqual({
      started: 4,
      briefComplete: 3,
      approved: 2,
      built: 2,
      published: 2,
      withLearners: 1,
    });
    expect(m.publishedWithin7Days).toBe(1);
    expect(m.publishTimeKnown).toBe(2);
    expect(m.speed.medianMinutesToBrief).toBe(5);
    expect(m.speed.medianMinutesToApproval).toBe(15);
    expect(m.speed.medianMinutesToBuilt).toBe(35);
    expect(m.speed.medianHoursToPublish).toBe(121);
    expect(m.effort.medianTrainerMessages).toBe(7);
    expect(m.effort.medianInterviewQuestions).toBe(5);
    expect(m.effort.totalCostUsd).toBe(5.2);
    expect(m.effort.avgCostPerSessionUsd).toBe(1.3);
    expect(m.effort.costPerPublishedCourseUsd).toBe(2.6);
    expect(m.quality.publishedSessions).toBe(1);
    expect(m.quality.publishedWithWarnings).toBe(1);
    expect(m.adoption.trainers).toBe(2);
    expect(m.adoption.repeatTrainers).toBe(1);
  });

  it('classifies generated items as kept, edited or deleted', async () => {
    const { service } = build({
      sessions: [session({ id: 'c', approved: true })],
      items: [
        {
          generated: { html: '<p>A</p>' },
          current: { html: 'A' },
          item_id: 'i1',
          deleted: false,
        },
        {
          generated: { html: '<p>A</p>' },
          current: { html: 'B' },
          item_id: 'i2',
          deleted: false,
        },
        {
          generated: { html: 'A' },
          current: { html: 'A' },
          item_id: 'i3',
          deleted: true,
        },
        {
          generated: { html: 'A' },
          current: null,
          item_id: null,
          deleted: false,
        },
      ],
      jobs: { build_jobs: 10, failed_jobs: 2, quizzes: 3, disputed: 1 },
    });

    const m = await service.summary({ days: 30, now: NOW });

    expect(m.quality).toMatchObject({
      generatedItems: 4,
      keptItems: 1,
      editedItems: 1,
      deletedItems: 2,
      buildJobs: 10,
      failedJobs: 2,
      quizzes: 3,
      disputedQuizzes: 1,
    });
  });

  it('withholds learner rates below five learners', async () => {
    const { service } = build({
      learners: [
        { copilot: true, courses: 1, started: 4, completed: 3, median_days: 2 },
        {
          copilot: false,
          courses: 6,
          started: 40,
          completed: 10,
          median_days: '5.25',
        },
      ],
    });

    const m = await service.summary({ days: 30, now: NOW });

    expect(m.learners.copilot).toEqual({
      courses: 1,
      started: 4,
      completed: 3,
      completionPct: null,
      medianDaysToComplete: null,
    });
    expect(m.learners.handBuilt).toEqual({
      courses: 6,
      started: 40,
      completed: 10,
      completionPct: 25,
      medianDaysToComplete: 5.3,
    });
  });

  it('leaves test organisations out unless asked, and clamps the window', async () => {
    const off = build({});
    const m = await off.service.summary({ days: 12, now: NOW });
    expect(m.windowDays).toBe(30);
    const sessionsSql = off.calls.find((c) =>
      c.sql.includes('AS trainer_messages'),
    )!.sql;
    expect(sessionsSql).toContain('isTestOrganization');

    const on = build({});
    const m2 = await on.service.summary({
      days: 7,
      includeTestOrgs: true,
      now: NOW,
    });
    expect(m2.windowDays).toBe(7);
    expect(m2.includeTestOrgs).toBe(true);
    expect(on.calls.some((c) => c.sql.includes('isTestOrganization'))).toBe(
      false,
    );
  });

  it('runs no item or job queries when there are no sessions', async () => {
    const { service, calls } = build({});
    const m = await service.summary({ days: 30, now: NOW });
    expect(m.funnel.started).toBe(0);
    expect(m.effort.avgCostPerSessionUsd).toBeNull();
    expect(calls.some((c) => c.sql.includes('AS generated'))).toBe(false);
    expect(calls.some((c) => c.sql.includes('AS build_jobs'))).toBe(false);
  });
});

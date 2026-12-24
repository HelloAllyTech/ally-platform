import { ForbiddenException } from '@nestjs/common';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { TrackProgressDashboardService } from '../track-progress-dashboard.service';

describe('TrackProgressDashboardService.getDashboard', () => {
  const TRACK_ID = 'track-1';
  const ENROLLMENT_ID = 'enr-1';
  const USER_ID = 7;

  const trackEnrollmentRepository = { findByTrackAndUser: jest.fn() };
  const trackItemProgressRepository = { findByEnrollmentId: jest.fn() };
  const trackSharedService = { getTrackWithStructure: jest.fn() };
  const trackProgressDashboardRepository = {
    getRoleplayFeedback: jest.fn(),
    getLabRoleplayFeedback: jest.fn().mockResolvedValue([]),
  };

  const service = new TrackProgressDashboardService(
    trackEnrollmentRepository as any,
    trackItemProgressRepository as any,
    trackSharedService as any,
    trackProgressDashboardRepository as any,
  );

  const structure = {
    id: TRACK_ID,
    title: 'De-escalation Basics',
    totalItems: 2,
    sections: [
      {
        id: 'sec-1',
        title: 'Section 1',
        order: 1,
        items: [{ id: 'item-1' }, { id: 'item-2' }],
      },
    ],
  };

  const enrollment = {
    id: ENROLLMENT_ID,
    completedItems: 1,
    startedAt: new Date('2026-08-01T00:00:00.000Z'),
    completedAt: null,
    lastActivityAt: new Date('2026-08-05T00:00:00.000Z'),
  };

  const roleplayRow = (
    overrides: Partial<{
      sessionScore: number | null;
      skillCoverage: { category: string; percentage: number }[] | null;
      evaluationMarkdown: string | null;
      scenarioSessionId: string;
      occurredAt: string;
      isLabRoleplay: boolean;
      labSkills: {
        skill: string;
        name: string | null;
        level: number;
        levelName: string | null;
      }[];
    }> = {},
  ) => ({
    trackItemId: 'item-1',
    trackItemTitle: 'Practice: an upset client',
    scenarioSessionId: 'sess-1',
    sessionScore: 80,
    occurredAt: '2026-08-02T00:00:00.000Z',
    skillCoverage: [{ category: 'Listening Engagement', percentage: 80 }],
    evaluationMarkdown: '## What worked\nGood rapport building.',
    ...overrides,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(String(USER_ID));
    trackSharedService.getTrackWithStructure.mockResolvedValue(structure);
    trackEnrollmentRepository.findByTrackAndUser.mockResolvedValue(enrollment);
    trackItemProgressRepository.findByEnrollmentId.mockResolvedValue([
      { trackItemId: 'item-1', status: 'COMPLETED' },
      { trackItemId: 'item-2', status: 'UNLOCKED' },
    ]);
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([]);
  });

  it('throws when the learner is not enrolled', async () => {
    trackEnrollmentRepository.findByTrackAndUser.mockResolvedValue(null);

    await expect(service.getDashboard(TRACK_ID)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('computes completionPct and per-section rollup from progress rows', async () => {
    const result = await service.getDashboard(TRACK_ID);

    expect(result.completionPct).toBe(50);
    expect(result.sections).toEqual([
      {
        id: 'sec-1',
        title: 'Section 1',
        order: 1,
        completedItems: 1,
        totalItems: 2,
      },
    ]);
  });

  it('reports zero completion without dividing by zero when the course has no items', async () => {
    trackSharedService.getTrackWithStructure.mockResolvedValue({
      ...structure,
      totalItems: 0,
      sections: [],
    });

    const result = await service.getDashboard(TRACK_ID);

    expect(result.completionPct).toBe(0);
  });

  it('returns empty feedback with no divide-by-zero when no roleplay item has been evaluated yet', async () => {
    const result = await service.getDashboard(TRACK_ID);

    expect(result.evaluatedRoleplaySessionCount).toBe(0);
    expect(result.averageCompositeScore).toBeNull();
    expect(result.skillCategories).toEqual([]);
    expect(result.roleplaySessions).toEqual([]);
  });

  it('classifies a category as insufficient_data below the minimum sample size, regardless of score', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({
        skillCoverage: [{ category: 'Listening Engagement', percentage: 95 }],
      }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    expect(result.skillCategories).toEqual([
      {
        category: 'Listening Engagement',
        averagePercentage: 95,
        sampleSize: 1,
        classification: 'insufficient_data',
      },
    ]);
  });

  it('classifies demonstrated vs needs_practice at the 70% line once sample size is met', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({
        skillCoverage: [
          { category: 'Listening Engagement', percentage: 90 },
          { category: 'Emotional Attunement', percentage: 40 },
        ],
      }),
      roleplayRow({
        skillCoverage: [
          { category: 'Listening Engagement', percentage: 70 },
          { category: 'Emotional Attunement', percentage: 60 },
        ],
      }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    const byCategory = Object.fromEntries(
      result.skillCategories.map((c) => [c.category, c]),
    );
    expect(byCategory['Listening Engagement']).toMatchObject({
      averagePercentage: 80,
      sampleSize: 2,
      classification: 'demonstrated',
    });
    expect(byCategory['Emotional Attunement']).toMatchObject({
      averagePercentage: 50,
      sampleSize: 2,
      classification: 'needs_practice',
    });
  });

  it('keeps mixed skillCoverage label generations as separate, unmerged categories', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({
        skillCoverage: [{ category: 'Listening Engagement', percentage: 80 }],
      }),
      roleplayRow({
        skillCoverage: [{ category: 'Learning', percentage: 80 }],
      }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    expect(result.skillCategories.map((c) => c.category).sort()).toEqual([
      'Learning',
      'Listening Engagement',
    ]);
    expect(result.skillCategories.every((c) => c.sampleSize === 1)).toBe(true);
  });

  it('averages the roleplay score across evaluated roleplay sessions', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({ sessionScore: 80 }),
      roleplayRow({ sessionScore: 60 }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    expect(result.evaluatedRoleplaySessionCount).toBe(2);
    expect(result.averageCompositeScore).toBe(70);
  });

  it('reports the learner roleplay score per session, matching Roleplay Logs', async () => {
    // The reported session: Roleplay Logs showed 60 (scenario_sessions.score,
    // the score the learner earned and the one the item's minScore gate was
    // applied to) while this dashboard showed 78 — the actor-evaluation
    // judge's composite for the same transcript. Same roleplay, two numbers,
    // both labelled "score". The dashboard must report the learner's.
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({ sessionScore: 60 }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    expect(result.roleplaySessions.map((s) => s.compositeScore)).toEqual([60]);
    expect(result.averageCompositeScore).toBe(60);
  });

  it('passes evaluationMarkdown through per session, including null', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({ evaluationMarkdown: 'Great work on rapport.' }),
      roleplayRow({ evaluationMarkdown: null }),
    ]);

    const result = await service.getDashboard(TRACK_ID);

    expect(result.roleplaySessions.map((s) => s.evaluationMarkdown)).toEqual([
      'Great work on rapport.',
      null,
    ]);
  });

  it('lists Lab calls with their score among the sessions, without counting them as judged', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({ sessionScore: 60, occurredAt: '2026-12-01T10:00:00.000Z' }),
    ]);
    trackProgressDashboardRepository.getLabRoleplayFeedback.mockResolvedValueOnce(
      [
        roleplayRow({
          scenarioSessionId: 'lab-1',
          sessionScore: 80,
          occurredAt: '2026-12-02T10:00:00.000Z',
          skillCoverage: null,
          evaluationMarkdown: null,
          isLabRoleplay: true,
        }),
      ],
    );

    const result = await service.getDashboard(TRACK_ID);

    expect(
      result.roleplaySessions.map((s) => [
        s.scenarioSessionId,
        s.isLabRoleplay,
      ]),
    ).toEqual([
      [expect.any(String), false],
      ['lab-1', true],
    ]);
    expect(result.averageCompositeScore).toBe(70);
    // This Lab call rated no skills, so the "evaluated" count stays the judged one.
    expect(result.evaluatedRoleplaySessionCount).toBe(1);
    expect(result.labSkills).toEqual([]);
  });

  it('shows Lab skills as levels on their own, classified once two calls rated them', async () => {
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      roleplayRow({ occurredAt: '2026-12-01T10:00:00.000Z' }),
    ]);
    const lab = (
      id: string,
      at: string,
      levels: [string, string | null, number, string | null][],
    ) =>
      roleplayRow({
        scenarioSessionId: id,
        occurredAt: at,
        skillCoverage: null,
        evaluationMarkdown: null,
        isLabRoleplay: true,
        labSkills: levels.map(([skill, name, level, levelName]) => ({
          skill,
          name,
          level,
          levelName,
        })),
      });
    trackProgressDashboardRepository.getLabRoleplayFeedback.mockResolvedValueOnce(
      [
        lab('lab-1', '2026-12-02T10:00:00.000Z', [
          ['MS-12', 'Realistic hope', 3, 'All basic skills'],
          ['MS-02', 'Talking with the person', 2, 'Some basic skills'],
          ['MS-07', null, 4, 'Basic and advanced skills'],
        ]),
        lab('lab-2', '2026-12-03T10:00:00.000Z', [
          ['MS-12', 'Realistic hope', 4, 'Basic and advanced skills'],
          ['MS-02', 'Talking with the person', 2, 'Some basic skills'],
        ]),
      ],
    );

    const result = await service.getDashboard(TRACK_ID);

    expect(result.labSkills).toEqual([
      {
        skill: 'MS-12',
        name: 'Realistic hope',
        averageLevel: 3.5,
        latestLevel: 4,
        latestLevelName: 'Basic and advanced skills',
        sampleSize: 2,
        classification: 'demonstrated',
      },
      {
        skill: 'MS-02',
        name: 'Talking with the person',
        averageLevel: 2,
        latestLevel: 2,
        latestLevelName: 'Some basic skills',
        sampleSize: 2,
        classification: 'needs_practice',
      },
      {
        // One call is too early to say, and a skill the report didn't name keeps its code.
        skill: 'MS-07',
        name: 'MS-07',
        averageLevel: 4,
        latestLevel: 4,
        latestLevelName: 'Basic and advanced skills',
        sampleSize: 1,
        classification: 'insufficient_data',
      },
    ]);
    // Lab levels never leak into the judged percentage categories.
    expect(result.skillCategories.map((c) => c.category)).toEqual([
      'Listening Engagement',
    ]);
    expect(result.evaluatedRoleplaySessionCount).toBe(3);
  });
});

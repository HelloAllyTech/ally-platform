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

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(String(USER_ID));
    trackSharedService.getTrackWithStructure.mockResolvedValue({
      id: TRACK_ID,
      title: 'De-escalation Basics',
      totalItems: 1,
      sections: [
        {
          id: 'sec-1',
          title: 'Section 1',
          order: 1,
          items: [{ id: 'item-1' }],
        },
      ],
    });
    trackEnrollmentRepository.findByTrackAndUser.mockResolvedValue({
      id: ENROLLMENT_ID,
      completedItems: 1,
      startedAt: new Date('2026-08-01T00:00:00.000Z'),
      completedAt: null,
      lastActivityAt: new Date('2026-08-05T00:00:00.000Z'),
      languageCode: 'hi',
    });
    trackItemProgressRepository.findByEnrollmentId.mockResolvedValue([
      { trackItemId: 'item-1', status: 'COMPLETED' },
    ]);
    trackProgressDashboardRepository.getRoleplayFeedback.mockResolvedValue([
      {
        trackItemId: 'item-1',
        trackItemTitle: 'Practice: an upset client',
        scenarioSessionId: 'sess-1',
        sessionScore: 80,
        occurredAt: '2026-08-02T00:00:00.000Z',
        skillCoverage: null,
        evaluationMarkdown: null,
      },
    ]);
  });

  it('returns localized learner-facing titles instead of the source-language track, section, and roleplay item titles', async () => {
    const result = await service.getDashboard(TRACK_ID);

    expect(result.title).toBe('तनाव कम करने की बुनियाद');
    expect(result.sections).toEqual([
      {
        id: 'sec-1',
        title: 'खंड 1',
        order: 1,
        completedItems: 1,
        totalItems: 1,
      },
    ]);
    expect(result.roleplaySessions).toEqual([
      {
        trackItemId: 'item-1',
        trackItemTitle: 'अभ्यास: नाराज़ ग्राहक',
        scenarioSessionId: 'sess-1',
        compositeScore: 80,
        occurredAt: '2026-08-02T00:00:00.000Z',
        evaluationMarkdown: null,
        isLabRoleplay: false,
      },
    ]);
  });
});

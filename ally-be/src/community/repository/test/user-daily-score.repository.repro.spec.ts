import { Test, TestingModule } from '@nestjs/testing';
import { DataSource, EntityManager } from 'typeorm';
import { XP_RULE } from 'src/progress/progress.constants';
import { UserDailyScoreRepository } from '../user-daily-score.repository';

describe('UserDailyScoreRepository leaderboard streak repro', () => {
  let repository: UserDailyScoreRepository;
  let mockDataSource: jest.Mocked<DataSource>;
  let mockQuery: jest.Mock;

  const mockUserId = 1;
  const mockTenantId = 'tenant-123';
  const mockStartDate = new Date('2025-01-01');
  const mockEndDate = new Date('2025-01-15');

  beforeEach(async () => {
    mockQuery = jest.fn();

    const mockEntityManager = {
      connection: {
        options: { type: 'postgres' },
      },
    } as unknown as EntityManager;

    mockDataSource = {
      createEntityManager: jest.fn().mockReturnValue(mockEntityManager),
    } as unknown as jest.Mocked<DataSource>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserDailyScoreRepository,
        {
          provide: DataSource,
          useValue: mockDataSource,
        },
      ],
    }).compile();

    repository = module.get<UserDailyScoreRepository>(UserDailyScoreRepository);
    repository.query = mockQuery;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('returns the consecutive streak instead of this week\'s active-day count in currentStreak', async () => {
    mockQuery
      .mockResolvedValueOnce([
        {
          userId: 1,
          name: 'John Doe',
          profileImageUrl: 'https://example.com/avatar.jpg',
          rank: '1',
          minutesPlayed: '120',
          xpScore: '340',
          badgeCount: '5',
          status: 'ACTIVE',
          daysActiveThisWeek: '2',
        },
      ])
      .mockResolvedValueOnce([{ count: '1' }]);

    jest
      .spyOn(repository, 'getStreakStatsForUsers')
      .mockResolvedValueOnce([
        {
          userId: mockUserId,
          currentStreak: 12,
          longestStreak: 12,
          streakStartDate: '2025-01-04',
          lastActiveDate: '2025-01-15',
          previousRunLength: null,
          previousRunEndedOn: null,
        },
      ]);

    const result = await repository.getLeaderboardWithUserDetails(
      mockTenantId,
      mockStartDate,
      mockEndDate,
    );

    expect(result.data[0].daysActiveThisWeek).toBe(2);
    expect(result.data[0].currentStreak).toBe(12);
  });
});

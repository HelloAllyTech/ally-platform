import { BadRequestException, NotFoundException } from '@nestjs/common';
import { LearnerDataAnalyticsRepository } from '../../repository/learner-data-analytics.repository';
import { LearnerDataAnalyticsService } from '../learner-data-analytics.service';

describe('LearnerDataAnalyticsService', () => {
  let repository: jest.Mocked<LearnerDataAnalyticsRepository>;
  let service: LearnerDataAnalyticsService;

  const learner = {
    userId: 7,
    name: 'Alice',
    email: 'alice@example.test',
    status: 'ACTIVE',
    tenantId: 't1',
    organisation: 'Org',
    signedUpAt: new Date('2026-01-02T03:04:05Z'),
    lastActiveAt: null,
  };

  const bot = (name: string, conversations: number) => ({
    chatbotId: name,
    name,
    status: 'live',
    tenantId: 't1',
    organisation: 'Org',
    conversations,
    people: conversations,
    answers: conversations * 2,
    answeredWithSource: conversations,
    declined: 1,
    wrongDeclineSuspected: 0,
    handedOver: 1,
    crisis: 0,
    thumbsUp: 1,
    thumbsDown: 0,
    replyMsP50: 800,
    replyMsP90Max: 2000,
    lastActiveDay: '2026-12-10',
  });

  beforeEach(() => {
    repository = {
      countLearners: jest.fn(),
      getLearnerPage: jest.fn(),
      getLearner: jest.fn(),
      getEnrollments: jest.fn().mockResolvedValue([]),
      getItemProgress: jest.fn().mockResolvedValue([]),
      getLearnerSubmissions: jest.fn().mockResolvedValue([]),
      getCourseTitle: jest.fn(),
      countCourseSubmissions: jest.fn(),
      getCourseSubmissions: jest.fn(),
      getChatbotUsage: jest.fn(),
    } as unknown as jest.Mocked<LearnerDataAnalyticsRepository>;
    service = new LearnerDataAnalyticsService(repository);
  });

  describe('getLearnerExport', () => {
    const row = {
      ...learner,
      coursesEnrolled: 1,
      coursesCompleted: 0,
      courseItemsCompleted: 2,
      quizAttempts: 3,
      journalEntries: 1,
      roleplaySessionsStarted: 2,
      roleplaySessionsCompleted: 1,
      roleplayMeanScore: 80,
      lastCourseActivityAt: new Date('2026-12-01T00:00:00Z'),
      lastRoleplayAt: null,
    };

    it('defaults to 50 rows, trims filters and serialises dates', async () => {
      repository.countLearners.mockResolvedValue(1);
      repository.getLearnerPage.mockResolvedValue([row]);

      const res = await service.getLearnerExport({
        tenantId: ' t1 ',
        search: '  ali ',
      });

      expect(repository.countLearners).toHaveBeenCalledWith({
        tenantId: 't1',
        search: 'ali',
      });
      expect(repository.getLearnerPage).toHaveBeenCalledWith({
        tenantId: 't1',
        search: 'ali',
        limit: 50,
        offset: 0,
      });
      expect(res.data[0].signedUpAt).toBe('2026-01-02T03:04:05.000Z');
      expect(res.data[0].lastActiveAt).toBeNull();
      expect(res.data[0].lastCourseActivityAt).toBe('2026-12-01T00:00:00.000Z');
      expect(res).toMatchObject({
        total: 1,
        limit: 50,
        offset: 0,
        hasMore: false,
        tenantId: 't1',
      });
    });

    it('says whether another page follows', async () => {
      repository.countLearners.mockResolvedValue(120);
      repository.getLearnerPage.mockResolvedValue([row, row]);

      const res = await service.getLearnerExport({ limit: 2, offset: 100 });

      expect(res.hasMore).toBe(true);
      expect(res.tenantId).toBeNull();
    });
  });

  describe('getLearnerActivity', () => {
    it('404s on an unknown learner, a test-org learner or one outside the tenant', async () => {
      repository.getLearner.mockResolvedValue(null);
      await expect(
        service.getLearnerActivity(9, { tenantId: 't2' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.getLearner).toHaveBeenCalledWith(9, 't2');
      expect(repository.getEnrollments).not.toHaveBeenCalled();
    });

    it('returns the learner with their lists, without repeating the user id per submission', async () => {
      repository.getLearner.mockResolvedValue(learner);
      repository.getLearnerSubmissions.mockResolvedValue([
        {
          kind: 'journal',
          submissionId: 's1',
          userId: 7,
          trackId: 'c1',
          courseTitle: 'Course',
          itemId: 'i1',
          itemTitle: 'Journal',
          attemptNumber: null,
          promptId: 'p1',
          submittedAt: new Date('2026-12-06T10:00:00Z'),
          scorePct: null,
          passed: null,
          status: null,
          response: 'I noticed…',
          grading: null,
        },
      ]);

      const res = await service.getLearnerActivity(7, { trackId: 'c1' });

      expect(repository.getEnrollments).toHaveBeenCalledWith(7, {
        trackId: 'c1',
        limit: 200,
      });
      expect(res.learner.name).toBe('Alice');
      expect(res.submissions).toHaveLength(1);
      expect(res.submissions[0]).not.toHaveProperty('userId');
      expect(res.submissions[0]).toMatchObject({
        kind: 'journal',
        response: 'I noticed…',
        submittedAt: '2026-12-06T10:00:00.000Z',
      });
      expect(res.truncated).toBe(false);
    });

    it('flags a list cut at the limit', async () => {
      repository.getLearner.mockResolvedValue(learner);
      repository.getEnrollments.mockResolvedValue([
        {
          enrollmentId: 'e1',
          trackId: 'c1',
          courseTitle: 'Course',
          startedAt: null,
          completedAt: null,
          completedItems: 0,
          lastActivityAt: null,
          entrySource: null,
          languageCode: null,
        },
      ]);

      const res = await service.getLearnerActivity(7, { limit: 1 });

      expect(res.truncated).toBe(true);
    });
  });

  describe('getCourseSubmissions', () => {
    it('404s on an unknown course', async () => {
      repository.getCourseTitle.mockResolvedValue(null);
      await expect(
        service.getCourseSubmissions('c1', {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('passes the filters on and pages', async () => {
      repository.getCourseTitle.mockResolvedValue('Course');
      repository.countCourseSubmissions.mockResolvedValue(30);
      repository.getCourseSubmissions.mockResolvedValue([]);

      const res = await service.getCourseSubmissions('c1', {
        tenantId: 't1',
        kind: 'quiz',
        itemId: 'i1',
        since: '2026-12-01',
        limit: 10,
        offset: 20,
      });

      expect(repository.getCourseSubmissions).toHaveBeenCalledWith('c1', {
        tenantId: 't1',
        kind: 'quiz',
        itemId: 'i1',
        since: '2026-12-01',
        limit: 10,
        offset: 20,
      });
      expect(res).toMatchObject({
        courseTitle: 'Course',
        total: 30,
        limit: 10,
        offset: 20,
        hasMore: false,
      });
    });
  });

  describe('getChatbotUsage', () => {
    beforeEach(() => {
      jest.useFakeTimers().setSystemTime(new Date('2026-12-21T12:00:00Z'));
    });
    afterEach(() => jest.useRealTimers());

    it('defaults to the last 30 days ending today', async () => {
      repository.getChatbotUsage.mockResolvedValue([]);

      const res = await service.getChatbotUsage({});

      expect(repository.getChatbotUsage).toHaveBeenCalledWith({
        from: '2026-11-22',
        to: '2026-12-21',
        tenantId: undefined,
      });
      expect(res).toMatchObject({ from: '2026-11-22', to: '2026-12-21' });
    });

    it('totals every bot and pages the list', async () => {
      repository.getChatbotUsage.mockResolvedValue([
        bot('a', 10),
        bot('b', 5),
        bot('c', 1),
      ]);

      const res = await service.getChatbotUsage({ limit: 2, offset: 0 });

      expect(res.data.map((b) => b.name)).toEqual(['a', 'b']);
      expect(res.hasMore).toBe(true);
      expect(res.total).toBe(3);
      expect(res.totals).toMatchObject({
        chatbots: 3,
        conversations: 16,
        answers: 32,
        declined: 3,
        handedOver: 3,
        thumbsUp: 3,
      });
    });

    it('refuses a backwards or oversized window', async () => {
      await expect(
        service.getChatbotUsage({ from: '2026-12-10', to: '2026-12-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.getChatbotUsage({ from: '2025-01-01', to: '2026-12-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.getChatbotUsage).not.toHaveBeenCalled();
    });
  });
});

import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuizContent } from '../../track/type/quiz.type';
import {
  renderRespondents,
  summariseQuizResponses,
} from '../util/quiz-responses.util';
import {
  ChatbotUsageQueryDto,
  ChatbotUsageResponseDto,
  CourseItemResponseDto,
  CourseSubmissionsQueryDto,
  CourseSubmissionsResponseDto,
  LearnerActivityQueryDto,
  LearnerActivityResponseDto,
  LearnerExportQueryDto,
  LearnerExportResponseDto,
  QuizResponsesQueryDto,
  QuizResponsesResponseDto,
} from '../dto/learner-data-analytics.dto';
import { LearnerDataAnalyticsRepository } from '../repository/learner-data-analytics.repository';

export const LEARNER_DATA_DEFAULT_LIMIT = 50;
export const LEARNER_ACTIVITY_DEFAULT_LIMIT = 200;
/** Learners counted in one quiz-responses summary; the newest are kept. */
export const QUIZ_RESPONSES_MAX_RESPONDENTS = 5000;
export const CHATBOT_USAGE_DEFAULT_DAYS = 30;
export const CHATBOT_USAGE_MAX_DAYS = 366;

const iso = (value: Date | null | undefined): string | null =>
  value ? value.toISOString() : null;

const clean = (value: string | undefined): string | undefined =>
  value?.trim() || undefined;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `yyyy-mm-dd` of a date or an ISO string; the caller has already validated it. */
const day = (value: string | Date): string =>
  (value instanceof Date ? value.toISOString() : value).slice(0, 10);

/**
 * The learner-data endpoints: a learner export, one learner's activity, one course's submissions
 * and per-chatbot usage. Read-only; every number excludes test organisations and narrows to
 * `tenantId` when given (see the repository).
 */
@Injectable()
export class LearnerDataAnalyticsService {
  constructor(private readonly repository: LearnerDataAnalyticsRepository) {}

  async getLearnerExport(
    query: LearnerExportQueryDto,
  ): Promise<LearnerExportResponseDto> {
    const tenantId = clean(query.tenantId);
    const search = clean(query.search);
    const limit = query.limit ?? LEARNER_DATA_DEFAULT_LIMIT;
    const offset = query.offset ?? 0;

    const [total, rows] = await Promise.all([
      this.repository.countLearners({ tenantId, search }),
      this.repository.getLearnerPage({ tenantId, search, limit, offset }),
    ]);

    return {
      data: rows.map((r) => ({
        ...r,
        signedUpAt: r.signedUpAt.toISOString(),
        lastActiveAt: iso(r.lastActiveAt),
        lastCourseActivityAt: iso(r.lastCourseActivityAt),
        lastRoleplayAt: iso(r.lastRoleplayAt),
      })),
      total,
      limit,
      offset,
      hasMore: rows.length > 0 && offset + rows.length < total,
      tenantId: tenantId ?? null,
      computedAt: new Date().toISOString(),
    };
  }

  async getLearnerActivity(
    userId: number,
    query: LearnerActivityQueryDto,
  ): Promise<LearnerActivityResponseDto> {
    const tenantId = clean(query.tenantId);
    const limit = query.limit ?? LEARNER_ACTIVITY_DEFAULT_LIMIT;
    const learner = await this.repository.getLearner(userId, tenantId);
    if (!learner) throw new NotFoundException(`Learner ${userId} not found`);

    const options = { trackId: query.trackId, limit };
    const [enrollments, itemProgress, submissions] = await Promise.all([
      this.repository.getEnrollments(userId, options),
      this.repository.getItemProgress(userId, options),
      this.repository.getLearnerSubmissions(userId, options),
    ]);

    return {
      learner: {
        ...learner,
        signedUpAt: learner.signedUpAt.toISOString(),
        lastActiveAt: iso(learner.lastActiveAt),
      },
      enrollments: enrollments.map((e) => ({
        ...e,
        startedAt: iso(e.startedAt),
        completedAt: iso(e.completedAt),
        lastActivityAt: iso(e.lastActivityAt),
      })),
      itemProgress: itemProgress.map((p) => ({
        ...p,
        startedAt: iso(p.startedAt),
        completedAt: iso(p.completedAt),
      })),
      // The learner is already named above, so the user id is not repeated on each row.
      submissions: submissions.map((s) => {
        const row: Partial<typeof s> = { ...s };
        delete row.userId;
        return {
          ...(row as Omit<typeof s, 'userId'>),
          submittedAt: iso(s.submittedAt),
        };
      }),
      truncated:
        enrollments.length >= limit ||
        itemProgress.length >= limit ||
        submissions.length >= limit,
      computedAt: new Date().toISOString(),
    };
  }

  async getCourseSubmissions(
    trackId: string,
    query: CourseSubmissionsQueryDto,
  ): Promise<CourseSubmissionsResponseDto> {
    const courseTitle = await this.repository.getCourseTitle(trackId);
    if (courseTitle === null) {
      throw new NotFoundException(`Course ${trackId} not found`);
    }
    const tenantId = clean(query.tenantId);
    const limit = query.limit ?? LEARNER_DATA_DEFAULT_LIMIT;
    const offset = query.offset ?? 0;
    const filters = {
      tenantId,
      itemId: query.itemId,
      since: query.since,
      kind: query.kind,
    };

    const [total, rows] = await Promise.all([
      this.repository.countCourseSubmissions(trackId, filters),
      this.repository.getCourseSubmissions(trackId, {
        ...filters,
        limit,
        offset,
      }),
    ]);

    return {
      trackId,
      courseTitle,
      data: rows.map((r) => ({
        ...r,
        submittedAt: iso(r.submittedAt),
      })),
      total,
      limit,
      offset,
      hasMore: rows.length > 0 && offset + rows.length < total,
      tenantId: tenantId ?? null,
      computedAt: new Date().toISOString(),
    };
  }

  async getCourseItem(
    trackId: string,
    itemId: string,
  ): Promise<CourseItemResponseDto> {
    const item = await this.repository.getCourseItem(trackId, itemId);
    if (!item) {
      throw new NotFoundException(
        `Item ${itemId} not found in course ${trackId}`,
      );
    }
    return item;
  }

  async getQuizResponses(
    trackId: string,
    itemId: string,
    query: QuizResponsesQueryDto,
  ): Promise<QuizResponsesResponseDto> {
    const item = await this.repository.getCourseItem(trackId, itemId);
    if (!item) {
      throw new NotFoundException(
        `Item ${itemId} not found in course ${trackId}`,
      );
    }
    if (item.itemType !== 'QUIZ') {
      throw new BadRequestException(
        `Item ${itemId} is a ${item.itemType}, not a quiz. Journals and annotations are in ` +
          `the course submissions route.`,
      );
    }
    const tenantId = clean(query.tenantId);
    const attempt = query.attempt ?? 'latest';
    const limit = query.limit ?? LEARNER_DATA_DEFAULT_LIMIT;
    const offset = query.offset ?? 0;
    const questions = (item.content as QuizContent | null)?.questions ?? [];

    const fetched = await this.repository.getQuizItemRespondents(
      trackId,
      itemId,
      {
        tenantId,
        since: query.since,
        attempt,
        limit: QUIZ_RESPONSES_MAX_RESPONDENTS,
      },
    );
    const truncated = fetched.length > QUIZ_RESPONSES_MAX_RESPONDENTS;
    const counted = truncated
      ? fetched.slice(0, QUIZ_RESPONSES_MAX_RESPONDENTS)
      : fetched;
    const page = renderRespondents(
      questions,
      counted.slice(offset, offset + limit),
    );

    return {
      trackId,
      courseTitle: item.courseTitle,
      itemId,
      itemTitle: item.itemTitle,
      attempt,
      respondents: counted.length,
      truncated,
      questions: summariseQuizResponses(questions, counted),
      responses: page.map((r) => ({
        ...r,
        submittedAt: iso(r.submittedAt),
      })),
      limit,
      offset,
      hasMore: offset + page.length < counted.length,
      tenantId: tenantId ?? null,
      computedAt: new Date().toISOString(),
    };
  }

  async getChatbotUsage(
    query: ChatbotUsageQueryDto,
  ): Promise<ChatbotUsageResponseDto> {
    const tenantId = clean(query.tenantId);
    const to = query.to ? day(query.to) : day(new Date());
    const from = query.from
      ? day(query.from)
      : day(
          new Date(
            new Date(`${to}T00:00:00Z`).getTime() -
              (CHATBOT_USAGE_DEFAULT_DAYS - 1) * DAY_MS,
          ),
        );
    const days =
      (new Date(`${to}T00:00:00Z`).getTime() -
        new Date(`${from}T00:00:00Z`).getTime()) /
        DAY_MS +
      1;
    if (!(days >= 1)) {
      throw new BadRequestException('`from` must not be after `to`.');
    }
    if (days > CHATBOT_USAGE_MAX_DAYS) {
      throw new BadRequestException(
        `The window is at most ${CHATBOT_USAGE_MAX_DAYS} days.`,
      );
    }
    const limit = query.limit ?? LEARNER_DATA_DEFAULT_LIMIT;
    const offset = query.offset ?? 0;

    const all = await this.repository.getChatbotUsage({ from, to, tenantId });
    const sum = (pick: (r: (typeof all)[number]) => number) =>
      all.reduce((total, r) => total + pick(r), 0);

    return {
      from,
      to,
      totals: {
        chatbots: all.length,
        conversations: sum((r) => r.conversations),
        answers: sum((r) => r.answers),
        declined: sum((r) => r.declined),
        handedOver: sum((r) => r.handedOver),
        crisis: sum((r) => r.crisis),
        thumbsUp: sum((r) => r.thumbsUp),
        thumbsDown: sum((r) => r.thumbsDown),
      },
      data: all.slice(offset, offset + limit),
      total: all.length,
      limit,
      offset,
      hasMore: offset + limit < all.length,
      tenantId: tenantId ?? null,
      computedAt: new Date().toISOString(),
    };
  }
}

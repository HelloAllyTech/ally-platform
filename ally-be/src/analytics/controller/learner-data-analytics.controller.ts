import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { OrgScopedRoute } from 'src/auth/decorators/org-scoped-route.decorator';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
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
import { LearnerDataAnalyticsService } from '../service/learner-data-analytics.service';

/**
 * Read-only learner data for platform staff: a paged learner export, one learner's course activity
 * and submissions, one course's submissions, and per-chatbot usage counts. Same access as the other
 * super-admin analytics (the Analytics toggle; an organisation-restricted admin must pass a
 * `tenantId` they hold), test organisations excluded. These return real names, emails and what
 * learners wrote: treat the answers as personal data.
 */
@ApiTags('Analytics')
@Controller('v1/analytics/learner-data')
@ApiBearerAuth()
@ApiSecurity('access-token')
export class LearnerDataAnalyticsController {
  constructor(private readonly service: LearnerDataAnalyticsService) {}

  @Get('learners')
  @OrgScopedRoute()
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary:
      'Paged learner export with course and roleplay counts (super-admin)',
    description:
      'One row per LEARNER-role account, most recently active first: name, email, organisation, ' +
      'signup and last-active dates, course enrolments and completions, course items completed, ' +
      'quiz attempts, journal entries and roleplay sessions started and completed with the mean ' +
      'score. Built for bulk analysis: page with `limit` (at most 200) and `offset`, narrow with ' +
      '`tenantId` or `search` (part of a name or email). Test organisations are excluded.',
  })
  @ApiResponse({
    status: 200,
    description: 'Learner page retrieved successfully',
    type: LearnerExportResponseDto,
  })
  async getLearners(
    @Query() query: LearnerExportQueryDto,
  ): Promise<LearnerExportResponseDto> {
    return this.service.getLearnerExport(query);
  }

  @Get('learners/:userId/activity')
  @OrgScopedRoute()
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary: "One learner's course activity and submissions (super-admin)",
    description:
      "A learner's course enrolments, the items they reached with status, score and attempts, and " +
      'everything they submitted: quiz attempts (answers and grading, incl. feedback text), ' +
      'annotation attempts and journal entries (the text they wrote), newest first. Narrow with ' +
      '`trackId`; each list is cut at `limit` (default 200) and `truncated` says so. 404 on an ' +
      'unknown learner, a test-organisation learner, or one outside `tenantId`.',
  })
  @ApiParam({ name: 'userId', description: 'users.id of the learner' })
  @ApiResponse({
    status: 200,
    description: 'Learner activity retrieved successfully',
    type: LearnerActivityResponseDto,
  })
  async getLearnerActivity(
    @Param('userId', ParseIntPipe) userId: number,
    @Query() query: LearnerActivityQueryDto,
  ): Promise<LearnerActivityResponseDto> {
    return this.service.getLearnerActivity(userId, query);
  }

  @Get('courses/:trackId/submissions')
  @OrgScopedRoute()
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary: "Every learner's submissions in one course (super-admin)",
    description:
      'Quiz attempts, annotation attempts and journal entries across the course, one row each, ' +
      'newest first, with the learner, the item, the score and pass state, what they submitted ' +
      'and how it was graded. Filter by `itemId`, `kind`, `since` or `tenantId`; page with ' +
      '`limit` (at most 200) and `offset`. Rows carry free text, so keep pages small. 404 on an ' +
      'unknown course.',
  })
  @ApiParam({ name: 'trackId', description: 'tracks.id of the course' })
  @ApiResponse({
    status: 200,
    description: 'Course submissions retrieved successfully',
    type: CourseSubmissionsResponseDto,
  })
  async getCourseSubmissions(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Query() query: CourseSubmissionsQueryDto,
  ): Promise<CourseSubmissionsResponseDto> {
    return this.service.getCourseSubmissions(trackId, query);
  }

  @Get('courses/:trackId/items/:itemId')
  // Not `@OrgScopedRoute()`: course content belongs to no organisation, so an admin restricted to
  // some organisations is refused rather than shown courses outside their allowlist.
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary: 'One course item with its content (super-admin)',
    description:
      'A single item of a course as stored: its type, title and section, and its `content` ' +
      '(a quiz carries its questions, options and answer key; an article its HTML; a journal its ' +
      'prompts). Use it to read the wording of one item without fetching the whole course tree, ' +
      'which can be too large to read. No learner data. 404 when the item is not in that course.',
  })
  @ApiParam({ name: 'trackId', description: 'tracks.id of the course' })
  @ApiParam({ name: 'itemId', description: 'track_items.id of the item' })
  @ApiResponse({
    status: 200,
    description: 'Course item retrieved successfully',
    type: CourseItemResponseDto,
  })
  async getCourseItem(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<CourseItemResponseDto> {
    return this.service.getCourseItem(trackId, itemId);
  }

  @Get('courses/:trackId/items/:itemId/responses')
  @OrgScopedRoute()
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary:
      'How learners answered one quiz item, question by question (super-admin)',
    description:
      'For a quiz item (a knowledge check, a rating scale or an end-of-course feedback survey): ' +
      "each question's text with how many learners picked each option (choice questions), the " +
      'spread and mean per statement (rating scales) or the written answers (open-ended), then ' +
      "one page of each learner's answers in words, newest first. One attempt per learner: their " +
      '`latest` (default) or `first`. Learners appear as a `userId` with their organisation: no ' +
      'names or emails. Filter by `since` or `tenantId`; page the `responses` list with `limit` ' +
      '(at most 200) and `offset`; the summary always covers everyone counted (the newest 5000). ' +
      'Written answers are personal data: keep what you export to what the question needs. 404 ' +
      'on an unknown item; 400 when the item is not a quiz.',
  })
  @ApiParam({ name: 'trackId', description: 'tracks.id of the course' })
  @ApiParam({ name: 'itemId', description: 'track_items.id of the quiz item' })
  @ApiResponse({
    status: 200,
    description: 'Quiz responses retrieved successfully',
    type: QuizResponsesResponseDto,
  })
  async getQuizResponses(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Query() query: QuizResponsesQueryDto,
  ): Promise<QuizResponsesResponseDto> {
    return this.service.getQuizResponses(trackId, itemId, query);
  }

  @Get('chatbots/usage')
  @OrgScopedRoute()
  @RequireFeatureToggle(FeatureToggleKey.ANALYTICS)
  @ApiOperation({
    summary: 'Per-chatbot usage counts over a window (super-admin)',
    description:
      'For each chatbot with a chat in the window (default the last 30 days, at most 366): ' +
      'conversations, people, answers (with a source), declined, suspected wrong declines, chats ' +
      'that needed a person, crisis flags, thumbs and reply time, busiest first, plus totals. ' +
      'Counts only, from the hourly daily-stats rollup: no message text and no contact details. ' +
      "A bot's organisation is its creator's. Reading a bot's conversations stays behind the " +
      "owner's staff-access grant.",
  })
  @ApiResponse({
    status: 200,
    description: 'Chatbot usage retrieved successfully',
    type: ChatbotUsageResponseDto,
  })
  async getChatbotUsage(
    @Query() query: ChatbotUsageQueryDto,
  ): Promise<ChatbotUsageResponseDto> {
    return this.service.getChatbotUsage(query);
  }
}

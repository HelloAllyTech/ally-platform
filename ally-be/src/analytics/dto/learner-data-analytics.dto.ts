import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** The organisation filter every learner-data route takes: a tenant uuid or code. */
export class LearnerDataTenantQueryDto {
  @ApiPropertyOptional({
    description: 'Narrow to a single organisation (tenant uuid or code)',
  })
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/, {
    message: 'tenantId must be a tenant uuid or code',
  })
  tenantId?: string;
}

/** Paging every list route shares. Rows carry free text, so the page stays small. */
export class LearnerDataPageQueryDto extends LearnerDataTenantQueryDto {
  @ApiPropertyOptional({ description: 'Rows per page (1-200, default 50)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({ description: 'Rows to skip (default 0)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

// ───────────────────────────────────────────────────────────────────────────
// Learner export
// ───────────────────────────────────────────────────────────────────────────

export class LearnerExportQueryDto extends LearnerDataPageQueryDto {
  @ApiPropertyOptional({ description: 'Part of the learner name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class LearnerExportRowDto {
  @ApiProperty() userId!: number;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty({ nullable: true }) organisation!: string | null;
  @ApiProperty() signedUpAt!: string;
  @ApiProperty({ nullable: true }) lastActiveAt!: string | null;
  @ApiProperty({ description: 'Live course enrolments' })
  coursesEnrolled!: number;
  @ApiProperty({ description: 'Enrolments with a completion date' })
  coursesCompleted!: number;
  @ApiProperty({ description: 'Course items completed, across enrolments' })
  courseItemsCompleted!: number;
  @ApiProperty({ description: 'Quiz attempts submitted' })
  quizAttempts!: number;
  @ApiProperty({ description: 'Journal entries submitted' })
  journalEntries!: number;
  @ApiProperty({ description: 'Roleplay sessions started (countable ones)' })
  roleplaySessionsStarted!: number;
  @ApiProperty({ description: 'Roleplay sessions completed' })
  roleplaySessionsCompleted!: number;
  @ApiProperty({
    nullable: true,
    description: "Mean score of the learner's completed roleplay sessions",
  })
  roleplayMeanScore!: number | null;
  @ApiProperty({ nullable: true }) lastCourseActivityAt!: string | null;
  @ApiProperty({ nullable: true }) lastRoleplayAt!: string | null;
}

export class LearnerExportResponseDto {
  @ApiProperty({ type: [LearnerExportRowDto] }) data!: LearnerExportRowDto[];
  @ApiProperty({ description: 'Learners matching the filter, all pages' })
  total!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() offset!: number;
  @ApiProperty({ description: 'Whether another page follows' })
  hasMore!: boolean;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty() computedAt!: string;
}

// ───────────────────────────────────────────────────────────────────────────
// One learner's activity
// ───────────────────────────────────────────────────────────────────────────

export class LearnerActivityQueryDto extends LearnerDataTenantQueryDto {
  @ApiPropertyOptional({ description: 'Only this course' })
  @IsOptional()
  @IsUUID()
  trackId?: string;

  @ApiPropertyOptional({
    description: 'Most rows in each list (1-500, default 200)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class LearnerActivityLearnerDto {
  @ApiProperty() userId!: number;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty({ nullable: true }) organisation!: string | null;
  @ApiProperty() signedUpAt!: string;
  @ApiProperty({ nullable: true }) lastActiveAt!: string | null;
}

export class LearnerEnrollmentDto {
  @ApiProperty() enrollmentId!: string;
  @ApiProperty() trackId!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({ nullable: true }) startedAt!: string | null;
  @ApiProperty({ nullable: true }) completedAt!: string | null;
  @ApiProperty() completedItems!: number;
  @ApiProperty({ nullable: true }) lastActivityAt!: string | null;
  @ApiProperty({ nullable: true }) entrySource!: string | null;
  @ApiProperty({ nullable: true }) languageCode!: string | null;
}

export class LearnerItemProgressDto {
  @ApiProperty() enrollmentId!: string;
  @ApiProperty() trackId!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() itemTitle!: string;
  @ApiProperty({ description: 'Item format: quiz, article, roleplay…' })
  itemType!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true }) score!: number | null;
  @ApiProperty() attemptCount!: number;
  @ApiProperty({ nullable: true }) startedAt!: string | null;
  @ApiProperty({ nullable: true }) completedAt!: string | null;
}

export class SubmissionDto {
  @ApiProperty({ enum: ['quiz', 'annotation', 'journal'] })
  kind!: 'quiz' | 'annotation' | 'journal';
  @ApiProperty() submissionId!: string;
  @ApiProperty() trackId!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() itemTitle!: string;
  @ApiProperty({
    nullable: true,
    description: 'Attempt number (quiz and annotation); null for journal',
  })
  attemptNumber!: number | null;
  @ApiProperty({
    nullable: true,
    description: "The journal prompt's id; null for quiz and annotation",
  })
  promptId!: string | null;
  @ApiProperty({ nullable: true }) submittedAt!: string | null;
  @ApiProperty({ nullable: true }) scorePct!: number | null;
  @ApiProperty({ nullable: true }) passed!: boolean | null;
  @ApiProperty({ nullable: true }) status!: string | null;
  @ApiProperty({
    nullable: true,
    description:
      'What the learner submitted, as stored: quiz answers, annotation marks or the journal text',
  })
  response!: unknown;
  @ApiProperty({
    nullable: true,
    description: 'How it was graded, incl. feedback text, when it was',
  })
  grading!: unknown;
}

export class LearnerActivityResponseDto {
  @ApiProperty({ type: LearnerActivityLearnerDto })
  learner!: LearnerActivityLearnerDto;
  @ApiProperty({ type: [LearnerEnrollmentDto] })
  enrollments!: LearnerEnrollmentDto[];
  @ApiProperty({ type: [LearnerItemProgressDto] })
  itemProgress!: LearnerItemProgressDto[];
  @ApiProperty({
    type: [SubmissionDto],
    description:
      'Quiz attempts, annotation attempts and journal entries, newest first',
  })
  submissions!: SubmissionDto[];
  @ApiProperty({
    description:
      'Whether any list was cut at `limit`; raise it, or narrow with trackId',
  })
  truncated!: boolean;
  @ApiProperty() computedAt!: string;
}

// ───────────────────────────────────────────────────────────────────────────
// One course's submissions
// ───────────────────────────────────────────────────────────────────────────

export class CourseSubmissionsQueryDto extends LearnerDataPageQueryDto {
  @ApiPropertyOptional({ description: 'Only this course item' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({
    description: 'Only submissions at or after this time',
  })
  @IsOptional()
  @IsDateString()
  since?: string;

  @ApiPropertyOptional({
    enum: ['quiz', 'annotation', 'journal'],
    description: 'Only this kind of submission',
  })
  @IsOptional()
  @IsIn(['quiz', 'annotation', 'journal'])
  kind?: 'quiz' | 'annotation' | 'journal';
}

export class CourseSubmissionRowDto extends SubmissionDto {
  @ApiProperty() userId!: number;
  @ApiProperty() learnerName!: string;
  @ApiProperty() learnerEmail!: string;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
}

export class CourseSubmissionsResponseDto {
  @ApiProperty() trackId!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty({ type: [CourseSubmissionRowDto] })
  data!: CourseSubmissionRowDto[];
  @ApiProperty({ description: 'Submissions matching the filter, all pages' })
  total!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() offset!: number;
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty() computedAt!: string;
}

// ───────────────────────────────────────────────────────────────────────────
// One course item, and the answers to a quiz item
// ───────────────────────────────────────────────────────────────────────────

export class CourseItemResponseDto {
  @ApiProperty() trackId!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty({ description: 'ARTICLE, VIDEO, QUIZ, JOURNAL, ROLEPLAY, …' })
  itemType!: string;
  @ApiProperty() itemTitle!: string;
  @ApiProperty({ nullable: true }) itemDescription!: string | null;
  @ApiProperty({ description: 'Position within its section, from 1' })
  itemOrder!: number;
  @ApiProperty() sectionId!: string;
  @ApiProperty() sectionTitle!: string;
  @ApiProperty({ description: 'Position of its section in the course, from 1' })
  sectionOrder!: number;
  @ApiProperty({
    nullable: true,
    description:
      'The item as stored: a quiz carries its questions, options and answer key; an article its ' +
      'HTML; a journal its prompts',
  })
  content!: unknown;
}

export class QuizResponsesQueryDto extends LearnerDataPageQueryDto {
  @ApiPropertyOptional({
    enum: ['first', 'latest'],
    description:
      'Which attempt counts for each learner: their `latest` (default) or their `first`. One ' +
      'attempt per learner either way',
  })
  @IsOptional()
  @IsIn(['first', 'latest'])
  attempt?: 'first' | 'latest';

  @ApiPropertyOptional({
    description: 'Only attempts submitted at or after this time',
  })
  @IsOptional()
  @IsDateString()
  since?: string;
}

export class TallyOptionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: 'What the learner saw' }) text!: string;
  @ApiProperty() count!: number;
  @ApiProperty({
    description: 'Share of the people who answered the question, 0-100',
  })
  pct!: number;
}

export class LikertStatementSummaryDto {
  @ApiProperty() statementId!: string;
  @ApiProperty() statement!: string;
  @ApiProperty() answered!: number;
  @ApiProperty({
    nullable: true,
    description: 'Mean scale position, 1 = the first (lowest) scale point',
  })
  mean!: number | null;
  @ApiProperty({ type: [TallyOptionDto] }) scale!: TallyOptionDto[];
}

export class TextAnswerDto {
  @ApiProperty() userId!: number;
  @ApiProperty() text!: string;
}

export class QuestionSummaryDto {
  @ApiProperty() questionId!: string;
  @ApiProperty({
    description:
      'mcq_single, mcq_multi, true_false, likert_scale, open_ended, fill_blank, ordering or matching',
  })
  type!: string;
  @ApiProperty() prompt!: string;
  @ApiProperty({ description: 'People who gave an answer to this question' })
  answered!: number;
  @ApiPropertyOptional({
    type: [TallyOptionDto],
    description: 'Choice questions: how many picked each option',
  })
  options?: TallyOptionDto[];
  @ApiPropertyOptional({
    type: [LikertStatementSummaryDto],
    description: 'Rating-scale questions: the spread per statement',
  })
  statements?: LikertStatementSummaryDto[];
  @ApiPropertyOptional({
    type: [TextAnswerDto],
    description:
      'Written answers (open-ended and fill-in-the-blank), capped at 200',
  })
  texts?: TextAnswerDto[];
  @ApiPropertyOptional() textsTruncated?: boolean;
}

export class RenderedAnswerDto {
  @ApiProperty() questionId!: string;
  @ApiProperty() prompt!: string;
  @ApiProperty({
    nullable: true,
    description: 'The answer in words; null when the question was left blank',
  })
  answer!: string | null;
}

export class QuizRespondentRowDto {
  @ApiProperty({
    description: 'users.id; join to learner-data/learners for a name',
  })
  userId!: number;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty({ nullable: true }) organisation!: string | null;
  @ApiProperty() attemptNumber!: number;
  @ApiProperty({ description: 'Attempts this learner made on the item' })
  attempts!: number;
  @ApiProperty({ nullable: true }) submittedAt!: string | null;
  @ApiProperty({ nullable: true }) scorePct!: number | null;
  @ApiProperty({ nullable: true }) passed!: boolean | null;
  @ApiProperty({ type: [RenderedAnswerDto] }) answers!: RenderedAnswerDto[];
}

export class QuizResponsesResponseDto {
  @ApiProperty() trackId!: string;
  @ApiProperty() courseTitle!: string;
  @ApiProperty() itemId!: string;
  @ApiProperty() itemTitle!: string;
  @ApiProperty({ enum: ['first', 'latest'] }) attempt!: 'first' | 'latest';
  @ApiProperty({
    description:
      'Learners counted: one attempt each, test organisations excluded',
  })
  respondents!: number;
  @ApiProperty({
    description:
      'true when more learners answered than the summary covers (the newest 5000 are counted)',
  })
  truncated!: boolean;
  @ApiProperty({
    type: [QuestionSummaryDto],
    description: 'Per question, over every learner counted',
  })
  questions!: QuestionSummaryDto[];
  @ApiProperty({
    type: [QuizRespondentRowDto],
    description: "One page of the counted learners' answers, newest first",
  })
  responses!: QuizRespondentRowDto[];
  @ApiProperty() limit!: number;
  @ApiProperty() offset!: number;
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty() computedAt!: string;
}

// ───────────────────────────────────────────────────────────────────────────
// Chatbot usage
// ───────────────────────────────────────────────────────────────────────────

export class ChatbotUsageQueryDto extends LearnerDataPageQueryDto {
  @ApiPropertyOptional({
    description: 'First day counted, yyyy-mm-dd (default: 30 days before `to`)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    description: 'Last day counted, yyyy-mm-dd (default: today)',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class ChatbotUsageRowDto {
  @ApiProperty() chatbotId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty({ nullable: true }) organisation!: string | null;
  @ApiProperty() conversations!: number;
  @ApiProperty({
    description: 'Summed daily distinct people (not de-duplicated across days)',
  })
  people!: number;
  @ApiProperty() answers!: number;
  @ApiProperty() answeredWithSource!: number;
  @ApiProperty() declined!: number;
  @ApiProperty() wrongDeclineSuspected!: number;
  @ApiProperty({ description: 'Chats that needed a person' })
  handedOver!: number;
  @ApiProperty({ description: 'Chats flagged by the crisis check' })
  crisis!: number;
  @ApiProperty() thumbsUp!: number;
  @ApiProperty() thumbsDown!: number;
  @ApiProperty({
    nullable: true,
    description: 'Answer-weighted mean of the daily median reply time (ms)',
  })
  replyMsP50!: number | null;
  @ApiProperty({
    nullable: true,
    description: 'Slowest daily 90th-percentile reply time in the window (ms)',
  })
  replyMsP90Max!: number | null;
  @ApiProperty({ nullable: true, description: 'Last day with any chat' })
  lastActiveDay!: string | null;
}

export class ChatbotUsageTotalsDto {
  @ApiProperty() chatbots!: number;
  @ApiProperty() conversations!: number;
  @ApiProperty() answers!: number;
  @ApiProperty() declined!: number;
  @ApiProperty() handedOver!: number;
  @ApiProperty() crisis!: number;
  @ApiProperty() thumbsUp!: number;
  @ApiProperty() thumbsDown!: number;
}

export class ChatbotUsageResponseDto {
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
  @ApiProperty({ type: ChatbotUsageTotalsDto })
  totals!: ChatbotUsageTotalsDto;
  @ApiProperty({
    type: [ChatbotUsageRowDto],
    description:
      'Busiest first. Counts only: no message text, no contact details.',
  })
  data!: ChatbotUsageRowDto[];
  @ApiProperty({ description: 'Chatbots with any chat in the window' })
  total!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() offset!: number;
  @ApiProperty() hasMore!: boolean;
  @ApiProperty({ nullable: true }) tenantId!: string | null;
  @ApiProperty() computedAt!: string;
}

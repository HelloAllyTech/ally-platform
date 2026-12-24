import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
  IsBoolean,
} from 'class-validator';
import {
  ASSESSMENT_MAX_LEARNER_TURNS,
  COUNTED_ATTEMPT_DEFAULT_MIN_TURNS,
  COUNTED_ATTEMPT_MAX_TURNS,
  COUNTED_ATTEMPT_MIN_TURNS,
  WAY_FORWARD_FAILED_ATTEMPTS,
  ASSESSMENT_MIN_LEARNER_TURNS,
  AssessmentPhase,
  TrackItemCompletionLogic,
  TrackItemType,
} from '../type/track.type';

export class UpsertTrackItemCompletionCriteriaDto {
  @ApiPropertyOptional({
    description:
      "ROLEPLAY, set by the server: minScore is the roleplay's last state's start and follows " +
      'its states. Recomputed on every save.',
  })
  @IsOptional()
  @IsBoolean()
  passFromStates?: boolean;

  @ApiPropertyOptional({
    enum: TrackItemCompletionLogic,
    description:
      'Which gates complete a ROLEPLAY item: SCORE, DURATION, SCORE_AND_DURATION (the default when absent) or PARTICIPATION (completes on launch)',
  })
  @IsOptional()
  @IsEnum(TrackItemCompletionLogic)
  completionLogic?: TrackItemCompletionLogic;

  @ApiPropertyOptional({ description: 'Minimum score (ROLEPLAY/CASE)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minScore?: number;

  @ApiPropertyOptional({
    description:
      'Minimum call duration in seconds (ROLEPLAY). 0 = no minimum; absent = the platform default',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minDurationSeconds?: number;

  @ApiPropertyOptional({
    description:
      'Assessment mode (ROLEPLAY): one attempt only, locked after submission',
  })
  @IsOptional()
  @IsBoolean()
  assessmentMode?: boolean;

  @ApiPropertyOptional({
    description: `Assessment (ROLEPLAY): learner turns a valid attempt needs, ${ASSESSMENT_MIN_LEARNER_TURNS}–${ASSESSMENT_MAX_LEARNER_TURNS}. Absent = ${ASSESSMENT_MIN_LEARNER_TURNS}. Shorter attempts are not submitted and can be restarted`,
  })
  @IsOptional()
  @IsInt()
  @Min(ASSESSMENT_MIN_LEARNER_TURNS)
  @Max(ASSESSMENT_MAX_LEARNER_TURNS)
  minLearnerTurns?: number;

  @ApiPropertyOptional({
    description: `Practice (ROLEPLAY): learner turns an attempt needs to count towards the way forward (after ${WAY_FORWARD_FAILED_ATTEMPTS} counted misses the learner may mark it incomplete and go on), ${COUNTED_ATTEMPT_MIN_TURNS}–${COUNTED_ATTEMPT_MAX_TURNS}. Absent = ${COUNTED_ATTEMPT_DEFAULT_MIN_TURNS}`,
  })
  @IsOptional()
  @IsInt()
  @Min(COUNTED_ATTEMPT_MIN_TURNS)
  @Max(COUNTED_ATTEMPT_MAX_TURNS)
  minTurnsToCountAttempt?: number;

  @ApiPropertyOptional({
    description:
      'Assessment (ROLEPLAY): whether the learner sees their score and debrief after submitting. Absent = true',
  })
  @IsOptional()
  @IsBoolean()
  showResultsToLearner?: boolean;

  @ApiPropertyOptional({
    enum: AssessmentPhase,
    description:
      'Assessment (ROLEPLAY): PRE or POST in a pre/post pair; needs assessmentPairKey',
  })
  @IsOptional()
  @IsEnum(AssessmentPhase)
  assessmentPhase?: AssessmentPhase;

  @ApiPropertyOptional({
    description:
      'Assessment (ROLEPLAY): client-generated uuid shared by a PRE and its POST',
  })
  @IsOptional()
  @IsUUID()
  assessmentPairKey?: string;

  @ApiPropertyOptional({ description: 'Pass score percent (QUIZ)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  passScore?: number;

  @ApiPropertyOptional({ description: 'Required watch percent (VIDEO)' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  watchPct?: number;

  @ApiPropertyOptional({ description: 'Minimum read seconds (ARTICLE)' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  minReadSeconds?: number;
}

export class BreathingExerciseContentDto {
  @ApiProperty({ description: 'Duration of inhale phase (seconds)' })
  @IsNumber()
  @IsPositive()
  inhale!: number;

  @ApiProperty({ description: 'Duration of hold phase after inhale (seconds)' })
  @IsNumber()
  @IsPositive()
  holdIn!: number;

  @ApiProperty({ description: 'Duration of exhale phase (seconds)' })
  @IsNumber()
  @IsPositive()
  exhale!: number;

  @ApiProperty({ description: 'Duration of hold phase after exhale (seconds)' })
  @IsNumber()
  @IsPositive()
  holdOut!: number;

  @ApiProperty({ description: 'Total number of breathing cycles' })
  @IsInt()
  @Min(1)
  cycles!: number;

  @ApiProperty({ description: 'Instructional text for inhale phase' })
  @IsString()
  @IsNotEmpty()
  inhaleText!: string;

  @ApiProperty({ description: 'Instructional text for hold after inhale' })
  @IsString()
  @IsNotEmpty()
  holdInText!: string;

  @ApiProperty({ description: 'Instructional text for exhale phase' })
  @IsString()
  @IsNotEmpty()
  exhaleText!: string;

  @ApiProperty({ description: 'Instructional text for hold after exhale' })
  @IsString()
  @IsNotEmpty()
  holdOutText!: string;
}

export class UpsertTrackItemDto {
  @ApiPropertyOptional({
    description: 'Existing item id (omit to create a new item)',
  })
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @ApiProperty({ enum: TrackItemType })
  @IsEnum(TrackItemType)
  type!: TrackItemType;

  @ApiProperty({ description: 'Order within the section (1-indexed)' })
  @IsInt()
  @Min(1)
  order!: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ description: 'Scenario id (type=ROLEPLAY)' })
  @IsOptional()
  @IsInt()
  scenarioId?: number;

  @ApiPropertyOptional({ description: 'Case id (type=CASE)' })
  @IsOptional()
  @IsUUID('4')
  caseId?: string;

  @ApiPropertyOptional({
    description:
      'Inline content JSONB for QUIZ/ARTICLE/VIDEO/JOURNAL/BRANCHING_SCENARIO items; validated per type in the service layer',
  })
  @IsOptional()
  content?: Record<string, any> | any[];

  @ApiPropertyOptional({ type: UpsertTrackItemCompletionCriteriaDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => UpsertTrackItemCompletionCriteriaDto)
  completionCriteria?: UpsertTrackItemCompletionCriteriaDto;

  @ApiPropertyOptional({
    description:
      'Learners who can open the item can discuss it beneath the content. Omit to leave unchanged.',
  })
  @IsOptional()
  @IsBoolean()
  hasDiscussion?: boolean;
}

export class UpsertTrackSectionDto {
  @ApiPropertyOptional({
    description: 'Existing section id (omit to create a new section)',
  })
  @IsOptional()
  @IsUUID('4')
  id?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  title!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Order within the track (1-indexed)' })
  @IsInt()
  @Min(1)
  order!: number;

  @ApiProperty({ type: [UpsertTrackItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpsertTrackItemDto)
  items!: UpsertTrackItemDto[];
}

export class UpsertTrackStructureDto {
  @ApiProperty({ type: [UpsertTrackSectionDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpsertTrackSectionDto)
  sections!: UpsertTrackSectionDto[];
}

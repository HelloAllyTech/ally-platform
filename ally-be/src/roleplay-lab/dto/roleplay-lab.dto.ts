import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { REASON_MAX, REASON_MIN } from '../service/roleplay-lab-review.service';
import {
  ROLEPLAY_LAB_CODE_PATTERN,
  ROLEPLAY_LAB_LIMITS,
  ROLEPLAY_LAB_ROLEPLAY_ID_MAX,
  ROLEPLAY_LAB_ROLEPLAY_ID_PATTERN,
  ROLEPLAY_LAB_VOICE_PREVIEW_TEXT,
} from '../constants/roleplay-lab.constants';

/** POST /v1/roleplay-lab/sessions. */
export class StartRoleplayLabSessionDto {
  @ApiProperty({ example: 'priya-exam-anxiety' })
  @IsString()
  @MaxLength(ROLEPLAY_LAB_ROLEPLAY_ID_MAX)
  @Matches(ROLEPLAY_LAB_ROLEPLAY_ID_PATTERN)
  roleplayId!: string;

  @ApiPropertyOptional({
    description:
      "Language to play in. A language the roleplay doesn't speak falls back to its default.",
    example: 'en',
  })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  language?: string;
}

/**
 * POST /v1/roleplay-lab/runs/:runId/log — the worker's record of a run
 * (ally-ai-learn app/core/roleplay_lab/runlog.py). The lines and entries are
 * re-checked and capped in RoleplayLabRunService, not here.
 */
export class RoleplayLabRunLogDto {
  @ApiProperty({ description: 'Must be the room the run was started in' })
  @IsString()
  @MaxLength(128)
  roomName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(80)
  endReason?: string;

  @ApiPropertyOptional({ description: 'ISO time the session ended' })
  @IsOptional()
  @IsISO8601()
  endedAt?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationS?: number;

  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  @IsOptional()
  @IsArray()
  transcript?: unknown[];

  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  @IsOptional()
  @IsArray()
  activity?: unknown[];

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  @IsOptional()
  @IsObject()
  report?: Record<string, unknown> | null;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  @IsOptional()
  @IsObject()
  trimmed?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      "The run's signals: turns, reply times, progress, behaviours, ingredient events, pins",
  })
  @IsOptional()
  @IsObject()
  signals?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'The version that actually ran' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  roleplayVersion?: string;
}

/** POST /v1/roleplay-lab/runs/:runId/feedback. At least one field is needed. */
export class AddRoleplayLabFeedbackDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @ApiPropertyOptional({ maxLength: ROLEPLAY_LAB_LIMITS.FEEDBACK_TEXT_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(ROLEPLAY_LAB_LIMITS.FEEDBACK_TEXT_MAX)
  whatWorked?: string;

  @ApiPropertyOptional({ maxLength: ROLEPLAY_LAB_LIMITS.FEEDBACK_TEXT_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(ROLEPLAY_LAB_LIMITS.FEEDBACK_TEXT_MAX)
  whatToChange?: string;
}

/**
 * POST /v1/roleplay-lab/runs/:ref/comments — a comment on words selected in the
 * run's saved conversation. The selection runs from `startOffset` characters
 * into line `startSeq` to `endOffset` characters into line `endSeq` (end not
 * included); RoleplayLabRunService checks it against the stored lines and
 * copies the selected words itself.
 */
export class AddRoleplayLabCommentDto {
  @ApiProperty({ description: 'seq of the line the selection starts in' })
  @IsInt()
  @Min(0)
  startSeq!: number;

  @ApiProperty({ description: 'Characters into that line' })
  @IsInt()
  @Min(0)
  startOffset!: number;

  @ApiProperty({ description: 'seq of the line the selection ends in' })
  @IsInt()
  @Min(0)
  endSeq!: number;

  @ApiProperty({ description: 'Characters into that line (not included)' })
  @IsInt()
  @Min(0)
  endOffset!: number;

  @ApiProperty({ maxLength: ROLEPLAY_LAB_LIMITS.COMMENT_TEXT_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(ROLEPLAY_LAB_LIMITS.COMMENT_TEXT_MAX)
  body!: string;
}

/** GET /v1/roleplay-lab/runs. Newest first; `before` pages back by run number. */
export class ListRoleplayLabRunsDto {
  @ApiPropertyOptional({ example: 'LAB-001' })
  @IsOptional()
  @Matches(ROLEPLAY_LAB_CODE_PATTERN)
  code?: string;

  @ApiPropertyOptional({ description: 'Only my runs' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mine?: boolean;

  @ApiPropertyOptional({
    enum: ['staff', 'counselor'],
    description:
      'Only staff runs (the Lab tab) or counselor runs (released roleplays)',
  })
  @IsOptional()
  @IsIn(['staff', 'counselor'])
  audience?: 'staff' | 'counselor';

  @ApiPropertyOptional({ description: 'Runs numbered below this' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;

  @ApiPropertyOptional({ maximum: ROLEPLAY_LAB_LIMITS.RUNS_PAGE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ROLEPLAY_LAB_LIMITS.RUNS_PAGE_MAX)
  limit?: number;
}

/**
 * PUT /v1/roleplay-lab/roleplays/:id/voice. A voice from GET
 * /v1/roleplay-lab/voices, or null to go back to the roleplay's code default.
 * The key must be sent: a missing `voiceId` is a 400, not "use the default".
 */
export class SetRoleplayLabVoiceDto {
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "A voice from GET /v1/roleplay-lab/voices, or null for the roleplay's code default",
  })
  @ValidateIf((dto: SetRoleplayLabVoiceDto) => dto.voiceId !== null)
  @IsUUID()
  voiceId!: string | null;
}

/** GET /v1/roleplay-lab/voices/:voiceId/preview. */
export class PreviewRoleplayLabVoiceDto {
  @ApiPropertyOptional({
    maxLength: ROLEPLAY_LAB_LIMITS.VOICE_PREVIEW_TEXT_MAX,
    description: `What the voice says. Default: "${ROLEPLAY_LAB_VOICE_PREVIEW_TEXT}"`,
  })
  @IsOptional()
  @IsString()
  @MaxLength(ROLEPLAY_LAB_LIMITS.VOICE_PREVIEW_TEXT_MAX)
  text?: string;
}

/** POST /v1/roleplay-lab/builds. */
export class CreateRoleplayLabBuildDto {
  @ApiPropertyOptional({ example: 'A widow in Chennai' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

/** POST /v1/roleplay-lab/builds/brief. */
export class WriteRoleplayLabBriefDto {
  @ApiProperty({
    example: 'A teacher who cannot sleep after a student was married off',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(4000)
  idea!: string;
}

/** POST /v1/roleplay-lab/builds/:id/messages. */
export class SendRoleplayLabBuildMessageDto {
  @ApiProperty({ example: 'She should use a few Tamil phrases.' })
  @IsString()
  @MinLength(1)
  @MaxLength(8000)
  text!: string;
}

/** POST /v1/roleplay-lab/reviews/:id/reject. */
export class RejectRoleplayLabReviewDto {
  @ApiProperty({
    example:
      'She opens up about the loan far too early; keep it back until trust is earned.',
  })
  @IsString()
  @MinLength(REASON_MIN)
  @MaxLength(REASON_MAX)
  reason!: string;

  @ApiPropertyOptional({
    example: 'opened_too_fast',
    description: 'The kind of problem (FAILURE_KINDS); "other" when left out',
  })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  kind?: string;
}

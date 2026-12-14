import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  PRACTICE_PLAYER_KEY_PATTERN,
  ROLEPLAY_LAB_CODE_PATTERN,
  ROLEPLAY_LAB_LIMITS,
  ROLEPLAY_LAB_PLAYERS,
  type RoleplayLabPlayers,
} from '../constants/roleplay-lab.constants';

/** A roleplay's id in the worker's registry, e.g. `priya-exam-anxiety`. */
const ROLEPLAY_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** POST /v1/roleplay-lab/sessions. */
export class StartRoleplayLabSessionDto {
  @ApiProperty({ example: 'priya-exam-anxiety' })
  @IsString()
  @MaxLength(80)
  @Matches(ROLEPLAY_ID_PATTERN)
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
 * POST /v1/roleplay-lab/practice-runs — AI counselors play a roleplay by text.
 * RoleplayLabService checks the players against the worker's catalog and the
 * Lab's daily limit.
 */
export class StartRoleplayLabPracticeRunsDto {
  @ApiProperty({ example: 'priya-exam-anxiety' })
  @IsString()
  @MaxLength(80)
  @Matches(ROLEPLAY_ID_PATTERN)
  roleplayId!: string;

  @ApiProperty({
    type: [String],
    example: ['listener', 'fixer'],
    description: "Keys from the catalog's practicePlayers, each at most once",
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ROLEPLAY_LAB_LIMITS.PRACTICE_PLAYERS_MAX)
  @ArrayUnique()
  @IsString({ each: true })
  @Matches(PRACTICE_PLAYER_KEY_PATTERN, { each: true })
  players!: string[];

  @ApiProperty({
    description: 'Runs for each player',
    minimum: 1,
    maximum: ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_EACH_MAX,
    example: 1,
  })
  @IsInt()
  @Min(1)
  @Max(ROLEPLAY_LAB_LIMITS.PRACTICE_RUNS_EACH_MAX)
  runsEach!: number;

  @ApiPropertyOptional({
    description: 'Counselor turns in each run',
    minimum: ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MIN,
    maximum: ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MAX,
    default: ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_DEFAULT,
  })
  @IsOptional()
  @IsInt()
  @Min(ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MIN)
  @Max(ROLEPLAY_LAB_LIMITS.PRACTICE_TURNS_MAX)
  turns?: number;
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
    enum: ROLEPLAY_LAB_PLAYERS,
    default: 'all',
    description:
      'Whose runs: people (staff played them), practice (practice players did) or all',
  })
  @IsOptional()
  @IsIn(ROLEPLAY_LAB_PLAYERS)
  players?: RoleplayLabPlayers;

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

/** POST /v1/roleplay-lab/agent-keys. */
export class CreateRoleplayLabAgentKeyDto {
  @ApiPropertyOptional({ example: "Priya's laptop", maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
}

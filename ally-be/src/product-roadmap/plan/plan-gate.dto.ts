import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { BuilderBriefResponseDto } from 'src/builder/dto/builder.dto';
import { CLOSE_REASON_MAX } from 'src/product-planning/util/plan-close-readiness.util';
import { PLANNER_MESSAGE_MAX } from './plan-turn.service';

/**
 * Close plan's body. Optional as a whole and in its field: the released
 * frontend posts nothing, which still closes a plan with no open blockers.
 */
export class RoadmapClosePlanDto {
  @ApiPropertyOptional({
    maxLength: CLOSE_REASON_MAX,
    description:
      'Why the plan is closed while it still has open blockers. Required only then; printed at the top of the build brief.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CLOSE_REASON_MAX)
  reason?: string;
}

/**
 * The planner's message to the planning agent. Empty asks for the opening situation brief.
 * With `briefResponse` it is the planner's answer to that brief, line by line, and `text` is the
 * one-line summary the transcript shows.
 */
export class RoadmapPlanMessageDto {
  @ApiPropertyOptional({ maxLength: PLANNER_MESSAGE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(PLANNER_MESSAGE_MAX)
  text?: string;

  @ApiPropertyOptional({
    type: BuilderBriefResponseDto,
    description: 'When answering the situation brief: a verdict per line',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => BuilderBriefResponseDto)
  briefResponse?: BuilderBriefResponseDto;
}

/** Fix or Dismiss one specialist-review finding (US-22). The reason is always required. */
export class RoadmapResolveFindingDto {
  @ApiProperty({ enum: ['fixed', 'dismissed'] })
  @IsIn(['fixed', 'dismissed'])
  resolution!: 'fixed' | 'dismissed';

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  reason!: string;
}

/**
 * The success measure's six parts (US-23): metric, baseline, target, guardrails, how it is
 * measured and the review days. Validated by normaliseSuccessMeasure, the agent tool's rule.
 */
export class RoadmapSuccessMeasureDto {
  @ApiProperty({
    description:
      '{ metric, baseline (null = none yet), target, guardrails[], method: { kind, spec }, reviewAfterDays[] }',
  })
  @IsObject()
  measure!: Record<string, unknown>;

  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'Required once the measure is frozen (design approved); recorded.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { STRATEGY_FEED } from '../constants/strategy-agent.constants';
import { StrategyAnswerKind } from '../enum/strategy-agent.enum';

/** docs/strategy-agent/api.md is the contract; keep these in step with it. */
export class StrategyAnswerDto {
  @ApiProperty({ enum: StrategyAnswerKind })
  @IsIn(Object.values(StrategyAnswerKind))
  kind!: StrategyAnswerKind;

  @ApiPropertyOptional({
    description:
      'By format: optionId (pick_one, yes_no, this_vs_that), optionIds (pick_several), order (rank), value (scale), allocation (allocate, sums to 100).',
  })
  @IsOptional()
  @IsObject()
  choice?: {
    optionId?: string;
    optionIds?: string[];
    order?: string[];
    value?: number;
    allocation?: Record<string, number>;
  };

  @ApiPropertyOptional({ maxLength: STRATEGY_FEED.MAX_FREE_TEXT })
  @IsOptional()
  @IsString()
  @MaxLength(STRATEGY_FEED.MAX_FREE_TEXT)
  freeText?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 1 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence?: number;
}

export class StrategyEditDto {
  @ApiPropertyOptional({
    description: 'The statement to change; absent adds a new one.',
  })
  @IsOptional()
  @IsUUID()
  elementId?: string;

  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;
}

export class StrategyCommentDto {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  text!: string;
}

export class StrategySeenDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  version!: number;
}

export class StrategySettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsNumber() monthlyBudgetUsd?: number;
  @ApiPropertyOptional() @IsOptional() @IsObject() models?: Record<
    string,
    { provider?: string; model: string } | null
  >;
  @ApiPropertyOptional() @IsOptional() @IsInt() answersPerDeepPass?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() nightlyHourIst?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() driftWeekday?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() digestWeekday?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() digestHourIst?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() recheckDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() paused?: boolean;
  @ApiPropertyOptional({ minimum: 0, maximum: 0.5 })
  @IsOptional()
  @IsNumber()
  targetResearchShare?: number;
  /** Run kind → `be` or `ai` (LangGraph port). Off (`be`) unless set. */
  @ApiPropertyOptional() @IsOptional() @IsObject() engines?: Record<
    string,
    string
  >;
}

/** Target organisations (chunk 12). Unknown filter values are ignored, never refused. */
export class StrategyTargetsQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  orgType?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  region?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  sizeBand?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  trainsCounsellors?: string;
  @ApiPropertyOptional({ enum: ['yes', 'no'] })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  researched?: string;
  @ApiPropertyOptional({ enum: ['true'] })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  inFocus?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional({ enum: ['fit', 'name'] })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  sort?: string;
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;
  @ApiPropertyOptional({ default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  pageSize?: number;
}

export class StrategyTargetImportDto {
  @ApiPropertyOptional({ description: '"true" to preview without saving.' })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  dryRun?: string;
}

export class StrategyTargetFocusDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'orgType, region and trainsCounsellors; null clears the focus.',
  })
  @IsOptional()
  @IsObject()
  focus?: Record<string, string> | null;
}

export class StrategyRunsQueryDto {
  @ApiPropertyOptional({ default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

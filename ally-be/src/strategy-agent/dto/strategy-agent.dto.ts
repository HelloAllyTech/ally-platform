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

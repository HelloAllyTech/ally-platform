import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { METRIC_LIMITS } from '../shelf/metrics.rules';
import type { ShelfEdit } from '../shelf/one-page.rules';
import { SHELF } from '../shelf/shelf.constants';

export class ProductHubMetricDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(METRIC_LIMITS.NAME_MAX)
  name?: string;

  @ApiPropertyOptional({ description: 'For example %, minutes or people' })
  @IsOptional()
  @IsString()
  @MaxLength(METRIC_LIMITS.UNIT_MAX)
  unit?: string;

  @ApiPropertyOptional({
    enum: ['up', 'down'],
    description: 'Which way is better',
  })
  @IsOptional()
  @IsIn(['up', 'down'])
  direction?: 'up' | 'down';

  @ApiPropertyOptional({
    description: 'What it counts and where the number comes from',
  })
  @IsOptional()
  @IsString()
  @MaxLength(METRIC_LIMITS.HOW_MAX)
  how?: string;

  @ApiPropertyOptional({ description: 'The Strategy statement it measures' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  goalId?: string | null;
}

export class ProductHubMetricValueDto {
  @ApiProperty()
  @IsNumber()
  value!: number;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD; today when left out' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  measuredOn?: string;
}

export class ProductHubNewMetricDto extends ProductHubMetricDto {
  @ApiPropertyOptional({ description: 'Its value today, when it is known' })
  @IsOptional()
  @IsNumber()
  value?: number;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD; today when left out' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  measuredOn?: string;
}

/** Only what is sent changes. Every field is read and checked again in one-page.rules.ts. */
export class ProductHubShelfEditDto implements ShelfEdit {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  bet?: ShelfEdit['bet'];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  objection?: ShelfEdit['objection'];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  effort?: ShelfEdit['effort'];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  check?: ShelfEdit['check'];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  sees?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  userStories?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  existing?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  notIncluded?: string[];
}

export class ProductHubShelfQuestionDto {
  @ApiProperty()
  @IsString()
  @MaxLength(SHELF.COMMENT_MAX)
  question!: string;
}

/** 12-29: the writer's changes to their own page. None: it is written again from the interview. */
export class ProductHubIdeaPageDto {
  @ApiPropertyOptional({ type: ProductHubShelfEditDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductHubShelfEditDto)
  edit?: ProductHubShelfEditDto;
}

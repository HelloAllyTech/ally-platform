import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  HANDBOOK_ABOUT_MAX,
  HANDBOOK_CAP_MAX_USD,
  HANDBOOK_CAP_MIN_USD,
  HANDBOOK_TAGLINE_MAX,
  HANDBOOK_VOICES,
  HandbookVoice,
} from '../constants/handbook-generation.constants';

export class RunUpdateDto {
  @ApiProperty({ description: 'The previewed run to start' })
  @IsUUID()
  runId!: string;

  @ApiProperty({
    description:
      'Spending limit in USD. The run stops cleanly at a chapter boundary when reached.',
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(HANDBOOK_CAP_MIN_USD)
  @Max(HANDBOOK_CAP_MAX_USD)
  capUsd!: number;
}

export class ResumeRunDto {
  @ApiPropertyOptional({ description: 'A new, higher spending limit in USD' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(HANDBOOK_CAP_MIN_USD)
  @Max(HANDBOOK_CAP_MAX_USD)
  capUsd?: number;
}

export class VisibilityDto {
  @ApiProperty({ enum: ['hidden', 'live'] })
  @IsIn(['hidden', 'live'])
  visibility!: 'hidden' | 'live';
}

export class GradeOverrideDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  revision!: number;

  @ApiProperty({ enum: ['small', 'meaningful', 'major'] })
  @IsIn(['small', 'meaningful', 'major'])
  grade!: 'small' | 'meaningful' | 'major';
}

export class UpdateHandbookSettingsDto {
  @ApiPropertyOptional({ enum: HANDBOOK_VOICES })
  @IsOptional()
  @IsIn(HANDBOOK_VOICES as unknown as string[])
  voice?: HandbookVoice;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(HANDBOOK_TAGLINE_MAX)
  tagline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(HANDBOOK_ABOUT_MAX)
  aboutText?: string;

  @ApiPropertyOptional({ description: 'Days a new chapter shows as New' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  newWindowDays?: number;

  @ApiPropertyOptional({
    description: 'Ready documents before the Overview suggests an update',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  nudgeAfterDocuments?: number;

  @ApiPropertyOptional({
    description: 'Default spending limit (USD) for an update',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(HANDBOOK_CAP_MIN_USD)
  @Max(HANDBOOK_CAP_MAX_USD)
  defaultCapUsd?: number;
}

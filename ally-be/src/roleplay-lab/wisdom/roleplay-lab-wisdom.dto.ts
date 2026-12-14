import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { RATING_REASONS, WISDOM_LIMITS } from './wisdom';

/** PUT /v1/roleplay-lab/runs/:ref/lines/:seq/rating */
export class RateLineDto {
  @ApiProperty({ enum: ['real', 'not_real'] })
  @IsIn(['real', 'not_real'])
  verdict!: 'real' | 'not_real';

  @ApiPropertyOptional({ enum: RATING_REASONS, description: 'Why not real' })
  @IsOptional()
  @IsIn([...RATING_REASONS])
  reason?: string;

  @ApiPropertyOptional({ maxLength: WISDOM_LIMITS.NOTE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(WISDOM_LIMITS.NOTE_MAX)
  note?: string;
}

/** PUT /v1/roleplay-lab/runs/:ref/turns/:seq/labels */
export class LabelTurnDto {
  @ApiProperty({ example: ['MS-02.U2'], description: '[] means none' })
  @IsArray()
  @IsString({ each: true })
  @MaxLength(20, { each: true })
  behaviours!: string[];

  @ApiPropertyOptional({ maxLength: WISDOM_LIMITS.NOTE_MAX })
  @IsOptional()
  @IsString()
  @MaxLength(WISDOM_LIMITS.NOTE_MAX)
  note?: string;
}

/** GET /v1/roleplay-lab/wisdom/golden-lines */
export class GoldenLinesQueryDto {
  @IsOptional() @IsString() @MaxLength(16) code?: string;
  @IsOptional() @IsString() @MaxLength(16) ingredient?: string;
  @IsOptional() @IsString() @MaxLength(40) feeling?: string;
  @IsOptional() @IsString() @MaxLength(60) stage?: string;
  @IsOptional() @IsString() @MaxLength(40) landed?: string;
  @IsOptional() @IsString() @MaxLength(20) behaviour?: string;
  @IsOptional() @IsString() @MaxLength(200) text?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(WISDOM_LIMITS.FIND_MAX)
  limit?: number;
}

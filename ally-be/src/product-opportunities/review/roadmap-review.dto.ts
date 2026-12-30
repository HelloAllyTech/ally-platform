import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

export const REVIEW_REASON_MAX = 300;

export class RoadmapReviewDto {
  @ApiProperty({ enum: ['accept', 'decline', 'reopen'] })
  @IsIn(['accept', 'decline', 'reopen'])
  decision!: 'accept' | 'decline' | 'reopen';

  @ApiPropertyOptional({ description: 'accept only: assign this lead too' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  leadUserId?: number;

  @ApiPropertyOptional({
    maxLength: REVIEW_REASON_MAX,
    description: 'decline only, required; the author alone sees it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(REVIEW_REASON_MAX)
  reason?: string;
}

export class RoadmapBatchReviewItemDto extends RoadmapReviewDto {
  @ApiProperty()
  @IsString()
  @MaxLength(64)
  code!: string;
}

export class RoadmapBatchReviewDto {
  @ApiProperty({ type: [RoadmapBatchReviewItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => RoadmapBatchReviewItemDto)
  items!: RoadmapBatchReviewItemDto[];
}

export class RoadmapReviewUndoDto {
  @ApiProperty()
  @IsString()
  @MaxLength(8000)
  undoToken!: string;
}

export class RoadmapLeadDto {
  @ApiProperty({ enum: ['assign', 'handBack'] })
  @IsIn(['assign', 'handBack'])
  action!: 'assign' | 'handBack';

  @ApiPropertyOptional({ description: 'assign only' })
  @ValidateIf((dto) => dto.action === 'assign')
  @Type(() => Number)
  @IsInt()
  leadUserId?: number;

  @ApiPropertyOptional({ maxLength: 500, description: 'handBack only' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

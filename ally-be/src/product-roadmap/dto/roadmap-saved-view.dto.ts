import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ROADMAP_LIMITS } from 'src/product-opportunities/constants/product-roadmap.constants';
import { RoadmapSavedViewState } from '../type/roadmap-saved-view.type';

export class CreateSavedViewDto {
  @ApiProperty({ maxLength: ROADMAP_LIMITS.SAVED_VIEW_NAME_MAX })
  @IsString()
  @MinLength(1)
  @MaxLength(ROADMAP_LIMITS.SAVED_VIEW_NAME_MAX)
  name!: string;

  @ApiProperty({
    description: 'Filter/sort snapshot. Goal and owner entries are NAMES.',
  })
  @IsObject()
  state!: RoadmapSavedViewState;
}

/**
 * `pinned` is deliberately ABSENT, so a view's owner cannot pin their own view for everyone by
 * PATCHing this field. (Pinning had its own manage-gated route on the old Product Roadmap; it
 * was retired with that page, and views pinned then stay pinned.) The service also rejects the
 * field explicitly if a client sends it.
 */
export class UpdateSavedViewDto {
  @ApiPropertyOptional({ maxLength: ROADMAP_LIMITS.SAVED_VIEW_NAME_MAX })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(ROADMAP_LIMITS.SAVED_VIEW_NAME_MAX)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  state?: RoadmapSavedViewState;
}

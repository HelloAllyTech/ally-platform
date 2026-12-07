import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, ValidateIf } from 'class-validator';
import {
  OLD_ROADMAP_LANDINGS,
  OldRoadmapLanding,
} from '../old-roadmap/old-roadmap.constants';

/** The owner's review of one old item in a dry run. Send only what changes. */
export class ProductHubOldRoadmapReviewDto {
  @ApiPropertyOptional({
    enum: OLD_ROADMAP_LANDINGS,
    nullable: true,
    description:
      'Where it lands instead of what the rules picked. null goes back to the rules.',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(OLD_ROADMAP_LANDINGS as unknown as string[])
  landsAs?: OldRoadmapLanding | null;

  @ApiPropertyOptional({ description: 'Leave this item out of the move.' })
  @IsOptional()
  @IsBoolean()
  leftOut?: boolean;

  @ApiPropertyOptional({
    description: 'The owner checked it and it looks right.',
  })
  @IsOptional()
  @IsBoolean()
  looksRight?: boolean;
}

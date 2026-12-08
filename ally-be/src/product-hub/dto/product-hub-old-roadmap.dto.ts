import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, ValidateIf } from 'class-validator';
import {
  LEGACY_NOTE_LANDING,
  OLD_ROADMAP_LANDINGS,
  OldRoadmapLanding,
} from '../old-roadmap/old-roadmap.constants';

/** The owner's review of one old item in a dry run. Send only what changes. */
export class ProductHubOldRoadmapReviewDto {
  @ApiPropertyOptional({
    enum: OLD_ROADMAP_LANDINGS,
    nullable: true,
    description:
      'Where it lands instead of what the rules picked. null goes back to the rules. `note` (before HP10) is still accepted and stored as a Closed or Not started idea by its landing reason.',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn([...OLD_ROADMAP_LANDINGS, LEGACY_NOTE_LANDING])
  landsAs?: OldRoadmapLanding | typeof LEGACY_NOTE_LANDING | null;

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

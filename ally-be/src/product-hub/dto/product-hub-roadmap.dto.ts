import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { RoadmapOpportunityEffort } from 'src/product-roadmap/enum/roadmap-opportunity.enum';
import { OPPORTUNITY_LIMITS } from '../opportunities/opportunities.constants';

/** Request shapes only; the rules live in opportunities.rules.ts and OpportunitiesService. */
export class ProductHubChooseLeaderDto {
  @ApiProperty({ description: 'Who leads the Opportunity (a user id)' })
  @IsInt()
  @Min(1)
  leaderUserId!: number;
}

// ── Chunk 10d: a Hub-born Opportunity's details, stage, leader and comments ──────

export class ProductHubOpportunityPatchDto {
  @ApiPropertyOptional({ description: 'A new title' })
  @IsOptional()
  @IsString()
  @MaxLength(OPPORTUNITY_LIMITS.TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({
    description: 'A product goal id, or null to clear it',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  goalId?: string | null;

  @ApiPropertyOptional({
    description: "'YYYY-MM', or null when unscheduled",
    nullable: true,
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  plannedMonth?: string | null;

  @ApiPropertyOptional({
    description: 'S to XXL, lowercase, or null',
    nullable: true,
    enum: RoadmapOpportunityEffort,
  })
  @IsOptional()
  @IsIn(Object.values(RoadmapOpportunityEffort))
  size?: string | null;
}

export class ProductHubOpportunityStageDto {
  @ApiProperty({ enum: ['to_build', 'building'] })
  @IsIn(['to_build', 'building'])
  stage!: 'to_build' | 'building';
}

export class ProductHubNotPursuingDto {
  @ApiProperty({ description: 'Why it is not being pursued (required)' })
  @IsString()
  @MaxLength(OPPORTUNITY_LIMITS.REASON_MAX)
  reason!: string;
}

export class ProductHubHandOverDto {
  @ApiProperty({ description: 'Who takes it over (a user id)' })
  @IsInt()
  @Min(1)
  toUserId!: number;
}

export class ProductHubCommentDto {
  @ApiProperty({ description: 'The comment' })
  @IsString()
  @MaxLength(OPPORTUNITY_LIMITS.COMMENT_MAX)
  body!: string;

  @ApiPropertyOptional({ description: 'People @mentioned', type: [Number] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(OPPORTUNITY_LIMITS.MENTIONS_MAX)
  @IsInt({ each: true })
  mentionUserIds?: number[];
}

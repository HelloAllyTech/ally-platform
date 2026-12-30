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
  ValidateIf,
} from 'class-validator';
import { RoadmapOpportunityEffort } from 'src/product-opportunities/enum/roadmap-opportunity.enum';
import { OPPORTUNITY_LIMITS } from '../opportunities/opportunities.constants';
import {
  OUTCOME_LIMITS,
  STOP_REASONS,
  type StopReason,
} from '../outcomes/outcomes.constants';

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

export class ProductHubOrderDto {
  @ApiProperty({
    description: 'Its place, 1 is first; null hands it back to the agent',
    nullable: true,
  })
  @ValidateIf((_o, v) => v !== null)
  @IsInt()
  @Min(1)
  position!: number | null;
}

export class ProductHubOpportunityStageDto {
  @ApiProperty({ enum: ['to_build', 'accepted', 'building'] })
  @IsIn(['to_build', 'accepted', 'building'])
  stage!: 'to_build' | 'accepted' | 'building';
}

export class ProductHubNotPursuingDto {
  @ApiProperty({ description: 'Why it is not being pursued (required)' })
  @IsString()
  @MaxLength(OPPORTUNITY_LIMITS.REASON_MAX)
  reason!: string;

  @ApiPropertyOptional({
    description: 'Why work stopped, from the list (an older admin sends none)',
    enum: STOP_REASONS,
  })
  @IsOptional()
  @IsIn(STOP_REASONS)
  stopReason?: StopReason;
}

export class ProductHubArchiveDto {
  @ApiPropertyOptional({
    description: 'Why work stopped, from the list (an older admin sends none)',
    enum: STOP_REASONS,
  })
  @IsOptional()
  @IsIn(STOP_REASONS)
  stopReason?: StopReason;

  @ApiPropertyOptional({ description: 'A note on why (optional)' })
  @IsOptional()
  @IsString()
  @MaxLength(OUTCOME_LIMITS.NOTE_MAX)
  note?: string;
}

export class ProductHubSendToBuilderDto {
  @ApiProperty({
    type: [String],
    required: false,
    description:
      "Ignored since 12-15: Builder's own plan picks the repos. Kept so an older admin still sends.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  repos?: string[];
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

/** Chunk 10p (12-10): one section of the PRD, edited by a person as Markdown. */
export class ProductHubPrdSectionEditDto {
  @ApiProperty({ description: "The section's body, as Markdown" })
  @IsString()
  @MaxLength(8000)
  markdown!: string;

  @ApiPropertyOptional({ description: 'One line on what changed (optional)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  summary?: string;

  @ApiProperty({ description: 'The version the edit was made from' })
  @IsInt()
  @Min(1)
  baseVersion!: number;
}

/** Take the Hub's new text for an edited section, or keep the person's edit. */
export class ProductHubPrdSectionReviewDto {
  @ApiProperty({ enum: ['hub', 'mine'] })
  @IsIn(['hub', 'mine'])
  choice!: 'hub' | 'mine';

  @ApiProperty({ description: 'The version the choice was made on' })
  @IsInt()
  @Min(1)
  baseVersion!: number;
}

/** Revamp R6: a note in a draft PRD's margin. */
export class ProductHubDraftNoteDto {
  @ApiProperty({
    description: "'hub' asks the Hub; 'comment' is for people",
    enum: ['hub', 'comment'],
  })
  @IsIn(['hub', 'comment'])
  kind!: 'hub' | 'comment';

  @ApiProperty({ description: 'The question or comment' })
  @IsString()
  @MaxLength(4000)
  body!: string;

  @ApiPropertyOptional({ description: 'The selected text it is about' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  quote?: string;

  @ApiPropertyOptional({ description: 'The section (piece) the text sits in' })
  @IsOptional()
  @IsUUID()
  pieceId?: string;
}

export class ProductHubOpportunityChatDto {
  @ApiProperty({ description: 'What the person writes in the chat' })
  @IsString()
  @MaxLength(4000)
  body!: string;
}

export class ProductHubDraftReplyDto {
  @ApiProperty({ description: 'The reply' })
  @IsString()
  @MaxLength(4000)
  body!: string;
}

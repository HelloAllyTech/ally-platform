import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import {
  OWNER_DECISION_ASSIGNEES,
  OWNER_DECISION_LIMITS,
  OWNER_REJECT_REASONS,
  type OwnerRejectReason,
} from '../owner-decisions/owner-decisions.constants';

import { SHELF } from '../shelf/shelf.constants';

export class ProductHubOwnerAcceptDto {
  @ApiProperty({
    enum: OWNER_DECISION_ASSIGNEES,
    description: 'Who builds it: a person, or Builder',
  })
  @IsIn(OWNER_DECISION_ASSIGNEES as unknown as string[])
  assignee!: 'person' | 'builder';

  @ApiPropertyOptional({ description: 'The person, when assignee is person' })
  @IsOptional()
  @IsInt()
  @Min(1)
  assigneeUserId?: number;

  @ApiPropertyOptional({
    description:
      'Approve only these parts of a Hub agent PRD, by their place in its list; the rest is written down as left out',
    type: [Number],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(0, { each: true })
  keep?: number[];

  @ApiPropertyOptional({
    description:
      "The PRD's `version` as you read it; refused if someone changed it since",
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  version?: string;
}

export class ProductHubOwnerSendBackDto {
  @ApiProperty({ description: 'What to change' })
  @IsString()
  @MaxLength(SHELF.COMMENT_MAX)
  comment!: string;
}

export class ProductHubOwnerRejectDto {
  @ApiPropertyOptional({
    enum: OWNER_REJECT_REASONS.map((r) => r.key),
    description: 'A quick reason; without one, or with `other`, say why',
  })
  @IsOptional()
  @IsIn(OWNER_REJECT_REASONS.map((r) => r.key))
  reason?: OwnerRejectReason;

  @ApiPropertyOptional({
    description: 'Why, for the creator (and the Hub agent)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(OWNER_DECISION_LIMITS.FEEDBACK_MAX)
  feedback?: string;
}

export class ProductHubOwnerNotNowDto {
  @ApiProperty({ description: 'True puts it off, false brings it back' })
  @IsBoolean()
  on!: boolean;
}

export class ProductHubDraftChangeDto {
  @ApiProperty({ description: 'The change, in the person’s own words' })
  @IsString()
  @MaxLength(4000)
  body!: string;
}

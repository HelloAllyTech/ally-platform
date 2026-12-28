import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

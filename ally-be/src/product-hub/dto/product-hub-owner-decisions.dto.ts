import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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
  @ApiProperty({ description: 'Why, for the creator (and the weekly agent)' })
  @IsString()
  @MaxLength(OWNER_DECISION_LIMITS.FEEDBACK_MAX)
  feedback!: string;
}

export class ProductHubDraftChangeDto {
  @ApiProperty({ description: 'The change, in the person’s own words' })
  @IsString()
  @MaxLength(4000)
  body!: string;
}

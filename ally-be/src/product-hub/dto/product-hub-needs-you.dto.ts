import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PASS_LIMITS } from '../needs-you/needs-you.constants';
import { BET_DECISION_LIMITS } from '../interview/interview.constants';

/** Request shapes only; the rules live in needs-you.rules.ts and NeedsYouService. */
export class ProductHubPassDto {
  @ApiProperty({ description: 'Who to pass the question to (a user id)' })
  @IsInt()
  @Min(1)
  toUserId!: number;

  @ApiPropertyOptional({
    description: 'Why them, or what to look at (optional)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PASS_LIMITS.NOTE_MAX)
  note?: string;
}

export class ProductHubSendBackDto {
  @ApiPropertyOptional({ description: 'Why it goes back (optional)' })
  @IsOptional()
  @IsString()
  @MaxLength(PASS_LIMITS.REASON_MAX)
  reason?: string;
}

export class ProductHubBetDecisionDto {
  @ApiPropertyOptional({
    description: 'Why, in a few words (shown to the idea owner on a decline)',
    maxLength: BET_DECISION_LIMITS.NOTE_MAX,
  })
  @IsOptional()
  @IsString()
  @MaxLength(BET_DECISION_LIMITS.NOTE_MAX)
  note?: string;
}

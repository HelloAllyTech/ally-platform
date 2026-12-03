import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Ally admin: add credits to a builder (by user or account), or adjust them. */
export class GrantCreditsDto {
  @ApiPropertyOptional({
    description: 'The builder; their account is created if needed',
  })
  @IsOptional()
  @IsInt()
  userId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  accountId?: string;

  @ApiPropertyOptional({
    example: 'asha@example.org',
    description:
      'The person, by the email they sign in with, when they have no account yet (none until they build a chatbot); it is created',
  })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  email?: string;

  @ApiProperty({
    example: 20,
    description: 'Dollars; negative only for an adjustment',
  })
  @IsNumber()
  amountUsd!: number;

  @ApiProperty({ enum: ['grant', 'adjustment'] })
  @IsIn(['grant', 'adjustment'])
  kind!: 'grant' | 'adjustment';

  // FX2 M14: checked by the ledger (`requireNote`), so a missing note says "Add a note saying
  // why." rather than the length rule.
  @ApiProperty({ example: 'Pilot credits' })
  @IsOptional()
  @IsString()
  note!: string;

  @ApiPropertyOptional({
    example: 'Credits for your pilot',
    description:
      'FX2 M8: the reason the builder sees. Ally\'s own `note` is never shown to them; without this they see "Added by Ally".',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  ownerNote?: string;
}

/** Ally admin: move a chatbot's budget to another account. */
export class TransferBudgetDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  toUserId?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  toAccountId?: string;
}

/** Ally admin: the cutover grant (dry run first). */
export class CreditsCutoverDto {
  @ApiProperty({ default: true })
  @IsBoolean()
  dryRun!: boolean;
}

/** Builder: what to set aside for a chatbot's customers. */
export class SetBudgetDto {
  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0)
  setAsideUsd!: number;
}

export class TopUpBudgetDto {
  @ApiProperty({ example: 2 })
  @IsNumber()
  @Min(0.01)
  amountUsd!: number;
}

/** Builder: per-user dollar limits on a chatbot; null or absent = no limit. */
export class UserLimitsDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  dailyUsd?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weeklyUsd?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsNumber()
  @Min(0)
  monthlyUsd?: number | null;
}

/** FX2 D3: a note, for suspend, resume and stopping a renewal. */
export class NoteOnlyDto {
  @ApiProperty({ example: 'Paused while the pilot is reviewed' })
  @IsString()
  @MaxLength(1000)
  note!: string;
}

/** FX2 D3: reverse a grant's unused part. */
export class ReverseGrantDto extends NoteOnlyDto {
  @ApiPropertyOptional({ description: 'The reason the builder sees, if any' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  ownerNote?: string;
}

/** FX2 D3: a monthly renewal of the free balance. */
export class RenewalDto extends NoteOnlyDto {
  @ApiProperty({
    example: 20,
    description: 'Dollars: top the free balance back up to this',
  })
  @IsNumber()
  topUpToUsd!: number;

  @ApiProperty({
    example: 1,
    description: '1-31; shorter months renew on their last day',
  })
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth!: number;
}

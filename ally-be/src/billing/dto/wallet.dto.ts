import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  ValidateIf,
} from 'class-validator';

/** MESH2: one account limit; null clears it. */
export class SetAccountLimitDto {
  @ApiProperty({ enum: ['month', 'quarter'] })
  @IsIn(['month', 'quarter'])
  period!: 'month' | 'quarter';

  @ApiProperty({ example: 50, nullable: true })
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  usd!: number | null;

  @ApiPropertyOptional({
    description:
      'FX17 A4: the builder saw that this limit is at or below what is already spent, and said yes',
  })
  @IsOptional()
  @IsBoolean()
  acceptBelowSpend?: boolean;
}

/** MESH2: a bot's limits; a field left out stays, null clears it. */
export class SetBotLimitsDto {
  @ApiPropertyOptional({ example: 20, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  monthUsd?: number | null;

  @ApiPropertyOptional({ example: 0.5, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber()
  conversationUsd?: number | null;

  @ApiPropertyOptional({
    description:
      'FX17 A4: the builder saw that the monthly limit is at or below this month’s spend, and said yes',
  })
  @IsOptional()
  @IsBoolean()
  acceptBelowSpend?: boolean;
}

/** MESH2: a bot's privacy level and model choice. */
export class SetAiSettingsDto {
  @ApiPropertyOptional({ enum: ['strict', 'standard', 'open'] })
  @IsOptional()
  @IsIn(['strict', 'standard', 'open'])
  privacyLevel?: 'strict' | 'standard' | 'open';

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  acceptOpenWarning?: boolean;

  @ApiPropertyOptional({
    example: { mode: 'own', groups: { answering: 'openai/gpt-5.4-mini' } },
  })
  @IsOptional()
  @IsObject()
  modelChoice?: {
    mode: 'standard' | 'own';
    groups?: Record<string, string | null>;
  };
}

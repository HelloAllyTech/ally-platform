import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { DECISION_CARD_LIMITS } from '../decision-cards/decision-cards.rules';

/** An answer, shaped by the card's format (the service checks it against the card). */
export class ProductHubDecisionAnswerDto {
  @ApiPropertyOptional({
    description: 'The key of the option chosen (single choice)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(DECISION_CARD_LIMITS.key.max)
  optionKey?: string;

  @ApiPropertyOptional({ description: 'Pick several: the keys chosen' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  optionKeys?: string[];

  @ApiPropertyOptional({ description: 'Rank: every key, best first' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  order?: string[];

  @ApiPropertyOptional({ description: 'Scale: the value chosen' })
  @IsOptional()
  @IsNumber()
  value?: number;

  @ApiPropertyOptional({
    description: 'Allocate: points by key, adding up to 100',
  })
  @IsOptional()
  @IsObject()
  allocation?: Record<string, number>;

  @ApiPropertyOptional({
    description:
      'A note with the choice, or the whole answer when the card allows free text',
  })
  @IsOptional()
  @IsString()
  @MaxLength(DECISION_CARD_LIMITS.freeText.max)
  text?: string;

  @ApiPropertyOptional({ description: '"Not sure", when the card allows it' })
  @IsOptional()
  @IsBoolean()
  notSure?: boolean;

  @ApiPropertyOptional({ description: 'How sure, 0 to 1' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence?: number;
}

/** What a machine (Agents v2, any agent) sends to post a card; the service checks every rule. */
export class AgentDecisionCardDto {
  @ApiPropertyOptional({
    description:
      'agents_v2 (default), pm_agent, bug_hunter, hub_agent or other',
  })
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({
    description: 'Your own id for this card; posting it twice is safe',
  })
  @IsString()
  @MaxLength(DECISION_CARD_LIMITS.externalRef.max)
  externalRef!: string;

  @ApiPropertyOptional({
    description: 'The user id of the product owner who decides',
  })
  @IsNumber()
  recipientUserId!: number;

  @IsString()
  title!: string;

  @IsOptional()
  @IsString()
  context?: string;

  @IsOptional()
  @IsString()
  format?: string;

  @IsOptional()
  @IsObject()
  formatConfig?: Record<string, unknown>;

  @IsArray()
  options!: Array<Record<string, unknown>>;

  @IsOptional()
  @IsString()
  recommendedReason?: string;

  @IsArray()
  sources!: Array<Record<string, unknown>>;

  @IsOptional()
  @IsBoolean()
  allowFreeText?: boolean;

  @IsOptional()
  @IsBoolean()
  allowNotSure?: boolean;

  @IsOptional()
  @IsString()
  priority?: string;
}

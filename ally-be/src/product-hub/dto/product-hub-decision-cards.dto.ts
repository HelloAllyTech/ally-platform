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

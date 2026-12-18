import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { DECISION_CARD_LIMITS } from '../decision-cards/decision-cards.rules';

export class ProductHubDecisionAnswerDto {
  @ApiPropertyOptional({ description: 'The key of the option chosen' })
  @IsOptional()
  @IsString()
  @MaxLength(DECISION_CARD_LIMITS.key.max)
  optionKey?: string;

  @ApiPropertyOptional({
    description:
      'A note with the option, or the whole answer when the card allows free text',
  })
  @IsOptional()
  @IsString()
  @MaxLength(DECISION_CARD_LIMITS.freeText.max)
  text?: string;
}

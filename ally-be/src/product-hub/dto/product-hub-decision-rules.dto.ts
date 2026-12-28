import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PRODUCT_HUB_LIMITS } from '../constants/product-hub.constants';
import { DEFINITION_LIMITS } from '../decision-rules/definitions.rules';
import { HUB_AGENT_BOUNDS } from '../generator/generator.constants';

/** One check on Settings › Opportunities. */
export class ProductHubDecisionCheckDto {
  @ApiPropertyOptional({ description: 'Keep it to carry a check over' })
  @IsOptional()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.KEY_MAX)
  key?: string | null;

  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.LABEL_MAX)
  label!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.CHECK_MAX)
  check!: string;

  @ApiPropertyOptional({
    description: 'Manual checks only',
    enum: ['person', 'agent'],
  })
  @IsOptional()
  @IsIn(['person', 'agent'])
  who?: 'person' | 'agent';

  @ApiProperty()
  @IsBoolean()
  required!: boolean;

  @ApiPropertyOptional({ description: 'The role that answers this check only' })
  @IsOptional()
  @IsUUID()
  askRoleId?: string | null;

  @ApiPropertyOptional({
    description: 'The person who answers this check only',
  })
  @IsOptional()
  @IsInt()
  askUserId?: number | null;
}

class ProductHubQuestionBoundsDto {
  @ApiProperty()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionsMin[0])
  @Max(HUB_AGENT_BOUNDS.questionsMin[1])
  min!: number;

  @ApiProperty()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.questionsMax[0])
  @Max(HUB_AGENT_BOUNDS.questionsMax[1])
  max!: number;
}

export class ProductHubDecisionLimitsDto {
  @ApiProperty()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.evidenceMinSignals[0])
  @Max(HUB_AGENT_BOUNDS.evidenceMinSignals[1])
  evidenceMinSignals!: number;

  @ApiProperty()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.evidenceMinPersonNotes[0])
  @Max(HUB_AGENT_BOUNDS.evidenceMinPersonNotes[1])
  evidenceMinPersonNotes!: number;

  @ApiProperty()
  @IsInt()
  @Min(HUB_AGENT_BOUNDS.queueMax[0])
  @Max(HUB_AGENT_BOUNDS.queueMax[1])
  queueMax!: number;

  @ApiProperty()
  @IsBoolean()
  candidateCards!: boolean;
}

class HubWordMeaningDto {
  @ApiProperty()
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  is!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  isNot!: string;
}

/** The Hub's five words, always these. */
class HubWordsDto {
  @ApiProperty({ type: HubWordMeaningDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordMeaningDto)
  note!: HubWordMeaningDto;

  @ApiProperty({ type: HubWordMeaningDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordMeaningDto)
  theme!: HubWordMeaningDto;

  @ApiProperty({ type: HubWordMeaningDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordMeaningDto)
  idea!: HubWordMeaningDto;

  @ApiProperty({ type: HubWordMeaningDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordMeaningDto)
  opportunity!: HubWordMeaningDto;

  @ApiProperty({ type: HubWordMeaningDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordMeaningDto)
  bug!: HubWordMeaningDto;
}

class HubExampleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  text!: string;

  @ApiProperty()
  @IsBoolean()
  good!: boolean;

  @ApiProperty({ description: 'Why it is good, or not' })
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  why!: string;
}

export class ProductHubDefinitionsDto {
  @ApiProperty({ type: HubWordsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => HubWordsDto)
  words!: HubWordsDto;

  @ApiProperty({ type: [String], description: 'Most important first' })
  @IsArray()
  @ArrayMaxSize(DEFINITION_LIMITS.POINTS_MAX)
  @IsString({ each: true })
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX, { each: true })
  good!: string[];

  @ApiProperty()
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  tooBig!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(DEFINITION_LIMITS.TEXT_MAX)
  tooSmall!: string;

  @ApiProperty({ type: [HubExampleDto] })
  @IsArray()
  @ArrayMaxSize(DEFINITION_LIMITS.EXAMPLES_MAX)
  @ValidateNested({ each: true })
  @Type(() => HubExampleDto)
  examples!: HubExampleDto[];
}

export class ProductHubDecisionRulesDto {
  @ApiProperty({ description: 'The version you started editing from' })
  @IsInt()
  @Min(1)
  baseVersion!: number;

  @ApiProperty({ type: [ProductHubDecisionCheckDto] })
  @IsArray()
  @ArrayMaxSize(PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX)
  @ValidateNested({ each: true })
  @Type(() => ProductHubDecisionCheckDto)
  manual!: ProductHubDecisionCheckDto[];

  @ApiProperty({ type: [ProductHubDecisionCheckDto] })
  @IsArray()
  @ArrayMaxSize(PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX)
  @ValidateNested({ each: true })
  @Type(() => ProductHubDecisionCheckDto)
  notes!: ProductHubDecisionCheckDto[];

  @ApiPropertyOptional({
    type: ProductHubDecisionLimitsDto,
    description: 'Set on the Agent tab now; left out, they stay as they are',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductHubDecisionLimitsDto)
  limits?: ProductHubDecisionLimitsDto;

  @ApiPropertyOptional({ type: ProductHubQuestionBoundsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductHubQuestionBoundsDto)
  questions?: ProductHubQuestionBoundsDto;

  @ApiPropertyOptional({
    type: ProductHubDefinitionsDto,
    description: 'What the words mean; left out, they stay as they are',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductHubDefinitionsDto)
  definitions?: ProductHubDefinitionsDto;
}

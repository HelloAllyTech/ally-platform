import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PRODUCT_HUB_LIMITS } from '../constants/product-hub.constants';
import { HUB_AGENT_BOUNDS } from '../generator/generator.constants';

/** One check on Settings › How things get decided (12-23). */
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

  @ApiProperty({ type: ProductHubDecisionLimitsDto })
  @ValidateNested()
  @Type(() => ProductHubDecisionLimitsDto)
  limits!: ProductHubDecisionLimitsDto;
}

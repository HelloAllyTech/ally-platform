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
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PRODUCT_HUB_AGENTS,
  PRODUCT_HUB_ANSWERERS,
  PRODUCT_HUB_DECISION_ROLES,
  PRODUCT_HUB_EVIDENCE_RULES,
  PRODUCT_HUB_HOLDER_KINDS,
  PRODUCT_HUB_LIMITS,
  PRODUCT_HUB_REQUIREMENTS,
  type ProductHubAgent,
  type ProductHubAnswerer,
  type ProductHubDecisionRole,
  type ProductHubEvidenceRule,
  type ProductHubHolderKind,
  type ProductHubRequirement,
} from '../constants/product-hub.constants';

/**
 * Shapes only. The rules (keys, required checks, the matrix's required piece, allowed decision
 * roles) are in service/product-hub-settings.rules.ts, so the API and later chunks share them.
 */

export class ProductHubGeneralDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'User id; null clears it',
  })
  @IsOptional()
  @IsInt()
  productOwnerUserId?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ownerAssignsLeaders?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @IsOptional()
  @IsInt()
  reminderWorkingDays?: number;

  @ApiPropertyOptional({
    description:
      'Chunk 10f: every composer message goes through the composer agent (off by default)',
  })
  @IsOptional()
  @IsBoolean()
  composerAgent?: boolean;

  @ApiPropertyOptional({
    description:
      'Chunk 10l: Home\'s front door may file a "something\'s broken" message as a bug (off by default)',
  })
  @IsOptional()
  @IsBoolean()
  composerReportsBugs?: boolean;

  @ApiPropertyOptional({
    description:
      "Chunk 10o: an interview's deep pass may search the web, at most 3 searches a run (on by default)",
  })
  @IsOptional()
  @IsBoolean()
  researchWebSearch?: boolean;

  @ApiPropertyOptional({
    type: [Number],
    description:
      '12-15: told when an Opportunity is sent to Builder, besides its leader and its idea owner',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  buildWatcherUserIds?: number[];

  @ApiPropertyOptional({
    type: [Number],
    description:
      '12-15 (HP11): the product owners who decide manual Opportunities (at least one; the first decision settles it)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsInt({ each: true })
  decisionOwnerUserIds?: number[];
}

export class ProductHubHolderDto {
  @ApiProperty({ enum: PRODUCT_HUB_HOLDER_KINDS })
  @IsIn(PRODUCT_HUB_HOLDER_KINDS)
  kind!: ProductHubHolderKind;

  @ApiPropertyOptional({ enum: PRODUCT_HUB_DECISION_ROLES })
  @IsOptional()
  @IsIn(PRODUCT_HUB_DECISION_ROLES)
  role?: ProductHubDecisionRole | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  userId?: number | null;
}

export class ProductHubDecisionDto {
  @ApiProperty({ type: ProductHubHolderDto })
  @ValidateNested()
  @Type(() => ProductHubHolderDto)
  holder!: ProductHubHolderDto;

  @ApiPropertyOptional({ type: ProductHubHolderDto, nullable: true })
  @IsOptional()
  @ValidateNested()
  @Type(() => ProductHubHolderDto)
  backup?: ProductHubHolderDto | null;
}

export class ProductHubCreateTagDto {
  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.KEY_MAX)
  key!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.NAME_MAX)
  name!: string;
}

export class ProductHubUpdateNamedDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.NAME_MAX)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

export class ProductHubPersonDto {
  @ApiProperty()
  @IsInt()
  userId!: number;

  @ApiPropertyOptional({
    type: [String],
    description: 'Product areas; empty = every area',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PRODUCT_HUB_LIMITS.AREAS_PER_PERSON_MAX)
  @IsString({ each: true })
  areas?: string[];
}

export class ProductHubTagPeopleDto {
  @ApiProperty({
    type: [ProductHubPersonDto],
    description: 'In order: the first is the default',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProductHubPersonDto)
  people!: ProductHubPersonDto[];
}

export class ProductHubCriterionDto {
  @ApiPropertyOptional({
    description: 'Keep it to carry a check over; omit for a new one',
  })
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

  @ApiProperty({ enum: PRODUCT_HUB_ANSWERERS })
  @IsIn(PRODUCT_HUB_ANSWERERS)
  answeredBy!: ProductHubAnswerer;

  @ApiPropertyOptional({ description: 'Required when answeredBy = expertise' })
  @IsOptional()
  @IsUUID()
  expertiseTagId?: string | null;

  @ApiProperty({ enum: PRODUCT_HUB_EVIDENCE_RULES })
  @IsIn(PRODUCT_HUB_EVIDENCE_RULES)
  evidenceRule!: ProductHubEvidenceRule;

  @ApiProperty()
  @IsBoolean()
  required!: boolean;
}

export class ProductHubCriteriaDto {
  @ApiProperty({ description: 'The version you started editing from' })
  @IsInt()
  @Min(0)
  baseVersion!: number;

  @ApiProperty({
    type: [ProductHubCriterionDto],
    description: 'The whole list, in order',
  })
  @IsArray()
  @ArrayMaxSize(PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX)
  @ValidateNested({ each: true })
  @Type(() => ProductHubCriterionDto)
  criteria!: ProductHubCriterionDto[];
}

export class ProductHubCreatePieceDto {
  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.KEY_MAX)
  key!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.NAME_MAX)
  name!: string;

  @ApiProperty({ enum: PRODUCT_HUB_AGENTS })
  @IsIn(PRODUCT_HUB_AGENTS)
  agent!: ProductHubAgent;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ideaOwnerAnswers?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  defaultExpertiseTagIds?: string[];

  @ApiProperty({ type: [ProductHubCriterionDto] })
  @IsArray()
  @ArrayMaxSize(PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX)
  @ValidateNested({ each: true })
  @Type(() => ProductHubCriterionDto)
  criteria!: ProductHubCriterionDto[];
}

export class ProductHubUpdatePieceDto extends ProductHubUpdateNamedDto {
  @ApiPropertyOptional({ enum: PRODUCT_HUB_AGENTS })
  @IsOptional()
  @IsIn(PRODUCT_HUB_AGENTS)
  agent?: ProductHubAgent;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  ideaOwnerAnswers?: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  defaultExpertiseTagIds?: string[];
}

export class ProductHubCellDto {
  @ApiProperty()
  @IsUUID()
  typeId!: string;

  @ApiProperty()
  @IsUUID()
  pieceId!: string;

  @ApiProperty({ enum: PRODUCT_HUB_REQUIREMENTS })
  @IsIn(PRODUCT_HUB_REQUIREMENTS)
  requirement!: ProductHubRequirement;
}

export class ProductHubMatrixDto {
  @ApiProperty({ description: 'The matrix version you started editing from' })
  @IsInt()
  @Min(0)
  baseVersion!: number;

  @ApiProperty({
    type: [ProductHubCellDto],
    description: 'Missing cells are "Not used"',
  })
  @IsArray()
  @ArrayMaxSize(2000)
  @ValidateNested({ each: true })
  @Type(() => ProductHubCellDto)
  cells!: ProductHubCellDto[];
}

export class ProductHubTypeCellDto {
  @ApiProperty()
  @IsUUID()
  pieceId!: string;

  @ApiProperty({ enum: PRODUCT_HUB_REQUIREMENTS })
  @IsIn(PRODUCT_HUB_REQUIREMENTS)
  requirement!: ProductHubRequirement;
}

export class ProductHubCreateTypeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.KEY_MAX)
  key!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(PRODUCT_HUB_LIMITS.NAME_MAX)
  name!: string;

  @ApiProperty({ description: 'The matrix version you started editing from' })
  @IsInt()
  @Min(0)
  baseMatrixVersion!: number;

  @ApiProperty({
    type: [ProductHubTypeCellDto],
    description: "The new type's pieces",
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductHubTypeCellDto)
  cells!: ProductHubTypeCellDto[];
}

/** 12-17: Settings › Models. A model id from the Language Models list; `null` or `''` clears it. */
export class ProductHubModelsDto {
  @ApiPropertyOptional({
    nullable: true,
    description:
      'Drafter: interviews, the Hub agent, the composer, capture, the PRD writer and the weekly generator',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  drafter?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Critic: grading; must differ from the drafter',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  critic?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Backup: the one retry when a model call fails',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  backup?: string | null;
}

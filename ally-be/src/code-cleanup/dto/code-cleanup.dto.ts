import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class EvidenceWindowDto {
  @ApiPropertyOptional({ description: 'Days to look back (default 90)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(400)
  days: number = 90;
}

export class EndpointEvidenceDto extends EvidenceWindowDto {
  @ApiPropertyOptional({
    description: 'List routes answered at most this many times (default 0)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxHits: number = 0;
}

export const PROPOSAL_KINDS = ['unused', 'unlaunched'] as const;
export const PROPOSAL_DECISIONS = ['remove', 'keep', 'later'] as const;
export type ProposalDecision = (typeof PROPOSAL_DECISIONS)[number];

export class ProposalLinkDto {
  @ApiProperty()
  @IsString()
  label!: string;

  @ApiProperty({ description: 'An https link' })
  @IsString()
  url!: string;
}

export class CreateProposalDto {
  @ApiProperty({
    description: 'A short name for this cleanup, e.g. old-roadmap-export',
  })
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  @MaxLength(80)
  slug!: string;

  @ApiProperty({
    enum: PROPOSAL_KINDS,
    description: 'unused: people could use it and do not. unlaunched: never on',
  })
  @IsIn(PROPOSAL_KINDS)
  kind!: (typeof PROPOSAL_KINDS)[number];

  @ApiProperty({ description: 'The question, in plain words' })
  @IsString()
  title!: string;

  @ApiProperty({
    description:
      'What it does, the evidence and since when, and what removing changes',
  })
  @IsString()
  context!: string;

  @ApiProperty({ enum: PROPOSAL_DECISIONS })
  @IsIn(PROPOSAL_DECISIONS)
  recommend!: ProposalDecision;

  @ApiProperty({ description: 'One line: why that one' })
  @IsString()
  reason!: string;

  @ApiProperty({ type: [ProposalLinkDto], description: '1 to 5 code links' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(5)
  @ValidateNested({ each: true })
  @Type(() => ProposalLinkDto)
  links!: ProposalLinkDto[];
}

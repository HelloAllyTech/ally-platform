import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  EVIDENCE_GRADES,
  EVIDENCE_KINDS,
  PIECE_LIMITS,
} from '../pieces/pieces.constants';

/** Request shapes only; the rules live in pieces.rules.ts and PieceStateService. */
export class ProductHubEvidenceDto {
  @ApiProperty({ description: "The criterion's key in the pinned version" })
  @IsString()
  @MaxLength(60)
  criterionKey!: string;

  @ApiProperty({ enum: EVIDENCE_KINDS })
  @IsIn(EVIDENCE_KINDS as unknown as string[])
  kind!: string;

  @ApiPropertyOptional({ enum: EVIDENCE_GRADES, default: 'met' })
  @IsOptional()
  @IsIn(EVIDENCE_GRADES as unknown as string[])
  grade?: string;

  @ApiPropertyOptional({
    description: 'The answer, or the quote from the source',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PIECE_LIMITS.QUOTE_MAX * 2)
  quote?: string;

  @ApiPropertyOptional({
    description: 'Where the source is: a link, a file, a document',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PIECE_LIMITS.SOURCE_REF_MAX * 2)
  sourceRef?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PIECE_LIMITS.SOURCE_LABEL_MAX * 2)
  sourceLabel?: string;

  @ApiPropertyOptional({
    description: 'An earlier Hub idea linked to this idea as evidence',
  })
  @IsOptional()
  @IsUUID()
  linkedIdeaId?: string;
}

export class ProductHubWithdrawDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(PIECE_LIMITS.REASON_MAX * 2)
  reason?: string;
}

export class ProductHubNeededDto {
  @ApiProperty({
    description: 'Whether the idea has screens, so this piece is needed',
  })
  @IsBoolean()
  needed!: boolean;
}

export class ProductHubReopenDto {
  @ApiProperty({
    type: [String],
    description: 'The checks that no longer hold',
  })
  @IsArray()
  @ArrayMaxSize(40)
  @IsString({ each: true })
  criterionKeys!: string[];

  @ApiProperty()
  @IsString()
  @MaxLength(PIECE_LIMITS.REASON_MAX * 2)
  reason!: string;
}

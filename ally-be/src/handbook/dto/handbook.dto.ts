import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  HANDBOOK_ALIAS_MAX_LENGTH,
  HANDBOOK_MAX_FILE_BYTES,
} from '../constants/handbook.constants';
import type { HandbookFileType } from '../enum/handbook.enum';

/**
 * Deliberately has no `fileName`: the original filename must never reach the server
 * (plans/book-ai §5a). The browser keeps it for display during the session only.
 */
export class PresignHandbookSourceDto {
  @ApiProperty({ enum: ['pdf', 'epub'] })
  @IsIn(['pdf', 'epub'])
  fileType!: HandbookFileType;

  @ApiProperty({ description: 'File size in bytes' })
  @IsInt()
  @Min(1)
  @Max(HANDBOOK_MAX_FILE_BYTES)
  sizeBytes!: number;
}

export class UpdateHandbookSourceDto {
  @ApiPropertyOptional({
    description:
      'Optional private code for staff. Use a code, not the real title; empty clears it.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(HANDBOOK_ALIAS_MAX_LENGTH)
  alias?: string;
}

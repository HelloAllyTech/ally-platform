import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CAPTURE_LIMITS, CAPTURE_SOURCES } from '../capture/capture.constants';

/** Request shapes only; the rules live in capture.rules.ts and the service. */
export class ProductHubCaptureDto {
  @ApiProperty({ description: 'What the person typed or said' })
  @IsString()
  @MaxLength(CAPTURE_LIMITS.WORDS_MAX * 2)
  words!: string;

  @ApiPropertyOptional({ enum: CAPTURE_SOURCES })
  @IsOptional()
  @IsIn(CAPTURE_SOURCES as unknown as string[])
  source?: string;
}

export class ProductHubIdeaEditDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(400)
  title?: string;

  @ApiPropertyOptional({
    nullable: true,
    description: 'A current type, or null',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  typeId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(400)
  area?: string | null;
}

export class ProductHubLinkDto {
  @ApiProperty({ description: 'The earlier idea this one points at' })
  @IsUUID()
  linkedId!: string;
}

export class ProductHubDictationDto {
  @ApiProperty({ description: 'Clip length in ms, as recorded (max 120000)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durationMs!: number;
}

/** Chunk 10f: the first reply in a Not started note's chat ("go", or anything they know). */
export class ProductHubStartFromChatDto {
  @ApiProperty({ description: 'What they replied; "go" only starts it' })
  @IsString()
  @MaxLength(4000)
  words!: string;
}

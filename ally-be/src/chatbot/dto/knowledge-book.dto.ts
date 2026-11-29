import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

/** Assistant book (K5): a passage typed by hand. */
export class AddBookChunkDto {
  @ApiProperty({ maxLength: 4000 })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;

  @ApiPropertyOptional({ description: 'One of this assistant’s own chapters' })
  @IsOptional()
  @IsUUID()
  chapterId?: string;
}

/** Assistant book (K5, K6): the new text of the passage the editor saw. */
export class EditBookChunkDto {
  @ApiProperty({ maxLength: 4000 })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  text!: string;
}

/** Assistant book (K7): search by words and meaning. */
export class BookSearchQueryDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  q!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  chapterId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  documentId?: string;

  @ApiPropertyOptional({ enum: ['indexed', 'waiting'] })
  @IsOptional()
  @IsIn(['indexed', 'waiting'])
  status?: 'indexed' | 'waiting';
}

/** The retrieval tester (P8, K8): one question. */
export class BookTryQuestionDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  question!: string;
}

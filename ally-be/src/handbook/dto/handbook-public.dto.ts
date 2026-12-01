import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { HandbookFeedbackKind } from '../enum/handbook.enum';

/**
 * A reader's note on a chapter. `chapterId` is the chapter's stable node id (the `id` of its tree
 * node), `revision` the revision the reader saw. There is deliberately no field that could carry
 * who the reader is. The raw text cap is generous only to bound the payload: the real 500-character
 * limit is applied after trimming and clean-up, in the service.
 */
export class CreateHandbookFeedbackDto {
  @ApiProperty({ description: 'The chapter (tree node) id' })
  @IsUUID()
  chapterId!: string;

  @ApiProperty({ description: 'The revision the reader was looking at' })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  revision!: number;

  @ApiProperty({ enum: Object.values(HandbookFeedbackKind) })
  @IsIn(Object.values(HandbookFeedbackKind))
  kind!: HandbookFeedbackKind;

  @ApiPropertyOptional({
    description:
      'Up to 500 characters. May hold personal details, so it is never logged.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  text?: string;
}

/** Staff triage of a reader's note: it can be marked seen or resolved, never set back to new. */
export class UpdateHandbookFlagDto {
  @ApiProperty({ enum: ['seen', 'resolved'] })
  @IsIn(['seen', 'resolved'])
  status!: 'seen' | 'resolved';
}

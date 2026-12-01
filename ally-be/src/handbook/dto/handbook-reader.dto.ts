import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  HandbookReaderNoteKind,
  HandbookReaderNoteStatus,
} from '../enum/handbook.enum';

/**
 * Wire shapes for a signed-in reader's synced state. The DTOs only bound the payload and check the
 * top-level types; the values themselves (caps counted in characters, allowed settings, dates,
 * ids) are checked in `handbook-reader.util.ts`, which is unit tested. Nothing here is logged: a
 * note's text is personal.
 */

/** `PUT /v1/books/:slug/me/state`: a merge, never a replace. */
export class SyncHandbookReaderStateDto {
  @ApiPropertyOptional({
    description:
      'Reading settings (theme, size, font, depth, width, spacing, navCollapsed). Merged key by key.',
  })
  @IsOptional()
  @IsObject()
  prefs?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'When the settings were chosen (ISO). An older set never overwrites a newer one.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  prefsUpdatedAt?: string;

  @ApiPropertyOptional({
    description:
      'Chapter id -> { readRevision, readAt }. Last write wins per chapter by readAt.',
  })
  @IsOptional()
  @IsObject()
  progress?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Chapter ids to add. Adds only: a bookmark is removed with DELETE /me/bookmarks/:chapterId.',
    type: [String],
  })
  @IsOptional()
  bookmarks?: unknown[];

  @ApiPropertyOptional({ description: '{ chapterId, at }. The newest wins.' })
  @IsOptional()
  @IsObject()
  last?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'True on the first sync from a device that has never synced: take the highest revision read per chapter and keep any setting the account already has.',
  })
  @IsOptional()
  @IsBoolean()
  firstSync?: boolean;
}

export class CreateHandbookReaderNoteDto {
  @ApiProperty({ description: 'The chapter (tree node) id' })
  @IsUUID()
  chapterId!: string;

  @ApiProperty({ description: 'The revision the passage was selected on' })
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  revision!: number;

  @ApiProperty({ enum: Object.values(HandbookReaderNoteKind) })
  @IsIn(Object.values(HandbookReaderNoteKind))
  kind!: HandbookReaderNoteKind;

  @ApiProperty({
    description:
      'Text-quote anchor: exact (<= 300 characters), prefix and suffix (<= 60 each). Stored verbatim.',
  })
  @IsObject()
  anchor!: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      "The reader's own words, up to 2,000 characters. Required for a note, absent for a highlight.",
  })
  @IsOptional()
  @IsString()
  // Bounds the payload only; the 2,000-character rule is applied after clean-up, in the service.
  @MaxLength(8_000)
  body?: string | null;
}

export class UpdateHandbookReaderNoteDto {
  @ApiPropertyOptional({
    description:
      'New text for the note. Empty or null turns it back into a plain highlight.',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(8_000)
  body?: string | null;

  @ApiPropertyOptional({
    enum: Object.values(HandbookReaderNoteStatus),
    description:
      "The client's verdict after re-anchoring against the current text.",
  })
  @IsOptional()
  @IsIn(Object.values(HandbookReaderNoteStatus))
  status?: HandbookReaderNoteStatus;

  @ApiPropertyOptional({
    description:
      'The chapter revision the client re-anchored against. Never lowers the stored revision.',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  revision?: number;

  @ApiPropertyOptional({ description: 'The anchor after re-anchoring.' })
  @IsOptional()
  @IsObject()
  anchor?: Record<string, unknown>;
}

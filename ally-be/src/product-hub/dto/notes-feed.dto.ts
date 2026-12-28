import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { NOTE_LIMITS, NOTE_SORTS, type NoteSort } from '../notes/notes.rules';

/** A query's "true" is true, and anything else false. */
const flag = ({ value }: { value: unknown }) =>
  value === true || value === 'true';

/** 12-22: the notes feed's filter, and where the next page starts (`before` with `beforeId`). */
export class NotesFeedQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  author?: number;

  /** 12-28: only the reader's own. */
  @IsOptional()
  @Transform(flag)
  @IsBoolean()
  mine?: boolean;

  /** 12-28: words, a person's name or an old Roadmap number, over every note. */
  @IsOptional()
  @IsString()
  @MaxLength(NOTE_LIMITS.SEARCH_MAX)
  q?: string;

  /** 12-28: only ideas from the old Roadmap. */
  @IsOptional()
  @Transform(flag)
  @IsBoolean()
  oldRoadmap?: boolean;

  @IsOptional()
  @IsIn(NOTE_SORTS)
  sort?: NoteSort;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(NOTE_LIMITS.FEED_PAGE)
  limit?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  before?: Date;

  @IsOptional()
  @IsUUID()
  beforeId?: string;
}

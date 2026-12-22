import { Type } from 'class-transformer';
import { IsDate, IsInt, IsOptional, IsUUID, Min } from 'class-validator';

/** 12-22: the notes feed's filter, and where the next page starts (`before` with `beforeId`). */
export class NotesFeedQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  author?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  before?: Date;

  @IsOptional()
  @IsUUID()
  beforeId?: string;
}

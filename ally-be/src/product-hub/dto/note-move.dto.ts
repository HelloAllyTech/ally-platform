import { IsInt, Min } from 'class-validator';

/** 12-28: who leads the old idea a product owner moves to the Roadmap. */
export class MoveNoteDto {
  @IsInt()
  @Min(1)
  leaderUserId!: number;
}

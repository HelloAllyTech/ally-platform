import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { INTERVIEW_LIMITS } from '../interview/interview.constants';

/** Request shapes only; the rules live in interview.rules.ts and InterviewService. */
export class ProductHubAnswerDto {
  @ApiProperty({ description: 'The answer, in your own words' })
  @IsString()
  @MaxLength(INTERVIEW_LIMITS.ANSWER_MAX)
  answer!: string;
}

export class ProductHubNotSureDto {
  @ApiPropertyOptional({ description: 'Anything you do know (optional)' })
  @IsOptional()
  @IsString()
  @MaxLength(INTERVIEW_LIMITS.ANSWER_MAX)
  note?: string;
}

/** Chunk 10m, "Answer it myself": which check of the card to take back. */
export class ProductHubTakeBackDto {
  @ApiProperty({ description: 'The check (criterion key) to take back' })
  @IsString()
  @MaxLength(120)
  criterionKey!: string;
}

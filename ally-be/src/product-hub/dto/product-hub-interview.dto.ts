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

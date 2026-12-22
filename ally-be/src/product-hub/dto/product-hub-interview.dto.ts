import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { INTERVIEW_LIMITS } from '../interview/interview.constants';
import { ANSWER_FIRST } from '../interview/answer-first.rules';

/** Request shapes only; the rules live in interview.rules.ts and InterviewService. */
export class ProductHubAnswerDto {
  @ApiProperty({ description: 'The answer, in your own words' })
  @IsString()
  @MaxLength(INTERVIEW_LIMITS.ANSWER_MAX)
  answer!: string;

  /**
   * Chunk 10q, the measure: how it was given (option, confirm, own_words, mixed). Lenient: an
   * unknown value is read as own_words, never refused (it only narrows a metric).
   */
  @ApiPropertyOptional({ description: 'option | confirm | own_words | mixed' })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  via?: string;

  @ApiPropertyOptional({ description: 'Time spent answering, in ms' })
  @IsOptional()
  @IsNumber()
  ms?: number;
}

/** One answer of a round (chunk 10q). */
export class ProductHubRoundAnswerDto extends ProductHubAnswerDto {
  @ApiProperty()
  @IsUUID()
  questionId!: string;
}

/** Chunk 10q, "Send N answers". */
export class ProductHubAnswersDto {
  @ApiProperty({ type: [ProductHubRoundAnswerDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ANSWER_FIRST.BATCH_QUESTIONS + ANSWER_FIRST.BATCH_CONFIRMS)
  @ValidateNested({ each: true })
  @Type(() => ProductHubRoundAnswerDto)
  answers!: ProductHubRoundAnswerDto[];
}

/** Chunk 10q, "Not quite" on a check the interview worked out. */
export class ProductHubNotQuiteDto {
  @ApiProperty({ description: 'The piece the check is on' })
  @IsUUID()
  ideaPieceId!: string;

  @ApiProperty({ description: 'The check (criterion key)' })
  @IsString()
  @MaxLength(120)
  criterionKey!: string;
}

export class ProductHubWrittenDto extends ProductHubNotQuiteDto {
  @ApiProperty({ description: 'What it should say, in your own words' })
  @IsString()
  @MaxLength(INTERVIEW_LIMITS.ANSWER_MAX)
  words!: string;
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

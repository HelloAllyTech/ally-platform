import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { COPILOT_EVAL_MAX_REPETITIONS } from '../constants/copilot-eval.constants';

export class StartCopilotEvalSuiteDto {
  @ApiPropertyOptional({
    enum: ['dev', 'holdout', 'all'],
    description: 'Which cases; default dev',
  })
  @IsOptional()
  @IsIn(['dev', 'holdout', 'all'])
  split?: 'dev' | 'holdout' | 'all';

  @ApiPropertyOptional({
    description:
      'Only these case ids (from the split); default every case in it',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @Matches(/^[a-z0-9-]{1,80}$/, { each: true })
  caseIds?: string[];

  @ApiPropertyOptional({
    description: `Runs per case, 1–${COPILOT_EVAL_MAX_REPETITIONS}; default 1`,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(COPILOT_EVAL_MAX_REPETITIONS)
  repetitions?: number;

  @ApiPropertyOptional({
    description:
      'Score sensible recommendations, plain words and named mistakes with the judge model; default true',
  })
  @IsOptional()
  @IsBoolean()
  judge?: boolean;
}

export class SubmitCopilotPromptCandidateDto {
  @ApiProperty({ example: 'assistant_copilot_system' })
  @IsString()
  @IsNotEmpty()
  promptCode!: string;

  @ApiPropertyOptional({ description: 'The new prompt text' })
  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content?: string;

  @ApiPropertyOptional({ description: 'Empty string clears the override' })
  @IsOptional()
  @IsString()
  provider?: string;

  @ApiPropertyOptional({ description: 'Empty string clears the override' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @ApiPropertyOptional({
    description: `Runs per case, 1–${COPILOT_EVAL_MAX_REPETITIONS}; default 1`,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(COPILOT_EVAL_MAX_REPETITIONS)
  repetitions?: number;
}

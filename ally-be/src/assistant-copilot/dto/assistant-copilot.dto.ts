import { CopilotInterviewTurnDto } from './assistant-copilot-interview.dto';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { ASSISTANT_COPILOT_LIMITS } from '../constants/assistant-copilot.constants';
import { ChangeArea, ChangeOrigin } from '../enum/assistant-copilot.enum';

export class CopilotAnswerDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedOptionIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customValues?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  none?: boolean;
}

/** The two ways the knowledge book hands a passage to the copilot (P3, K4). */
export const COPILOT_PASSAGE_ASKS = ['fix', 'misplaced'] as const;
export type CopilotPassageAsk = (typeof COPILOT_PASSAGE_ASKS)[number];

export class CopilotContextDto {
  @ApiPropertyOptional({ description: 'The screen the person is on (C2).' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  screen?: string;

  @ApiPropertyOptional({
    description: 'The form field they are on, when there is one.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  field?: string;

  @ApiPropertyOptional({
    description:
      'A knowledge passage the person asked about from the knowledge book (P3).',
  })
  @IsOptional()
  @IsUUID()
  passageId?: string;

  @ApiPropertyOptional({
    enum: COPILOT_PASSAGE_ASKS,
    description:
      'What they asked about the passage: fix its words, or it is in the wrong chapter.',
  })
  @IsOptional()
  @IsIn(COPILOT_PASSAGE_ASKS)
  ask?: CopilotPassageAsk;
}

export class CopilotMessageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(ASSISTANT_COPILOT_LIMITS.messageChars)
  message?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  questionId?: string;

  @ApiPropertyOptional({ type: CopilotAnswerDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CopilotAnswerDto)
  answer?: CopilotAnswerDto;

  @ApiPropertyOptional({ type: CopilotContextDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CopilotContextDto)
  context?: CopilotContextDto;

  /** Book plan P5: an interview step (skip, change an earlier answer, resume), applied first. */
  @ApiPropertyOptional({ type: CopilotInterviewTurnDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CopilotInterviewTurnDto)
  interview?: CopilotInterviewTurnDto;

  /** Good Bots phase 3: Learn mode: the copilot explains each card and question as it goes. */
  @ApiPropertyOptional({ description: 'Learn mode: explain as you go' })
  @IsOptional()
  @IsBoolean()
  learn?: boolean;

  /** Good Bots phase 3: Check mode: look the bot over and, once live, read how it did this week. */
  @ApiPropertyOptional({ enum: ['check'], description: 'Check mode' })
  @IsOptional()
  @IsIn(['check'])
  mode?: 'check';
}

export class AnswerConfirmationDto {
  @ApiProperty({ description: 'True applies the change; false declines it.' })
  @IsBoolean()
  accept!: boolean;
}

export class DecisionNoteDto {
  @ApiProperty()
  @IsString()
  @MaxLength(600)
  text!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(600)
  reason?: string | null;
}

export class UpdateDecisionNoteDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(600)
  text?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(600)
  reason?: string | null;
}

export class SupportGrantDto {
  @ApiProperty({ description: 'The Ally staff member to give read access.' })
  @IsInt()
  staffUserId!: number;

  @ApiProperty({ minimum: 1, maximum: ASSISTANT_COPILOT_LIMITS.grantMaxHours })
  @IsInt()
  @Min(1)
  @Max(ASSISTANT_COPILOT_LIMITS.grantMaxHours)
  hours!: number;

  @ApiProperty({ description: 'The support case, for the History.' })
  @IsString()
  @MaxLength(500)
  reason!: string;
}

export class CostLockDto {
  @ApiProperty()
  @IsBoolean()
  locked!: boolean;
}

export class ChangeHistoryQueryDto {
  @ApiPropertyOptional({ enum: ChangeOrigin })
  @IsOptional()
  @IsIn(Object.values(ChangeOrigin))
  origin?: ChangeOrigin;

  @ApiPropertyOptional({ enum: ChangeArea })
  @IsOptional()
  @IsIn(Object.values(ChangeArea))
  area?: ChangeArea;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class RestoreChangeDto {
  @ApiPropertyOptional({ enum: ['after', 'before'] })
  @IsOptional()
  @IsIn(['after', 'before'])
  to?: 'after' | 'before';
}

/** One field written from the form (book plan P6), through the config registry. */
export class ConfigFieldWriteDto {
  @ApiProperty({
    description:
      "The new value; its shape is the field's own (see GET copilot/config)",
  })
  @Allow()
  value!: unknown;

  @ApiPropertyOptional({
    description:
      'The version the edit started from. 409 `stale_field` with the current value when it changed since.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  version?: string;

  @ApiPropertyOptional({
    description:
      'The person confirmed a change that asks first (safety, access). Without it: 409 `confirm_required`.',
  })
  @IsOptional()
  @IsBoolean()
  confirmed?: boolean;
}

/** "Apply all" in the Waiting panel, or some of the waiting changes. */
export class ApplyWaitingDto {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  ids?: string[];
}

/** OX1 P4 (E6, E8): what to draft for an exact answer. Nothing is saved. */
export class DraftExactAnswerDto {
  @ApiProperty()
  @IsString()
  @MaxLength(300)
  question!: string;

  @ApiProperty({ description: 'The answer as the owner wrote it.' })
  @IsString()
  @MaxLength(1500)
  answer!: string;

  @ApiPropertyOptional({ enum: ['en', 'hi', 'hi-latn'] })
  @IsOptional()
  @IsIn(['en', 'hi', 'hi-latn'])
  answerLanguage?: string;

  @ApiProperty({ enum: ['wordings', 'hi', 'hinglish'], isArray: true })
  @IsArray()
  @IsIn(['wordings', 'hi', 'hinglish'], { each: true })
  need!: ('wordings' | 'hi' | 'hinglish')[];
}

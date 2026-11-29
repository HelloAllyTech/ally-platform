import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  EMERGENCY_UNLOCK_REASONS,
  InterviewMode,
  InterviewUnlockReason,
} from '../config/interview.config';

const MODES: InterviewMode[] = ['scratch', 'template'];

export class InterviewStartDto {
  @ApiProperty({ enum: MODES })
  @IsIn(MODES)
  mode!: InterviewMode;
}

export class InterviewEmergencyExitDto {
  @ApiProperty({ enum: EMERGENCY_UNLOCK_REASONS })
  @IsIn(EMERGENCY_UNLOCK_REASONS as InterviewUnlockReason[])
  reason!: InterviewUnlockReason;
}

/** A turn's interview steps (book plan P5), applied in code before the model runs. */
export class CopilotInterviewTurnDto {
  @ApiPropertyOptional({
    description:
      '"Skip for now" / "I don\'t know yet" on this interview topic.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  skip?: string;

  @ApiPropertyOptional({
    description: '"Change this answer": ask this interview topic again.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  revisit?: string;

  @ApiPropertyOptional({
    description: 'Resume the interview after "Finish for now".',
  })
  @IsOptional()
  @IsBoolean()
  resume?: boolean;
}

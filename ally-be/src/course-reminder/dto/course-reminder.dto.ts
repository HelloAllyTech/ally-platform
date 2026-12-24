import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsOptional,
  ValidateIf,
} from 'class-validator';

export class UpdateCourseReminderDto {
  @ApiProperty({ description: 'Send reminders for this course' })
  @IsBoolean()
  enabled!: boolean;

  @ApiPropertyOptional({
    description: 'Optional due date (ISO). null clears it.',
    nullable: true,
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsDateString()
  dueAt?: string | null;
}

export class UpdateMyCourseReminderDto {
  @ApiProperty({ description: 'Stop reminders for this course' })
  @IsBoolean()
  optedOut!: boolean;
}

export interface CourseReminderSettingView {
  trackId: string;
  enabled: boolean;
  dueAt: string | null;
}

export interface MyCourseReminderView {
  /** The organisation reminds learners about this course. */
  enabled: boolean;
  dueAt: string | null;
  /** This learner turned them off. */
  optedOut: boolean;
}

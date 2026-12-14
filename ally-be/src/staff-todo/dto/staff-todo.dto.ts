import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  STAFF_TODO_STATUSES,
  type StaffTodoStatus,
} from '../entity/staff-todo.entity';

export const TITLE_MAX = 300;
export const NOTES_MAX = 10000;
export const TAG_MAX = 40;
export const TAGS_MAX = 12;
export const SEARCH_MAX = 200;

export const STAFF_TODO_VIEWS = ['open', 'done'] as const;
export type StaffTodoView = (typeof STAFF_TODO_VIEWS)[number];

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

// ---- Requests ----------------------------------------------------------------

export class ListStaffTodosDto {
  @ApiPropertyOptional({
    enum: STAFF_TODO_VIEWS,
    description:
      'open (default): everything not done, soonest due first. done: newest done first.',
  })
  @IsOptional()
  @IsIn(STAFF_TODO_VIEWS)
  view?: StaffTodoView;

  @ApiPropertyOptional({
    description: 'Matches title, notes, tags and sub-tasks (case-insensitive)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ description: 'Default 300, at most 500' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

export class CreateStaffTodoDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TITLE_MAX)
  title!: string;

  @ApiPropertyOptional({ enum: STAFF_TODO_STATUSES, default: 'todo' })
  @IsOptional()
  @IsIn(STAFF_TODO_STATUSES)
  status?: StaffTodoStatus;

  @ApiPropertyOptional({
    description:
      'A user id from GET /v1/staff-todos/owners; omitted means you, null leaves it unassigned',
  })
  @IsOptional()
  @IsInt()
  ownerId?: number | null;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true })
  dueOn?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TAGS_MAX)
  @IsString({ each: true })
  @MaxLength(TAG_MAX, { each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(NOTES_MAX)
  notes?: string;
}

export class UpdateStaffTodoDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TITLE_MAX)
  title?: string;

  @ApiPropertyOptional({
    enum: STAFF_TODO_STATUSES,
    description: 'Moving to done stamps the done date; moving away clears it',
  })
  @IsOptional()
  @IsIn(STAFF_TODO_STATUSES)
  status?: StaffTodoStatus;

  @ApiPropertyOptional({ description: 'null leaves it unassigned' })
  @IsOptional()
  @IsInt()
  ownerId?: number | null;

  @ApiPropertyOptional({ description: 'YYYY-MM-DD; null clears it' })
  @IsOptional()
  @IsDateString({ strict: true })
  dueOn?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description: 'Replaces the whole list',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TAGS_MAX)
  @IsString({ each: true })
  @MaxLength(TAG_MAX, { each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(NOTES_MAX)
  notes?: string;
}

export class CreateStaffTodoSubtaskDto {
  @ApiProperty()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TITLE_MAX)
  title!: string;
}

export class UpdateStaffTodoSubtaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TITLE_MAX)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  done?: boolean;
}

// ---- Responses ---------------------------------------------------------------

export class StaffTodoPersonDto {
  @ApiProperty() userId!: number;
  @ApiProperty() name!: string;
}

export class StaffTodoSubtaskDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() done!: boolean;
}

export class StaffTodoDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ enum: STAFF_TODO_STATUSES }) status!: StaffTodoStatus;
  @ApiProperty({ nullable: true }) ownerId!: number | null;
  @ApiProperty({ nullable: true }) ownerName!: string | null;
  @ApiProperty({ nullable: true, description: 'YYYY-MM-DD' })
  dueOn!: string | null;
  @ApiProperty({ nullable: true, description: 'When it was marked done' })
  doneAt!: string | null;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ nullable: true }) notes!: string | null;
  @ApiProperty({ type: [StaffTodoSubtaskDto], description: 'In order' })
  subtasks!: StaffTodoSubtaskDto[];
  @ApiProperty({ nullable: true }) createdById!: number | null;
  @ApiProperty({ nullable: true }) createdByName!: string | null;
  @ApiProperty() createdAt!: string;
  @ApiProperty() updatedAt!: string;
}

export class StaffTodoListDto {
  @ApiProperty({ type: [StaffTodoDto] }) todos!: StaffTodoDto[];
}

export class StaffTodoPeopleDto {
  @ApiProperty({ type: [StaffTodoPersonDto] }) people!: StaffTodoPersonDto[];
}

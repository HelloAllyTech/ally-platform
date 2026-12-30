import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** One organisation on the platform admins' list. */
export class CourseChatOrganisationDto {
  @IsString() @IsNotEmpty() tenantId!: string;
  @IsBoolean() on!: boolean;
  @IsArray() @IsString({ each: true }) courses!: string[];
  @IsIn(['chat', 'classic']) opensFirst!: 'chat' | 'classic';
}

/** PUT /v1/course-chat/admin/settings: either field, or both. */
export class UpdateCourseChatSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CourseChatOrganisationDto)
  organisations?: CourseChatOrganisationDto[];
}

/** PUT /v1/course-chat/tracks/:trackId/place */
export class CourseChatPlaceDto {
  @IsUUID() itemId!: string;
  @IsInt() @Min(0) @Max(10_000) step!: number;
}

/** POST /v1/course-chat/tracks/:trackId/messages */
export class CourseChatAskDto {
  @IsUUID() itemId!: string;
  // The service checks the length so the refusal reads as a sentence.
  @IsString() @MaxLength(4_000) text!: string;
  @IsInt() @Min(0) @Max(10_000) step!: number;
}

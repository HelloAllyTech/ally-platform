import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

/** POST /v1/roleplay-lab/releases. */
export class ReleaseLabRoleplayDto {
  @ApiProperty({ example: 'exam_stress' })
  @IsString()
  @Length(1, 80)
  @Matches(/^[a-z0-9_-]+$/)
  roleplayId!: string;

  @ApiProperty({
    description: 'Every organization, including ones created later',
  })
  @IsBoolean()
  allTenants!: boolean;

  @ApiProperty({
    type: [String],
    description: 'Ignored when allTenants is true',
  })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  tenantIds!: string[];

  @ApiPropertyOptional({
    description:
      'Counselors get a debrief after their call. Default on for a first release; unchanged when sent again without it.',
  })
  @IsOptional()
  @IsBoolean()
  debrief?: boolean;
}

/** PUT /v1/roleplay-lab/releases/:scenarioId/debrief. */
export class SetLabReleaseDebriefDto {
  @ApiProperty({ description: 'Counselors get a debrief after their call' })
  @IsBoolean()
  debrief!: boolean;
}

/** PUT /v1/roleplay-lab/releases/:scenarioId/organizations. */
export class SetLabReleaseOrganizationsDto {
  @ApiProperty()
  @IsBoolean()
  allTenants!: boolean;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  tenantIds!: string[];
}

/** PUT /v1/roleplay-lab/releases/:scenarioId/organizations/:tenantId/audience. */
export class SetLabReleaseAudienceDto {
  @ApiProperty({ description: 'Everyone in the organization sees it' })
  @IsBoolean()
  everyone!: boolean;

  @ApiProperty({
    type: [String],
    description:
      'Group (cohort) ids, plus "unassigned" for people in no group. Empty and everyone=false: nobody sees it yet.',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  cohortIds!: string[];
}

/** POST /v1/learn/lab-roleplays/:scenarioId/sessions. */
/**
 * The course, path or case item a Lab roleplay is opened from. Strict: it
 * widens who may open the roleplay, and the item must be the caller's own.
 */
export class LabContainerQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  trackItemProgressId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  caseSessionItemId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  scenarioPathSessionItemId?: string;
}

export class StartLabRoleplaySessionDto extends LabContainerQueryDto {
  /** Lenient: it only labels the session (never widens access). */
  @ApiPropertyOptional({ example: 'web' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  platform?: string;
}

/** POST /v1/roleplay-lab/releases/signoffs. */
export class SignOffLabRoleplayDto {
  @ApiProperty({ example: 'arjun-laid-off' })
  @IsString()
  @Length(1, 80)
  @Matches(/^[a-z0-9_-]+$/)
  roleplayId!: string;

  @ApiProperty({
    example: '0.2.1',
    description:
      'The version the person read; refused if the Lab now runs another one',
  })
  @IsString()
  @Matches(/^\d+\.\d+\.\d+$/)
  version!: string;

  @ApiPropertyOptional({ description: 'Optional note from the person signing' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}

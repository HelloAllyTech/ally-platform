import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const SECURITY_SIGNAL_SEVERITIES = [
  'critical',
  'high',
  'medium',
  'low',
] as const;
export type SecuritySignalSeverity =
  (typeof SECURITY_SIGNAL_SEVERITIES)[number];

export class SecurityFindingDto {
  @ApiProperty({ enum: SECURITY_SIGNAL_SEVERITIES })
  @IsIn(SECURITY_SIGNAL_SEVERITIES)
  severity!: SecuritySignalSeverity;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ description: 'Service folder, e.g. ally-be' })
  @IsString()
  @MaxLength(40)
  service!: string;

  @ApiProperty({ description: 'Repo-relative path of the file at fault' })
  @IsString()
  @MaxLength(300)
  file!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  line?: number;

  @ApiProperty({ description: 'What is wrong, in plain words' })
  @IsString()
  @MaxLength(1500)
  what!: string;

  @ApiPropertyOptional({ description: 'Who could do what' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  impact?: string;

  @ApiPropertyOptional({ description: 'The smallest concrete fix' })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  fix?: string;
}

export const WEAK_PACKAGE_SEVERITIES = ['critical', 'high', 'unrated'] as const;
/** `breaking`: only a major upgrade fixes it. */
export const WEAK_PACKAGE_FIXES = ['available', 'breaking', 'none'] as const;

export class WeakPackageDto {
  @ApiProperty({ maxLength: 214 })
  @IsString()
  @MinLength(1)
  @MaxLength(214)
  name!: string;

  @ApiProperty({
    enum: WEAK_PACKAGE_SEVERITIES,
    description:
      'The worst of its known weaknesses; unrated when nobody rated one',
  })
  @IsIn(WEAK_PACKAGE_SEVERITIES)
  severity!: (typeof WEAK_PACKAGE_SEVERITIES)[number];

  @ApiProperty({ enum: WEAK_PACKAGE_FIXES })
  @IsIn(WEAK_PACKAGE_FIXES)
  fix!: (typeof WEAK_PACKAGE_FIXES)[number];

  @ApiPropertyOptional({ description: 'The installed version, or versions' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  version?: string;

  @ApiPropertyOptional({ description: 'The advisory behind the severity' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  advisory?: string;
}

/** One service's weekly security check. */
export class IngestSecurityCheckDto {
  @ApiProperty({ description: 'Service folder, e.g. ally-be' })
  @Matches(/^[a-z][a-z0-9-]{0,39}$/)
  service!: string;

  @ApiProperty({
    type: [SecurityFindingDto],
    description: 'What the AI review found; empty when it failed',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => SecurityFindingDto)
  findings!: SecurityFindingDto[];

  @ApiPropertyOptional({ description: 'Whether the AI review finished' })
  @IsOptional()
  @IsBoolean()
  reviewed?: boolean;

  @ApiPropertyOptional({
    type: [WeakPackageDto],
    description:
      'Every critical, high or unrated package. Left out when the scan failed or there is none for the service: an empty list says the service is clean',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => WeakPackageDto)
  packages?: WeakPackageDto[];

  @ApiPropertyOptional({ description: 'Link to the check run' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  runUrl?: string;
}

export interface IngestSecurityCheckResult {
  notes: {
    created: number;
    /** Already said: the same result as an earlier check. */
    unchanged: number;
    /** Older notes a newer result replaced. */
    withdrawn: number;
    /** Files past the most one run may add. */
    leftOut: number;
  };
}

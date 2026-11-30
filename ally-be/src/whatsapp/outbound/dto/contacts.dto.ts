import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OUTBOUND_PURPOSES, OutboundPurpose } from '../outbound.types';
import { CONTACT_IMPORT_LIMITS } from '../contacts/contact-csv';

const asList = ({ value }: { value: unknown }) =>
  value === undefined || value === ''
    ? undefined
    : Array.isArray(value)
      ? value
      : String(value).split(',');

export class ContactListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ description: 'Comma-separated; every tag must match' })
  @IsOptional()
  @Transform(asList)
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ enum: OUTBOUND_PURPOSES })
  @IsOptional()
  @IsIn(OUTBOUND_PURPOSES as unknown as string[])
  optedInFor?: OutboundPurpose;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  lastChatWithinDays?: number;

  @ApiPropertyOptional({
    description: 'A list key: contacts with an entry in it',
  })
  @IsOptional()
  @Matches(/^[a-z0-9_]{1,40}$/)
  list?: string;

  @ApiPropertyOptional({ description: 'Comma-separated entry statuses' })
  @IsOptional()
  @Transform(asList)
  @IsArray()
  @IsString({ each: true })
  statuses?: string[];

  @ApiPropertyOptional({
    description: 'Entries starting on this day (YYYY-MM-DD)',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startsOn?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class UpdateContactDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(CONTACT_IMPORT_LIMITS.nameMax)
  name?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CONTACT_IMPORT_LIMITS.maxTags)
  @IsString({ each: true })
  @MaxLength(CONTACT_IMPORT_LIMITS.tagMax, { each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  customFields?: Record<string, string>;
}

export class RecordConsentDto {
  @ApiProperty({ enum: ['opt_in', 'opt_out'] })
  @IsIn(['opt_in', 'opt_out'])
  kind!: 'opt_in' | 'opt_out';

  @ApiProperty({ enum: OUTBOUND_PURPOSES, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(OUTBOUND_PURPOSES as unknown as string[], { each: true })
  purposes!: OutboundPurpose[];

  @ApiProperty({ enum: ['form', 'owner', 'in_chat'] })
  @IsIn(['form', 'owner', 'in_chat'])
  how!: 'form' | 'owner' | 'in_chat';

  @ApiPropertyOptional({
    description: 'How they agreed, in the owner’s words (required to opt in)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  statement?: string;
}

export class ContactColumnMappingDto {
  @ApiProperty() @IsInt() @Min(0) @Max(200) phone!: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(200) name?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(200) tags?: number;

  @ApiPropertyOptional({ description: 'Column index → field name' })
  @IsOptional()
  @IsObject()
  fields?: Record<string, string>;
}

export class ContactImportPreviewDto {
  @ApiProperty({ description: 'The CSV file’s text' })
  @IsString()
  @MaxLength(CONTACT_IMPORT_LIMITS.maxBytes)
  csv!: string;

  @ApiProperty({ type: ContactColumnMappingDto })
  @ValidateNested()
  @Type(() => ContactColumnMappingDto)
  mapping!: ContactColumnMappingDto;

  @ApiPropertyOptional({ example: '91' })
  @IsOptional()
  @Matches(/^\d{1,3}$/)
  defaultCountryCode?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() hasHeader?: boolean;
}

export class ContactImportDto extends ContactImportPreviewDto {
  @ApiProperty({
    description: 'How these people agreed to be messaged, in the owner’s words',
  })
  @IsString()
  @MaxLength(1000)
  statement!: string;

  @ApiProperty({ enum: OUTBOUND_PURPOSES, isArray: true })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn(OUTBOUND_PURPOSES as unknown as string[], { each: true })
  purposes!: OutboundPurpose[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Tags added to everyone imported',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CONTACT_IMPORT_LIMITS.maxTags)
  @IsString({ each: true })
  @MaxLength(CONTACT_IMPORT_LIMITS.tagMax, { each: true })
  tags?: string[];
}

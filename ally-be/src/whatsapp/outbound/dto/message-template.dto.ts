import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { TEMPLATE_LIMITS } from '../templates/template-limits';
import { TemplateVariableMap } from '../templates/template.types';

/**
 * WA-B §1: a template's content. Lengths are capped loosely here; Meta's exact rules
 * (`templateProblems`) answer with each problem by name.
 */
export class MessageTemplateContentDto {
  @ApiProperty({ example: 'appointment_reminder' })
  @IsString()
  @MaxLength(TEMPLATE_LIMITS.nameMax)
  name!: string;

  @ApiProperty({ example: 'en' })
  @IsString()
  @MaxLength(16)
  language!: string;

  @ApiProperty({ enum: ['UTILITY', 'MARKETING'] })
  @IsIn(['UTILITY', 'MARKETING'])
  category!: 'UTILITY' | 'MARKETING';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  header?: string;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  body!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  bodyExamples!: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  footer?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  buttons?: string[];
}

/** A partial content change: name and language never change (Meta's key). */
export class MessageTemplateContentPatchDto {
  @ApiPropertyOptional({ enum: ['UTILITY', 'MARKETING'] })
  @IsOptional()
  @IsIn(['UTILITY', 'MARKETING'])
  category?: 'UTILITY' | 'MARKETING';

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  header?: string;
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  body?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(400, { each: true })
  bodyExamples?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  footer?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  buttons?: string[];
}

export class CreateMessageTemplateDto {
  @ApiProperty({ type: MessageTemplateContentDto })
  @ValidateNested()
  @Type(() => MessageTemplateContentDto)
  content!: MessageTemplateContentDto;

  @ApiPropertyOptional({
    description:
      'What fills each {{n}}: a fact ("person_name") or a list field ({ "list": "volunteer_shifts", "field": "place", "fallback": "entry_place" })',
  })
  @IsOptional()
  @IsObject()
  variableMap?: TemplateVariableMap;

  @ApiPropertyOptional({ description: 'Send it to Meta for review now' })
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class UpdateMessageTemplateDto {
  @ApiPropertyOptional({ type: MessageTemplateContentPatchDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => MessageTemplateContentPatchDto)
  content?: MessageTemplateContentPatchDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  variableMap?: TemplateVariableMap;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  submit?: boolean;
}

export class TemplateVariableMapDto {
  @ApiProperty()
  @IsObject()
  variableMap!: TemplateVariableMap;
}

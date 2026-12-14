import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
  IsObject,
} from 'class-validator';

export class CreateRoleplayInterviewSessionDto {
  @ApiPropertyOptional({
    description:
      'The saved roleplay this chat is for; omit for a roleplay not yet saved',
  })
  @IsOptional()
  @IsInt()
  @IsPositive()
  scenarioId?: number;
}

export class RoleplayInterviewAnswerDto {
  @ApiPropertyOptional({ type: [String], description: 'Picked option ids' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  optionIds?: string[];

  @ApiPropertyOptional({ description: "The trainer's own typed answer" })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  @ApiPropertyOptional({
    description:
      'The character question answered with "Browse the Character Library": the library ' +
      'character picked. Checked against the library like any character id.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  characterId?: string;

  @ApiPropertyOptional({
    description:
      'The competency question answered with "Browse the competency library": the competency ' +
      'picked. Checked like any competency id.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  competencyId?: string;

  @ApiPropertyOptional({
    description:
      'The competency question answered with "Browse the competency library": every competency ' +
      'picked there (several may be picked at once). Each is checked like any competency id.',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  competencyIds?: string[];
}

export class RoleplayInterviewMessageDto {
  @ApiPropertyOptional({ description: "The trainer's message" })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  text?: string;

  @ApiPropertyOptional({ description: 'The question card being answered' })
  @IsOptional()
  @IsUUID()
  questionId?: string;

  @ApiPropertyOptional({ type: RoleplayInterviewAnswerDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => RoleplayInterviewAnswerDto)
  answer?: RoleplayInterviewAnswerDto;
}

export class ApproveRoleplayInterviewPlanDto {
  @ApiProperty({ description: 'The plan version the trainer approved' })
  @IsInt()
  @Min(1)
  planVersion!: number;
}

export class RoleplayPlanStateEditDto {
  @ApiProperty({ description: 'The state name' })
  @IsString()
  @MaxLength(80)
  name!: string;

  @ApiProperty({ description: 'How the client behaves in this state' })
  @IsString()
  @MaxLength(2000)
  guidelines!: string;

  @ApiProperty({ description: 'Where the state starts (inclusive)' })
  @IsInt()
  scoreLower!: number;

  @ApiProperty({
    description: 'Where the state ends (the next one starts here)',
  })
  @IsInt()
  scoreUpper!: number;

  @ApiPropertyOptional({
    description:
      "The state's name before this edit, so learning moments follow a rename. Omit for a new state.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  from?: string;
}

export class EditRoleplayInterviewPlanStatesDto {
  @ApiProperty({ description: 'The plan version the trainer edited' })
  @IsInt()
  @Min(1)
  planVersion!: number;

  @ApiProperty({
    type: [RoleplayPlanStateEditDto],
    description: 'Every state, in order: Rupture first, Ready to end last',
  })
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => RoleplayPlanStateEditDto)
  states!: RoleplayPlanStateEditDto[];
}

export class LinkRoleplayInterviewScenarioDto {
  @ApiProperty({ description: 'The saved roleplay' })
  @IsInt()
  @IsPositive()
  scenarioId!: number;
}

export class SaveRoleplayInterviewCharacterDto {
  @ApiProperty({
    description:
      "The roleplay form's character: name, age, gender, genderIdentity, sexualOrientation, " +
      'profession, currentLocation, characterProfileText, coverImageUrl, languageVoices, ' +
      'languageCharacteristics, linguisticStyleSamples, knowledgeSources.',
  })
  @IsObject()
  character!: Record<string, unknown>;
}

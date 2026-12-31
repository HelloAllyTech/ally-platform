import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsISO8601,
  IsUUID,
  ValidateNested,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  STORYPOT_INGREDIENT_KINDS,
  STORYPOT_LIMITS,
  STORYPOT_ROLES,
  STORYPOT_SCRIPT_LIMITS,
  StorypotRole,
} from '../storypot.constants';

export class InviteMemberDto {
  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsIn(STORYPOT_ROLES)
  role!: StorypotRole;
}

export class ChangeRoleDto {
  @IsIn(STORYPOT_ROLES)
  role!: StorypotRole;
}

export class CreateIngredientDto {
  @IsIn(STORYPOT_INGREDIENT_KINDS)
  kind!: string;

  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_LIMITS.titleChars)
  title?: string;

  @IsString()
  @MaxLength(STORYPOT_LIMITS.textChars)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  source?: string;
}

export class UpdateIngredientDto {
  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_LIMITS.titleChars)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_LIMITS.textChars)
  text?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  source?: string;
}

export class UploadIngredientDto {
  @IsIn(STORYPOT_INGREDIENT_KINDS)
  kind!: string;

  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_LIMITS.titleChars)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  source?: string;
}

export class ReadWebsiteDto {
  @IsString()
  @MinLength(4)
  @MaxLength(600)
  url!: string;
}

export class SaveOrganisationDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsBoolean()
  strictChecks?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  startingCredits?: number;

  @IsOptional()
  @IsString()
  @MaxLength(320)
  ownerEmail?: string;
}

export class GrantCreditsDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100000)
  amount!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  note!: string;
}

export class OpenContentDto {
  @IsString()
  @MinLength(STORYPOT_LIMITS.reasonMinChars)
  @MaxLength(STORYPOT_LIMITS.reasonMaxChars)
  reason!: string;

  @IsString()
  @MaxLength(100)
  opened!: string;
}

export class StartVideoDto {
  /** Stage 3 builds `script`; `idea` and `template` arrive with stage 7. */
  @IsIn(['script'])
  startKind!: 'script';

  @IsString()
  @MinLength(1)
  @MaxLength(STORYPOT_SCRIPT_LIMITS.scriptChars)
  script!: string;

  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_LIMITS.titleChars)
  title?: string;

  @IsOptional()
  @IsIn(['en', 'hi'])
  language?: 'en' | 'hi';

  @IsOptional()
  @IsIn(['paper', 'blocks'])
  style?: 'paper' | 'blocks';
}

export class StartAnswerDto {
  @IsString()
  @MaxLength(200)
  question!: string;

  @IsString()
  @MaxLength(400)
  answer!: string;
}

/** Ways B and C: one sentence, or a template, written into a script from the ingredients. */
export class WriteVideoDto {
  @IsIn(['idea', 'template'])
  startKind!: 'idea' | 'template';

  @IsOptional()
  @IsIn(['invitation', 'thank_you', 'explainer'])
  template?: 'invitation' | 'thank_you' | 'explainer';

  @IsOptional()
  @IsString()
  @MaxLength(STORYPOT_SCRIPT_LIMITS.ideaChars)
  brief?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => StartAnswerDto)
  answers?: StartAnswerDto[];

  @IsOptional()
  @IsIn(['en', 'hi'])
  language?: 'en' | 'hi';

  @IsOptional()
  @IsIn(['paper', 'blocks'])
  style?: 'paper' | 'blocks';
}

export class SaveStoryboardDto {
  /** Checked field by field by `validateStoryboard`; unknown fields are refused there. */
  @IsObject()
  storyboard!: Record<string, unknown>;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseVersion!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;

  /** Set when the person accepted a proposal from the chat. A label only: the checks are the same. */
  @IsOptional()
  @IsIn(['chat'])
  via?: 'chat';
}

export class ChatChangeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(600)
  message!: string;

  /** The version the person was looking at when they asked. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseVersion!: number;
}

export class MakeFinalVideoDto {
  /** The version the person was looking at when they asked. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseVersion!: number;
}

export class AskForChangesDto {
  @IsString()
  @MaxLength(700)
  note!: string;
}

const PLATFORMS = ['instagram', 'facebook', 'linkedin'] as const;

export class PlatformDto {
  @IsIn(PLATFORMS)
  platform!: (typeof PLATFORMS)[number];
}

export class AddPretendAccountDto extends PlatformDto {
  @IsOptional()
  @IsBoolean()
  failsOnce?: boolean;
}

export class CompleteConnectDto extends PlatformDto {
  @IsString()
  @MaxLength(2000)
  code!: string;

  @IsString()
  @MaxLength(200)
  state!: string;
}

export class SuggestCaptionsDto {
  @IsArray()
  @ArrayMaxSize(3)
  @IsIn(PLATFORMS, { each: true })
  platforms!: (typeof PLATFORMS)[number][];
}

export class SharePostDto {
  @IsUUID()
  accountId!: string;

  @IsString()
  @MaxLength(3000)
  caption!: string;
}

export class ConfirmShareDto {
  /** The version the person previewed. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseVersion!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SharePostDto)
  posts!: SharePostDto[];

  @IsOptional()
  @IsISO8601()
  scheduledFor?: string;
}

export class ResolvePostDto {
  @IsBoolean()
  wasPosted!: boolean;
}

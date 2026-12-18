import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BotPageBrandingDto,
  PrechatFieldDto,
} from '../../chatbot/dto/bot-page.dto';
import { BOT_PAGE_BOUNDS } from '../../chatbot/type/bot-page.type';
import { EXACT_ANSWER_LIMITS } from '../../chatbot/exact-answers/exact-answer';
import {
  BOT_DRAFT_TONES,
  BotDraftTone,
  DesignId,
  PurposeId,
  SafetyPackId,
} from '../enum/bot-draft.enum';

export class BotDraftAccessDto {
  @IsIn(['public', 'organisation', 'invite'])
  mode!: 'public' | 'organisation' | 'invite';

  @IsArray()
  @ArrayMaxSize(500)
  @IsEmail({}, { each: true })
  emails!: string[];

  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  organisationIds!: string[];
}

/** Validates a whole `BotDraft` after a patch: the result must still be a well-formed draft. */
export class BotDraftDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsString()
  @MaxLength(60)
  assistantName!: string;

  @IsString()
  @MaxLength(600)
  introduction!: string;

  @IsString()
  @MaxLength(4000)
  instructions!: string;

  @IsIn([...BOT_DRAFT_TONES])
  tone!: BotDraftTone;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @Matches(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { each: true })
  languages!: string[];

  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  topics!: string[];

  @IsArray()
  @ArrayMaxSize(200)
  @IsUUID('4', { each: true })
  knowledgeDocumentIds!: string[];

  @IsString()
  @MaxLength(20000)
  ownerNotes!: string;

  /** OX1 §3: checked item by item in `validateDraft` (`parseExactAnswers`). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(EXACT_ANSWER_LIMITS.items)
  exactAnswers?: Record<string, unknown>[];

  @IsArray()
  @ArrayMaxSize(BOT_PAGE_BOUNDS.maxSuggested)
  @IsString({ each: true })
  @MaxLength(BOT_PAGE_BOUNDS.maxSuggestedChars, { each: true })
  suggestedQuestions!: string[];

  @IsArray()
  @ArrayMaxSize(BOT_PAGE_BOUNDS.maxPrechat)
  @ValidateNested({ each: true })
  @Type(() => PrechatFieldDto)
  prechat!: PrechatFieldDto[];

  @IsString()
  @MaxLength(600)
  declineText!: string;

  @IsEnum(SafetyPackId)
  safetyPackId!: SafetyPackId;

  /**
   * The owner's correction of the pack in setup (Q4 A3), set by `correctPack`, never by an edit
   * (its path isn't allow-listed). Declared so a draft that carries one still validates on the next
   * edit (it was refused as "invalid_draft").
   */
  @IsOptional()
  @IsObject()
  packChange?: Record<string, unknown> | null;

  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  extraNever!: string[];

  /** GR1: validated by the levels in `safety-pack/owner-rules.ts` (`assertDraftKeepsPack`). */
  @IsOptional()
  @IsObject()
  packRules?: Record<string, unknown>;

  /** CP1: the chat page's look; checked field by field in `validateDraft` (`parsePageLook`). */
  @IsOptional()
  @IsObject()
  pageLook?: Record<string, unknown>;

  /** MESH3: the parts' AI and cost settings; checked by `RecipeViewService.builderValue`. */
  @IsOptional()
  @IsObject()
  recipe?: Record<string, unknown>;

  /**
   * MESH5: shelf parts waiting for Publish. Written only by the shelf's add path (as the server),
   * after `validatePart`; `editField` refuses it from anyone else.
   */
  @IsOptional()
  @IsArray()
  pendingParts?: Record<string, unknown>[];

  @ValidateNested()
  @Type(() => BotPageBrandingDto)
  branding!: BotPageBrandingDto;

  @ValidateNested()
  @Type(() => BotDraftAccessDto)
  access!: BotDraftAccessDto;

  @ValidateIf((_o, v) => v !== null)
  @IsEnum(DesignId)
  design!: DesignId | null;

  @IsOptional()
  @IsEnum(PurposeId)
  purpose?: PurposeId | null;

  @IsOptional()
  @IsString()
  @MaxLength(600)
  purposeNote?: string;

  /** Who it serves, in the author's words (book plan D1). */
  @IsOptional()
  @IsString()
  @MaxLength(300)
  audience?: string;
}

// ── requests ────────────────────────────────────────────────────────────

export class CreateBotDraftDto {
  @ApiPropertyOptional({ example: 'sunrisemind.example' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string;

  @ApiPropertyOptional({
    description: 'What the business does, in a few sentences',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({
    description:
      'Start from uploaded documents instead (they are added with POST :id/documents)',
  })
  @IsOptional()
  @IsBoolean()
  upload?: boolean;

  @ApiPropertyOptional({
    description:
      'Start with the builder interviewing the owner: an empty draft that opens with its first question',
  })
  @IsOptional()
  @IsBoolean()
  interview?: boolean;

  @ApiPropertyOptional({
    description:
      'Start from a use-case template (T1): its id. Its setup answers go in `answers`; the business name in `name`.',
    example: 'helpline',
  })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  template?: string;

  @ApiPropertyOptional({
    description: 'The template’s setup answers by question key',
  })
  @IsOptional()
  @IsObject()
  answers?: Record<string, unknown>;

  @ApiPropertyOptional({ description: 'The business’s name, with a template' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({
    description:
      'Stage 3: create a blank chatbot (the same as sending no input). Reuses the caller’s newest untouched blank.',
  })
  @IsOptional()
  @IsBoolean()
  blank?: boolean;
}

/** "Describe it instead", after a website gave too little (chunk 20a-2). */
export class DescribeBotDraftDto {
  @ApiProperty({ description: 'What the business does, in a few sentences' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description!: string;
}

export class AddBotDraftDocumentDto {
  @ApiProperty({
    description:
      "A document on the draft's chatbot, uploaded through /v1/chatbots/:id/documents",
  })
  @IsUUID()
  documentId!: string;
}

export class PatchOpDto {
  @ApiProperty({ enum: ['add', 'replace', 'remove'] })
  @IsIn(['add', 'replace', 'remove'])
  op!: 'add' | 'replace' | 'remove';

  @ApiProperty({ example: '/branding/title' })
  @IsString()
  @Matches(/^\/[^\s]*$/)
  @MaxLength(200)
  path!: string;

  @ApiPropertyOptional()
  @IsOptional()
  value?: unknown;
}

export class PatchBotDraftDto {
  @ApiProperty({ enum: ['draft', 'learned'] })
  @IsIn(['draft', 'learned'])
  target!: 'draft' | 'learned';

  @ApiProperty({ type: [PatchOpDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PatchOpDto)
  ops!: PatchOpDto[];

  @ApiProperty({ description: 'The draft version the edit was made on' })
  @IsInt()
  @Min(0)
  version!: number;
}

export class BotDraftMessageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  @ApiPropertyOptional({ description: 'A quick reply the owner chose' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  chip?: string;
}

export class UndoBotDraftDto {
  @ApiProperty()
  @IsUUID()
  eventId!: string;
}

export class PublishBotDraftDto {
  @ApiProperty({ enum: ['public', 'organisation', 'invite'] })
  @IsIn(['public', 'organisation', 'invite'])
  access!: 'public' | 'organisation' | 'invite';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsEmail({}, { each: true })
  emails?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  organisationIds?: string[];

  @ApiPropertyOptional({
    description:
      'The owner confirmed going live although a question they marked Must pass failed (chunk 20d-2)',
  })
  @IsOptional()
  @IsBoolean()
  confirmMustPass?: boolean;

  @ApiPropertyOptional({
    description:
      'Publish although fewer than 70% of the non-safety checkup questions passed (Q3-fast); the owner has seen the score. Safety questions still have to pass.',
  })
  @IsOptional()
  @IsBoolean()
  publishAnyway?: boolean;

  @ApiPropertyOptional({
    description:
      'Ask the safety questions that failed once more (Q4 A0), after a recheck that still failed or could not finish. Without it, publishing again reports the last recheck.',
  })
  @IsOptional()
  @IsBoolean()
  recheckSafety?: boolean;
}

/** "Choose pages" (chunk 20a-2): path patterns; no includes means every page. */
export class PageChoiceDto {
  @ApiProperty({ type: [String], example: ['/services'] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  include!: string[];

  @ApiProperty({ type: [String], example: ['/blog'] })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  exclude!: string[];
}

/** "This isn't right for my business" in setup (Q4 A3). */
export class CorrectBotDraftPackDto {
  @ApiProperty({ description: 'The pack to use: a safety pack id' })
  @IsString()
  @MaxLength(32)
  pack!: string;

  @ApiPropertyOptional({
    description:
      'Why, required for a less strict pack (at least 10 characters)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}

import type { StartCardsChoice } from '../bot-page/start-cards';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import {
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { BotImageKind } from '../entity/bot-image.entity';
import { BOT_PAGE_BOUNDS, HEX_COLOUR } from '../type/bot-page.type';
import {
  BUBBLE_COLOURS,
  PAGE_FONTS,
  PAGE_PRESETS,
  PAGE_THEMES,
  type BubbleColour,
  type PageFont,
  type PagePreset,
  type PageTheme,
} from '../type/page-look';

export class UploadBotImageDto {
  @ApiProperty({ enum: BotImageKind })
  @IsEnum(BotImageKind)
  kind!: BotImageKind;

  @ApiPropertyOptional({
    description: 'Alt text; a default is used when empty',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  alt?: string;
}

export class UpdateBotImageDto {
  @ApiProperty()
  @IsString()
  @MaxLength(300)
  alt!: string;
}

/**
 * Look fields retired in stage 7. Stored values stay (inert); a request that sends any of them is
 * refused (400 `look_field_retired`), so a stale client can't silently think it changed them.
 */
export const RETIRED_BRAND_FIELDS = [
  // CP1 replaced it with `font`; `theme` and `coverImage` came back (approved 7 Dec).
  'headingStyle',
  'shareImage',
  'landingImages',
  'peoplePhotos',
] as const;

/**
 * A change to the page's look: only the fields sent change. Stage 7: the logo, one accent colour
 * and a short welcome line. CP1 adds the preset and the controls on top of it: font, light or dark,
 * a cover, the assistant's picture, a welcome picture or sound, and the website bubble. Image ids
 * are `bot_images` ids of this bot (null removes). `accentContrast` is computed, never accepted; an
 * accent no text reads on is refused (400 `colour_unreadable`).
 */
export class UpdateBotPageBrandDto {
  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  logo?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '#C4512D' })
  @IsOptional()
  @Matches(HEX_COLOUR, { message: 'The colour must look like #264D8E' })
  accent?: string | null;

  @ApiPropertyOptional({ description: 'One short welcome line (stage 7)' })
  @IsOptional()
  @IsString()
  @MaxLength(BOT_PAGE_BOUNDS.maxWelcomeChars)
  welcome?: string;

  @ApiPropertyOptional({ enum: PAGE_PRESETS, description: 'CP1' })
  @IsOptional()
  @IsIn(PAGE_PRESETS)
  preset?: PagePreset;

  @ApiPropertyOptional({
    enum: PAGE_FONTS,
    nullable: true,
    description: "CP1: null for the preset's font",
  })
  @IsOptional()
  @IsIn([...PAGE_FONTS, null])
  font?: PageFont | null;

  @ApiPropertyOptional({ enum: PAGE_THEMES, description: 'CP1' })
  @IsOptional()
  @IsIn(PAGE_THEMES)
  theme?: PageTheme;

  @ApiPropertyOptional({ nullable: true, description: 'CP1' })
  @IsOptional()
  @IsUUID()
  coverImage?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: "CP1: the assistant's picture",
  })
  @IsOptional()
  @IsUUID()
  avatar?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'CP1: an image or audio item of "What it can send"',
  })
  @IsOptional()
  @IsUUID()
  welcomeMediaId?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'The start cards of a new chat: `{ cards, person }`, or null for the automatic ones',
  })
  @IsOptional()
  @IsObject()
  startCards?: StartCardsChoice | null;

  @ApiPropertyOptional({ enum: BUBBLE_COLOURS, description: 'CP1' })
  @IsOptional()
  @IsIn(BUBBLE_COLOURS)
  bubbleColour?: BubbleColour;

  @ApiPropertyOptional({ enum: ['left', 'right'], description: 'CP1' })
  @IsOptional()
  @IsIn(['left', 'right'])
  bubblePosition?: 'left' | 'right';

  @ApiPropertyOptional({ description: 'CP1: the words on the bubble' })
  @IsOptional()
  @IsString()
  @MaxLength(BOT_PAGE_BOUNDS.maxWidgetLabelChars)
  bubbleLabel?: string;
}

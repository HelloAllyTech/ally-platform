import type { BotPageSettings } from '../type/bot-page.type';
import type { UpdateBotPageBrandDto } from '../dto/bot-image.dto';
import {
  parseStartCardsChoice,
  StartCardsInvalid,
  type StartCardsChoice,
} from './start-cards';
import {
  BubbleColour,
  COLOUR_REFUSED,
  DEFAULT_PRESET,
  HEX,
  PRESET_DEFAULTS,
  PageFont,
  PagePreset,
  PageTheme,
  isBubbleColour,
  isFont,
  isPreset,
  isTheme,
  textOnColour,
} from '../type/page-look';

/**
 * CP1: the whole look as one value. It is what the working copy stages (`pageLook`, published by
 * Publish changes) and what the owner's Look tab edits. The assistant's name and the suggested
 * questions are edited on the same tab but are their own staged fields, as before.
 */
export interface PageLook {
  preset: PagePreset;
  /** The colour shown, as the owner chose it; null for the preset's. */
  accent: string | null;
  font: PageFont | null;
  theme: PageTheme;
  logo: string | null;
  coverImage: string | null;
  avatar: string | null;
  welcome: string;
  welcomeMediaId: string | null;
  bubbleColour: BubbleColour;
  bubblePosition: 'left' | 'right';
  bubbleLabel: string;
  /** The owner's choice of start cards; null for the automatic ones. */
  startCards: StartCardsChoice | null;
}

/**
 * The look a page has now. A page saved before CP1 has no preset: it reads as Minimal with the
 * colour it shows today (the stored contrast-corrected copy) and its logo, light, with no cover,
 * whatever inert theme or cover it stored before stage 7.
 */
export function lookOf(settings: BotPageSettings): PageLook {
  const brand = settings.brand;
  const cp1 = isPreset(brand.preset);
  const preset = cp1 ? (brand.preset as PagePreset) : DEFAULT_PRESET;
  const shown =
    brand.accentContrast ??
    brand.accent ??
    (cp1 ? null : settings.branding.accentColour) ??
    null;
  const accent =
    shown &&
    HEX.test(shown) &&
    shown.toUpperCase() !== PRESET_DEFAULTS[preset].accent
      ? shown.toUpperCase()
      : null;
  return {
    preset,
    accent,
    font: cp1 && isFont(brand.font) ? brand.font : null,
    theme: cp1 && isTheme(brand.theme) ? brand.theme : 'light',
    logo: brand.logo ?? null,
    coverImage: cp1 ? (brand.coverImage ?? null) : null,
    avatar: cp1 ? (brand.avatar ?? null) : null,
    welcome: settings.branding.welcome ?? '',
    welcomeMediaId: cp1 ? (brand.welcomeMediaId ?? null) : null,
    bubbleColour:
      cp1 && isBubbleColour(brand.bubbleColour) ? brand.bubbleColour : 'brand',
    bubblePosition: settings.widget.position === 'left' ? 'left' : 'right',
    bubbleLabel: settings.widget.label,
    startCards: storedStartCards(brand.startCards),
  };
}

/** A stored choice, or null (automatic) when it's absent or no longer valid. */
function storedStartCards(value: unknown): StartCardsChoice | null {
  try {
    return parseStartCardsChoice(value);
  } catch {
    return null;
  }
}

/** A whole look as a brand change (Publish changes writes every field). */
export function brandChangeOf(look: PageLook): UpdateBotPageBrandDto {
  return { ...look };
}

/** A staged value from the working copy, checked field by field; throws on anything else. */
export function parsePageLook(value: unknown): PageLook {
  const v = (value ?? {}) as Record<string, unknown>;
  const fail = (field: string): never => {
    throw new PageLookInvalid(field);
  };
  const uuidOrNull = (key: string): string | null => {
    const x = v[key];
    if (x === null || x === undefined) return null;
    return typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x) ? x : fail(key);
  };
  if (!isPreset(v.preset)) fail('preset');
  if (
    v.accent !== null &&
    v.accent !== undefined &&
    (typeof v.accent !== 'string' || !HEX.test(v.accent))
  )
    fail('accent');
  // The same rule as saving the look directly, so a staged colour never fails at Publish changes.
  if (typeof v.accent === 'string' && !textOnColour(v.accent)) {
    throw new PageLookInvalid('accent', COLOUR_REFUSED);
  }
  if (v.font !== null && v.font !== undefined && !isFont(v.font)) fail('font');
  if (!isTheme(v.theme)) fail('theme');
  if (typeof v.welcome !== 'string') fail('welcome');
  if (!isBubbleColour(v.bubbleColour)) fail('bubbleColour');
  if (v.bubblePosition !== 'left' && v.bubblePosition !== 'right')
    fail('bubblePosition');
  if (typeof v.bubbleLabel !== 'string') fail('bubbleLabel');
  let startCards: StartCardsChoice | null = null;
  try {
    startCards = parseStartCardsChoice(v.startCards);
  } catch (error) {
    if (error instanceof StartCardsInvalid) {
      throw new PageLookInvalid('startCards', error.message);
    }
    throw error;
  }
  return {
    preset: v.preset as PagePreset,
    accent: v.accent ? String(v.accent).toUpperCase() : null,
    font: (v.font as PageFont | null | undefined) ?? null,
    theme: v.theme as PageTheme,
    logo: uuidOrNull('logo'),
    coverImage: uuidOrNull('coverImage'),
    avatar: uuidOrNull('avatar'),
    welcome: String(v.welcome),
    welcomeMediaId: uuidOrNull('welcomeMediaId'),
    bubbleColour: v.bubbleColour as BubbleColour,
    bubblePosition: v.bubblePosition as 'left' | 'right',
    bubbleLabel: String(v.bubbleLabel),
    startCards,
  };
}

export class PageLookInvalid extends Error {
  constructor(
    readonly field: string,
    message = `The look's "${field}" isn't valid.`,
  ) {
    super(message);
  }
}

import type { StartCardsChoice } from '../bot-page/start-cards';
import { randomBytes } from 'crypto';
import { PrechatFieldType } from '../enum/bot-page.enum';
import type { BubbleColour, PageFont, PagePreset } from './page-look';

/** How the page looks. Every string here is shown to visitors as text, never as HTML. */
export interface BotPageBranding {
  /** An https URL (an upload to the assets bucket, or one the owner pasted). */
  logoUrl: string | null;
  /** `#RRGGBB`. */
  accentColour: string;
  title: string;
  subtitle: string;
  /** The name on the bot's replies. */
  assistantName: string;
  /** Null: the assistant's initials. */
  avatarUrl: string | null;
  /** One line under the cover, for example "Not a crisis service". */
  disclaimer: string;
  /** A privacy or website link in the footer. */
  footerLink: { label: string; url: string } | null;
  /**
   * Stage 7: one short welcome line, the only words the owner sets on the page besides its name.
   * `subtitle`, `avatarUrl`, `disclaimer` and `footerLink` above are kept in storage but no longer
   * accepted or shown (the fixed crisis notice owns the disclaimer). Absent on pages saved before.
   */
  welcome?: string;
}

/** One question asked before the first message. */
export interface PrechatField {
  /** Stable across edits, so stored answers keep pointing at their question. */
  id: string;
  label: string;
  type: PrechatFieldType;
  required: boolean;
  /** CHOICE only. */
  options?: string[];
  /** CONSENT only: the wording the visitor agrees to, stored with their answer. */
  consentText?: string;
}

export interface BotPageLimits {
  messagesPerVisitorPerHour: number;
  /** Stage 7: one person's messages per day (the chatbot's day, Asia/Kolkata by default). */
  messagesPerVisitorPerDay: number;
  maxMessageChars: number;
  dailyCapPerBot: number;
}

export type BotPageLanguage = 'en' | 'hi' | 'auto';

export const HEADING_STYLES = ['classic', 'modern', 'friendly'] as const;
export type HeadingStyle = (typeof HEADING_STYLES)[number];
export const BRAND_THEMES = ['light', 'dark', 'auto'] as const;
export type BrandTheme = (typeof BRAND_THEMES)[number];

/**
 * The page's look (chunk 20d, DESIGN.md §7): images by `bot_images` id, the owner's colour and its
 * contrast-corrected copy, heading style and theme. Beside `branding`, which keeps the words; the
 * public view derives `branding.logoUrl` and `branding.accentColour` from this when it is set.
 */
export interface BotPageBrand {
  logo: string | null;
  /** The owner's colour, as chosen. Null: `branding.accentColour`. */
  accent: string | null;
  /** `accent` darkened until white text on it reads at 4.5:1. Stored, never sent by a client. */
  accentContrast: string | null;
  headingStyle: HeadingStyle;
  theme: BrandTheme;
  coverImage: string | null;
  shareImage: string | null;
  landingImages: { hero: string | null; gallery: string[] };
  /** A team member's name → image id. */
  peoplePhotos: Record<string, string>;
  /**
   * CP1: the look's preset. Absent on pages saved before CP1, which show as Minimal with their own
   * colour (`accentContrast`, unchanged) and logo.
   */
  preset?: PagePreset;
  /** CP1: the owner's font; absent or null for the preset's. Replaces `headingStyle`. */
  font?: PageFont | null;
  /** CP1: the assistant's picture beside its replies (a `bot_images` id). Null: its initials. */
  avatar?: string | null;
  /** CP1: a picture or sound from "What it can send" (MM1's library), shown on the welcome. */
  welcomeMediaId?: string | null;
  /** CP1: the website bubble's colour: the brand colour, or dark. */
  bubbleColour?: BubbleColour;
  /** The owner's choice of start cards; absent or null for the automatic ones. */
  startCards?: StartCardsChoice | null;
}

const DEFAULT_BOT_PAGE_BRAND: BotPageBrand = {
  logo: null,
  accent: null,
  accentContrast: null,
  headingStyle: 'classic',
  theme: 'light',
  coverImage: null,
  shareImage: null,
  landingImages: { hero: null, gallery: [] },
  peoplePhotos: {},
};

/** Every image id a brand uses. */
export function brandImageIds(brand: BotPageBrand): string[] {
  return [
    brand.logo,
    brand.coverImage,
    brand.shareImage,
    brand.landingImages.hero,
    ...brand.landingImages.gallery,
    ...Object.values(brand.peoplePhotos),
    brand.avatar ?? null,
  ].filter((id): id is string => Boolean(id));
}

/** The website widget (chunk 13): the chat bubble an owner adds to their own site. */
export interface BotPageWidget {
  position: 'right' | 'left';
  /** The bubble's label ("Ask us"). */
  label: string;
  /** Open on its own after this many seconds; null for never. */
  autoOpenSeconds: number | null;
  showOnPhones: boolean;
  /** Where it may open: the owner's domains, normalised (widget-host.ts). Subdomains count. */
  allowedDomains: string[];
}

export const DEFAULT_WIDGET_LABEL = 'Ask us';

const DEFAULT_BOT_PAGE_WIDGET: BotPageWidget = {
  position: 'right',
  label: DEFAULT_WIDGET_LABEL,
  autoOpenSeconds: null,
  showOnPhones: true,
  allowedDomains: [],
};

export interface BotPageSettings {
  branding: BotPageBranding;
  brand: BotPageBrand;
  suggestedQuestions: string[];
  prechat: PrechatField[];
  limits: BotPageLimits;
  language: BotPageLanguage;
  widget: BotPageWidget;
  /**
   * RX1 G2: sign people out when they close the page (a session cookie). Unset means the pack's
   * default: on for a Mental health pack assistant, off otherwise.
   */
  signOutOnClose?: boolean | null;
}

/** Fixed ceilings. A page's own limits can be lower, never higher. */
export const BOT_PAGE_BOUNDS = {
  maxPrechat: 8,
  maxSuggested: 4,
  maxSuggestedChars: 120,
  maxChoiceOptions: 12,
  /** Hard ceiling on one message, whatever the page says. */
  maxMessageChars: 2000,
  maxMessagesPerVisitorPerHour: 200,
  maxMessagesPerVisitorPerDay: 5000,
  /** The page's welcome line (stage 7). */
  maxWelcomeChars: 140,
  maxDailyCapPerBot: 20000,
  /** The longest reply the web channel shows. */
  maxReplyChars: 4000,
  /** Messages returned when a visitor reloads the page. */
  resumeMessages: 50,
  /** The widget's bubble label, and its "open on its own" delay in seconds. */
  maxWidgetLabelChars: 24,
  minWidgetAutoOpenSeconds: 3,
  maxWidgetAutoOpenSeconds: 120,
} as const;

export const DEFAULT_BOT_PAGE_LIMITS: BotPageLimits = {
  messagesPerVisitorPerHour: 60,
  messagesPerVisitorPerDay: 500,
  maxMessageChars: 1000,
  dailyCapPerBot: 2000,
};

export const DEFAULT_ACCENT_COLOUR = '#264D8E';

export const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** Prefilled when the bot's crisis safety net is on (the brief's "Not a crisis service"). */
const CRISIS_DISCLAIMER =
  'This is an automated bot. It is not a crisis service: in an emergency, contact your local emergency number.';

/**
 * Lower-case letters, digits and single hyphens, 3–48 characters, starting and ending with a letter
 * or digit.
 */
export const SLUG_PATTERN =
  /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){1,46}[a-z0-9]$/;

/** Slugs that would read as part of Ally itself, or collide with a route. */
export const RESERVED_SLUGS = new Set([
  'admin',
  'ally',
  'api',
  'app',
  'b',
  'bot',
  'bots',
  'dashboard',
  'help',
  'login',
  'logout',
  'new',
  'privacy',
  'settings',
  'support',
  'terms',
]);

/**
 * The page's address (stage 7): `/chat/<publicId>`. 8 random lower-case letters and digits,
 * assigned by Ally. Older rows may hold 6-12 characters, so lookups accept that range.
 */
export const PUBLIC_ID_PATTERN = /^[a-z0-9]{6,12}$/;
const PUBLIC_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export const PUBLIC_ID_LENGTH = 8;

/** A fresh candidate address; the caller checks it against every public id and slug. */
export function randomPublicId(
  random: (n: number) => Buffer = randomBytes,
): string {
  let out = '';
  while (out.length < PUBLIC_ID_LENGTH) {
    // Rejection sampling over 252 = 7 × 36, so every character is equally likely.
    for (const byte of random(PUBLIC_ID_LENGTH * 2)) {
      if (byte < 252 && out.length < PUBLIC_ID_LENGTH)
        out += PUBLIC_ID_ALPHABET[byte % 36];
    }
  }
  return out;
}

/** A suggested slug from a bot's name: "Mehta Clinic!" → "mehta-clinic". */
export function slugFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug.length >= 3 ? slug : `${slug || 'bot'}-chat`;
}

/**
 * What a page shows before its owner has changed anything, built from the bot. Stored settings are
 * merged over this field by field, so a page saved before a field existed still has a value.
 */
export function defaultBotPageSettings(bot: {
  name: string;
  persona?: { displayName?: string | null } | null;
  crisisSafetyOn: boolean;
}): BotPageSettings {
  return {
    branding: {
      logoUrl: null,
      accentColour: DEFAULT_ACCENT_COLOUR,
      title: bot.name,
      subtitle: '',
      assistantName: bot.persona?.displayName?.trim() || bot.name,
      avatarUrl: null,
      disclaimer: bot.crisisSafetyOn ? CRISIS_DISCLAIMER : '',
      footerLink: null,
      welcome: '',
    },
    brand: {
      ...DEFAULT_BOT_PAGE_BRAND,
      landingImages: { hero: null, gallery: [] },
      peoplePhotos: {},
    },
    suggestedQuestions: [],
    prechat: [],
    limits: { ...DEFAULT_BOT_PAGE_LIMITS },
    language: 'auto',
    widget: { ...DEFAULT_BOT_PAGE_WIDGET, allowedDomains: [] },
  };
}

export function mergeBotPageSettings(
  defaults: BotPageSettings,
  stored: Partial<BotPageSettings> | null | undefined,
): BotPageSettings {
  return {
    branding: { ...defaults.branding, ...(stored?.branding ?? {}) },
    brand: {
      ...defaults.brand,
      ...(stored?.brand ?? {}),
      landingImages: {
        ...defaults.brand.landingImages,
        ...(stored?.brand?.landingImages ?? {}),
      },
    },
    suggestedQuestions:
      stored?.suggestedQuestions ?? defaults.suggestedQuestions,
    prechat: stored?.prechat ?? defaults.prechat,
    limits: { ...defaults.limits, ...(stored?.limits ?? {}) },
    language: stored?.language ?? defaults.language,
    widget: { ...defaults.widget, ...(stored?.widget ?? {}) },
  };
}

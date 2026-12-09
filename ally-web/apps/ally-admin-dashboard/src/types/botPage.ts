import type {
  BotPageAccess,
  BotPageBranding,
  BotPageLanguage,
  BrandTheme,
  HeadingStyle,
  OwnCardIcon,
  PrechatField,
  StartCard,
} from "../botPage/types";

export type {
  OwnCardIcon,
  StartCard,
  BotPageAccess,
  BotPageBranding,
  BotPageLanguage,
  BrandTheme,
  HeadingStyle,
  PrechatField,
};

/** The page's look (chunk 20d, ally-be `BotPageBrand`): images by id, colour, style, theme. */
export interface BotPageBrand {
  logo: string | null;
  accent: string | null;
  /** Computed by ally-be; never sent. */
  accentContrast: string | null;
  headingStyle: HeadingStyle;
  theme: BrandTheme;
  coverImage: string | null;
  shareImage: string | null;
  landingImages: { hero: string | null; gallery: string[] };
  peoplePhotos: Record<string, string>;
  /** CP1: absent on pages saved before it (they show as Minimal). */
  preset?: PagePreset;
  font?: PageFont | null;
  avatar?: string | null;
  welcomeMediaId?: string | null;
  bubbleColour?: "brand" | "ink";
}

/** CP1: the chat page's presets and fonts (ally-be `chatbot/type/page-look.ts`). */
export type PagePreset = "calm" | "warm" | "clinic" | "bold" | "minimal";
export type PageFont = "clean" | "plain" | "classic" | "friendly" | "rounded";

/**
 * CP1: the whole look as one value: the working copy's `pageLook` once the assistant is live, and
 * the page view's `look` (what people see now).
 */
export interface PageLook {
  preset: PagePreset;
  /** The owner's colour; null for the preset's. */
  accent: string | null;
  font: PageFont | null;
  theme: BrandTheme;
  logo: string | null;
  coverImage: string | null;
  avatar: string | null;
  welcome: string;
  welcomeMediaId: string | null;
  bubbleColour: "brand" | "ink";
  bubblePosition: "left" | "right";
  bubbleLabel: string;
  /** The owner's choice of start cards; null (or absent from older servers) for the automatic ones. */
  startCards?: StartCardsChoice | null;
}

/** One card the owner chose, in their order. */
export type ChosenStartCard =
  | { type: "list"; key: string }
  | { type: "file"; mediaId: string }
  | { type: "own"; title: string; sub: string; send: string; icon: OwnCardIcon };

/** Share → Chat page → Look → Start cards: the owner's cards, and whether "Talk to a person" shows. */
export interface StartCardsChoice {
  cards: ChosenStartCard[];
  person: boolean;
}

export type BotImageKind = "logo" | "cover" | "share" | "landing" | "person" | "avatar";

/** `GET /v1/chatbots/:id/images`: an image with short-lived signed URLs. */
export interface BotImageView {
  id: string;
  kind: BotImageKind;
  alt: string;
  fileName: string;
  width: number;
  height: number;
  status: "attached" | "detached" | "purged";
  urls: { 256: string; 768: string; 1600: string };
}

export type BotPageStatus = "off" | "on";

export interface BotPageLimits {
  messagesPerVisitorPerHour: number;
  /** Stage 7: one person's messages per day. Absent on pages saved before it. */
  messagesPerVisitorPerDay?: number;
  maxMessageChars: number;
  dailyCapPerBot: number;
}

export interface BotPageSettings {
  branding: BotPageBranding;
  brand: BotPageBrand;
  suggestedQuestions: string[];
  prechat: PrechatField[];
  limits: BotPageLimits;
  language: BotPageLanguage;
  /** The website bubble (chunk 13); its position and words are part of CP1's Look. */
  widget?: { position: "left" | "right"; label: string };
}

/** `GET /v1/chatbots/:id/page`: the page, or its defaults before the first save. */
export interface BotPageView {
  saved: boolean;
  status: BotPageStatus;
  /** The legacy link's key; never shown or editable (stage 7). */
  slug: string;
  /** The page's address, `/chat/<publicId>`, assigned by Ally; null until the first save. */
  publicId?: string | null;
  access: BotPageAccess;
  settings: BotPageSettings;
  /** The page's address (stage 7: `<chat URL>/<publicId>`); empty until the first save. */
  link: string;
  publicAllowed: boolean;
  live: { ok: boolean; reason?: "page_off" | "bot_not_live" | "public_blocked" | "platform_off" };
  dailyCapReached: boolean;
  /** CP1: the published look. Absent from servers before CP1. */
  look?: PageLook;
  /** CP1: the page shows a helpline's full crisis block (else the compact line). */
  helplineCrisis?: boolean;
  /** Every automatic start card, uncapped: what the owner can choose from. */
  startCardOptions?: StartCard[];
}

/** A bot page conversation's pre-chat answers, as stored on it. */
export interface BotPageIntake {
  completedAt: string;
  answers: { id: string; label: string; type: string; value: string }[];
  consents: { id: string; text: string; acceptedAt: string }[];
}

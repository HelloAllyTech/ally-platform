import type { FontId, PresetId } from "./look/presets";

/** What ally-be's public bot page API returns (ally-be `bot-page-public.service.ts`). */

export type BotPageAccess = "public" | "organisation" | "invite";
export type PrechatFieldType = "text" | "email" | "phone" | "choice" | "date" | "consent";
export type BotPageLanguage = "en" | "hi" | "auto";

/** An image on the public image route, with its sizes (chunk 20d). */
export interface PublicImage {
  src: string;
  srcset: string;
  width: number;
  height: number;
  alt: string;
}

export type HeadingStyle = "classic" | "modern" | "friendly";
export type BrandTheme = "light" | "dark" | "auto";

/** CP1: the welcome's picture or sound, from "What it can send" (a link signed for an hour). */
export interface WelcomeMedia {
  kind: "image" | "audio";
  title: string;
  url: string;
  alt: string | null;
  caption: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

/**
 * How the page looks: ally-be sends it inside `branding` as `look`. CP1: a preset plus the
 * owner's controls. A server from before CP1 sends only `accent` and `logo` (light, Minimal).
 */
export interface BrandLook {
  /** The colour fills are painted with (buttons, the person's messages). Never text. */
  accent: string;
  /** CP1: the text colour on `accent`, white or near-black. Absent from older servers. */
  onAccent?: string;
  logo: PublicImage | null;
  /** CP1. */
  preset?: PresetId;
  /** CP1: the owner's font or the preset's. */
  font?: FontId;
  /** CP1 brought it back: light, dark or follow the device. */
  theme?: BrandTheme;
  /** CP1 brought it back. */
  cover?: PublicImage | null;
  /** CP1: the assistant's picture beside its replies. */
  avatar?: PublicImage | null;
  /** CP1. */
  welcomeMedia?: WelcomeMedia | null;
  /** Retired in stage 7 (CP1 replaced it with `font`): no longer sent or used. */
  headingStyle?: HeadingStyle;
}

/** Stage 7: the look is the name, the logo, one accent colour and a short welcome line. */
export interface BotPageBranding {
  logoUrl: string | null;
  accentColour: string;
  title: string;
  assistantName: string;
  /** The owner's accent as chosen (stage 7). */
  accent?: string;
  /** The accent corrected for white text; the same as `accentColour` (stage 7). */
  accentContrast?: string;
  /** One short welcome line; empty or absent when none (stage 7). */
  welcome?: string;
  /** Retired in stage 7: ally-be no longer sends it and the page ignores it. */
  subtitle?: string;
  /** Retired in stage 7: ally-be no longer sends it and the page ignores it. */
  avatarUrl?: string | null;
  /** Retired in stage 7 (the fixed crisis information owns it): never shown. */
  disclaimer?: string;
  /** Retired in stage 7: never shown. */
  footerLink?: { label: string; url: string } | null;
  /** Absent from pages served before chunk 20d. */
  look?: BrandLook;
}

export interface PrechatField {
  id: string;
  label: string;
  type: PrechatFieldType;
  required: boolean;
  options?: string[];
  consentText?: string;
}

/**
 * What a new chat offers to do, as cards above the questions (ally-be `start-cards.ts`): built from
 * the lists the assistant can use and the files it can send. The page words each one.
 */
export type StartCardMedia = "image" | "video" | "audio" | "document";
export type OwnCardIcon =
  | "chat"
  | "info"
  | "star"
  | "calendar"
  | "phone"
  | "location"
  | "tag"
  | "document";

export type StartCard =
  /** `key`: the list's own key (absent from older servers). */
  | { kind: "book" | "callback" | "request" | "browse"; list: string; key?: string }
  | { kind: "media"; media: StartCardMedia; title: string | null }
  /** The owner's choice of one file; `image` shows a photo on the card. */
  | { kind: "file"; media: StartCardMedia; title: string; image: string | null }
  /** The owner's own card: its words, the message a tap sends, and an icon. */
  | { kind: "own"; title: string; sub: string; send: string; icon: OwnCardIcon };

export interface PublicBotPage {
  /** The legacy link's key. */
  slug: string;
  /**
   * WA-C §4: "Continue with WhatsApp" (invite pages that list phones), and "Chat on WhatsApp
   * instead" (the assistant's own number, no sign-in). Absent when neither applies.
   */
  whatsapp?: { signIn: boolean; chatLink: string | null };
  /** The page's address, `/chat/<publicId>` (stage 7). Absent from older servers. */
  publicId?: string;
  access: BotPageAccess;
  branding: BotPageBranding;
  suggestedQuestions: string[];
  /** The start cards; absent from older servers. */
  startCards?: StartCard[];
  /** Whether "Talk to a person" is one of the cards (the owner can turn it off). Absent: yes. */
  startPerson?: boolean;
  /** BT1: English / हिंदी / Hinglish at the start; a tap sends its fixed request. */
  languageChoice?: { label: string; text: string }[];
  prechat: PrechatField[];
  maxMessageChars: number;
  language: BotPageLanguage;
  turnstileSiteKey: string | null;
  /**
   * The chatbot's own crisis numbers, when the public view returns them (stage 6). The sign-in
   * screen always shows the findahelpline.com link; these come first when set.
   */
  crisis?: {
    numbers?: string | null;
    helplineUrl?: string | null;
    /** UX2 stop 2: not a helpline, so one compact line with the full block a tap away. */
    compact?: boolean;
  };
  /** The fixed notice that an AI and people may read this chat; shown at the start of every conversation. */
  notice?: string;
  /** The safety pack's required disclaimer, or null. The free-text `branding.disclaimer` stays retired. */
  disclaimer?: string | null;
}

export type BlockedState = "OUT_OF_CREDITS" | "REMOVED_FROM_LIST";

export interface PublicSession {
  state: "ready" | "needs_email" | "needs_code";
  intakeDone: boolean;
  signedInAs: string | null;
  /** WA-C §4: their first name, after signing in by WhatsApp ("You're in, Rohan"). */
  signedInName?: string | null;
  /** In the website widget, only when its cookie check failed: held in memory (chunk 13). */
  visitorToken?: string;
  /**
   * CR4: a signed-in invited person's own share of the assistant's budget. Null (or absent on an
   * older server) for visitors and public pages, who have no share.
   */
  share?: PublicShare | null;
}

/** CR4: what is left of an invited person's share. Never dollars. */
export interface PublicShare {
  /** Percent left, 0-100, with up to 2 decimals. */
  pctLeft: number;
  usedUp: boolean;
  /** The business name, for "Please ask {organisation} to add more." */
  organisation: string;
}

export interface PublicCitation {
  title: string;
  url: string | null;
  /** MD1: "p. 4" or "pp. 4-5", on a care-team assistant only. */
  pages?: string;
}

/**
 * MM1: a file the assistant sent with a reply, from the owner's library. Its links are signed for
 * an hour; the caption and photo description are the owner's words.
 */
export interface PublicMedia {
  id: string;
  kind: "image" | "video" | "audio" | "document";
  title: string;
  caption: string | null;
  alt: string | null;
  /** The main file (image: JPEG; video: MP4; audio: M4A; a PDF). */
  url: string;
  /** Images: a WebP 1600 px wide, to show on the page. */
  pageUrl: string | null;
  /** Videos: the poster, a WebP. */
  posterUrl: string | null;
  fileName: string;
  /** Already worded for the person, e.g. "240 KB". */
  size: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface PublicMessage {
  id: string;
  /** `agent_human`: a team member replying from the inbox (chunk 11a). */
  role: "user" | "assistant" | "agent_human";
  /** For a team member's reply: "{first name} from {business}", or the business. */
  sender?: string;
  text: string;
  citations: PublicCitation[];
  createdAt: string;
  /** "Was this helpful?" shows under it (chunk Q2a); never on a crisis reply. */
  rateable?: boolean;
  /** S-168: the visitor's own rating of it, so a resumed chat shows the thumb still pressed. */
  rating?: "up" | "down";
  /** CP1: a crisis reply, drawn in the fixed crisis style. */
  crisis?: boolean;
  /** TF1 round 2 (Sahyog N-11): the card and parts the reply showed, drawn again after a reload. */
  confirmation?: PublicConfirmation;
  parts?: ReplyParts;
  /** MM1: the file sent with an assistant's reply. */
  media?: PublicMedia;
}

export interface PublicFinal {
  reply: string;
  citations: PublicCitation[];
  messageId: string;
  conversationId: string;
  rateable?: boolean;
  /** CP1: a crisis reply, drawn in the fixed crisis style. */
  crisis?: boolean;
  /** A team member has this chat (chunk 11a): no reply now; theirs arrives on the visitor stream. */
  held?: boolean;
  /**
   * The turn got the fixed notification and no model run (stage 6): out of credits, or the person
   * is not on the chatbot's list. `reply` is the server's fixed text; the page words its own when
   * that is empty.
   */
  blocked?: BlockedState;
  /** What the assistant did for this reply (chunk 6b); absent for a crisis or Safety reply. */
  steps?: PublicStep[];
  /** A booking or change made in this reply, from the stored record (chunk 6b). */
  confirmation?: PublicConfirmation;
  /** BT1: chips and cards built from what the assistant looked up or is about to write. */
  parts?: ReplyParts;
  /** TF1 round 2 (Saathi B-2): the name this reply saved, for "Your name: … · Remove". */
  name?: string;
  /** UX2 (§8): the memory consent question, as its own card with two buttons. */
  /** FX1 N27: `yes` and `no` only on a question; a notice that memory is on has neither. */
  consent?: { messageId: string; text: string; yes?: string; no?: string };
  /** MM1: a file from the owner's library, shown under the reply. */
  media?: PublicMedia;
}

/**
 * Something to tap (BT1). Its label is the server's own fixed text or an entry's title; its token
 * goes back with the label as the message, and counts once, for 30 minutes, in this chat only.
 */
export interface TapButton {
  kind: "choose" | "confirm" | "change" | "cancel" | "move" | "keep" | "ask";
  label: string;
  token: string;
}

/** One entry as a card (BT1): an offer to confirm, or one entry of a list. */
export interface PartCard {
  list: string;
  title: string;
  details: { label: string; value: string }[];
}

/** What a reply carries beside its text (BT1), never built from the reply's words. */
export interface ReplyParts {
  /** Entries to pick from a lookup, with their day and time. */
  choices?: { list: string; options: TapButton[] };
  /** One entry of a list (a service, a way to give, the latest update). */
  entry?: PartCard;
  /** A write waiting for the person's yes: the card, Confirm and Change (or Keep it). */
  offer?: {
    question: string;
    action: "create" | "update" | "cancel";
    card: PartCard;
    buttons: TapButton[];
    testOnly?: string;
  };
  /** Cancel and Move on the done card. */
  done?: { buttons: TapButton[]; testOnly?: string };
  /** Up to 3 starter questions after an answer. */
  suggestions?: TapButton[];
}

/**
 * One step of what the assistant is doing or did (chunk 6b). `label` is a list's name, or the day
 * and time a booking is for; never an id, a tool's name or what was searched for.
 */
export interface PublicStep {
  kind: "search" | "find" | "create" | "update" | "cancel" | "hand_over" | "writing";
  label?: string;
}

/** The card under a reply that booked or changed something (chunk 6b). */
export interface PublicConfirmation {
  action: "create" | "update" | "cancel";
  list: string;
  title: string;
  details: { label: string; value: string }[];
  /** What happened, by what the list is for (Q4 G5). Older servers don't send it. */
  headline?: CardHeadline;
}

export type CardHeadline =
  | "booked"
  | "registered"
  | "callback"
  | "application"
  | "order"
  | "request"
  | "sent"
  | "saved"
  | "changed"
  | "cancelled";

/** What the visitor stream carries (chunk 11a). */
export type VisitorEvent =
  | { type: "hello"; conversationId: string | null; by: "assistant" | "person" }
  | {
      type: "message";
      id: string;
      role: "assistant" | "agent_human";
      text: string;
      sender?: string;
      createdAt: string;
    }
  | { type: "state"; by: "assistant" | "person"; text?: string };

/** A visitor's rating of one answer (chunk Q2a). */
export interface AnswerFeedback {
  rating: "up" | "down";
  reason?: "wrong_info" | "not_answered" | "other";
  note?: string;
}

/** What the agent is doing, as a code the page words itself (3c's status codes). */
export type StatusCode = "thinking" | "searching" | "found" | "checking" | "rewriting" | "writing";

/** ally-be's `ErrorCode` values for the bot page. */
export type BotPageErrorCode =
  | "BOT_PAGE_NOT_FOUND"
  | "BOT_PAGE_BOT_CHECK_FAILED"
  | "BOT_PAGE_START_AGAIN"
  | "BOT_PAGE_NOT_ALLOWED"
  | "BOT_PAGE_CODE_WRONG"
  | "BOT_PAGE_CODE_EXPIRED"
  | "BOT_PAGE_CODE_TOO_MANY"
  | "BOT_PAGE_EMAIL_UNAVAILABLE"
  | "BOT_PAGE_THROTTLED"
  | "BOT_PAGE_BUSY_UNAVAILABLE"
  | "BOT_PAGE_MESSAGE_TOO_LONG"
  | "BOT_PAGE_INTAKE_REQUIRED"
  | "BOT_PAGE_INTAKE_INVALID"
  | "BOT_PAGE_HOST_NOT_ALLOWED"
  | "BOT_PAGE_OUT_OF_CREDITS"
  | "BOT_PAGE_NOT_ON_LIST"
  | "NETWORK"
  | "INTERNAL";

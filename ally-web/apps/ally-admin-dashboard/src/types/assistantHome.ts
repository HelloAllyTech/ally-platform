import type { BotPageAccess, BotPageLanguage, BotPageLimits, PrechatField } from "./botPage";
import type { ChatbotAccessMode } from "./chatbots";

/** The assistant home's fields (ally-be `bot-draft/home/home-fields.ts`), each with its value's type. */
export interface HomeFieldValues {
  name: string;
  assistantName: string;
  introduction: string;
  tone: string;
  instructions: string;
  declineText: string;
  disclaimer: string;
  crisisText: string;
  /** What customers get while it is archived or paused (600 characters; crisis info is always added). */
  archivedMessage: string;
  suggestedQuestions: string[];
  prechat: PrechatField[];
  pageLimits: BotPageLimits;
  language: BotPageLanguage;
  busyText: string;
  pageStatus: "on" | "off";
  pageAccess: BotPageAccess;
  unknownNumberText: string;
  unsupportedMediaText: string;
  /** Topics the owner asked it not to talk about (chunk 20a-2), up to 10. */
  avoidTopics: string[];
  /** When someone asks for a person (chunk 11a). */
  handover: HandoverSettings;
  /** The website widget (chunk 13). */
  widget: WidgetSettings;
  /** RX1 G2: sign people out when they close the chat page. */
  signOutOnClose: boolean;
  /** Who can message it on WhatsApp (chunk 20d-2). */
  whatsappAccess: ChatbotAccessMode;
  /** Remember people between chats (chunk 8a), and what it never remembers. */
  memory: MemorySettings;
  /** Where the business is (chunk 6b): an IANA time zone, Asia/Kolkata until the owner picks one. */
  timeZone: string;
}

/**
 * Memory (chunk 8a): off by default. `defaults` are every bot's and the safety pack's, shown and
 * never removable; `neverStore` is the owner's own lines, up to 20.
 */
export interface MemorySettings {
  on: boolean;
  neverStore: string[];
  defaults: string[];
}

export interface WidgetSettings {
  position: "right" | "left";
  label: string;
  /** Open on its own after this many seconds (3–120); null for never. */
  autoOpenSeconds: number | null;
  showOnPhones: boolean;
  /** The owner's websites, as ally-be normalised them; subdomains count. */
  allowedDomains: string[];
}

export interface HandoverSettings {
  replyWithin: string;
  hours: { timeZone: string; days: number[]; from: string; to: string } | null;
  autoHandBackHours: number;
  emailAfterMinutes: number;
  showFirstName: boolean;
}

export type HomeFieldName = keyof HomeFieldValues;

/** A field's value and the version a save of it must be based on. */
export interface HomeFieldState<T> {
  value: T;
  version: string;
}

export interface FactCorrection {
  text: string;
  originalText: string;
  appliedTo: "page" | "notes";
  documentId: string | null;
  notesDocumentId: string | null;
  pageHash: string | null;
  at: string;
}

export interface HomeFact {
  id: string;
  section: string;
  text: string;
  sourceUrl: string;
  sourceTitle?: string | null;
  byOwner?: boolean;
  correction?: FactCorrection;
  version: string;
}

export interface SafetyRule {
  id: string;
  text: string;
  fixed: boolean;
}

export interface HomeSafety {
  pack: {
    id: string;
    name: string;
    industryLabel: string;
    always: string[];
    never: string[];
    atRisk: string[];
  } | null;
  rules: SafetyRule[];
  version: string;
  /** What someone who may be at risk is sent when the owner hasn't written their own (20d-2). */
  atRiskReply?: string | null;
  /** The packs the owner may switch to (Q3-fast), each marked less strict than the current or not. */
  choices?: { id: string; name: string; summary: string; lessStrict: boolean }[];
  /** The owner's last change of the pack (Q3-fast). */
  packChange?: PackChange | null;
}

export interface PackChange {
  from: string | null;
  to: string;
  reason: string | null;
  lessStrict: boolean;
  at: string;
}

export interface AssistantHomeView {
  canEdit: boolean;
  fields: { [K in HomeFieldName]: HomeFieldState<HomeFieldValues[K]> };
  safety: HomeSafety;
  facts: HomeFact[];
  /** Days since the oldest source was read; null with no sources. */
  knowledgeStaleDays?: number | null;
  /** True past 30 days: the Overview offers "Read again". */
  knowledgeStaleNudge?: boolean;
  /** The assistant's own source read longest ago: what "Read again" reads. */
  knowledgeStaleDocumentId?: string | null;
}

export type RuleChange =
  | { op: "add"; text: string }
  | { op: "edit"; id: string; text: string }
  | { op: "remove"; id: string };

/** A save refused because the field changed since: what it says now. */
export interface StaleField {
  errorCode: "stale";
  message: string;
  details: { field: string; value: unknown; version: string };
}

/** The home's lists (ally-be `bot-draft/home/home-lists.ts`), changed one entry at a time. */
export type HomeListName = "pageAccess" | "audience" | "team" | "documents" | "quickReplies";

export interface HomeListEntry {
  id: string;
  kind: string;
  value: string;
  label: string | null;
  organisationName?: string | null;
}

export interface HomeTeamMember {
  id: string;
  userId: number;
  name: string | null;
  email: string | null;
  /** OLD single role (highest of `roles` on the old ladder). */
  role: string;
  /** Stage 1b: every role the member holds (owner, editor, responder, viewer). Absent on an old API. */
  roles?: string[];
}

export interface HomeDocument {
  id: string;
  title: string;
  status: string;
  /** UX2: why it couldn't be read (absent from an older ally-be). */
  statusMessage?: string | null;
  private: boolean;
  isGlobal: boolean;
  archived: boolean;
}

export interface HomeQuickReply {
  id: string;
  kind: "crisis" | "command" | "consent" | "faq";
  name: string;
  patterns: string[];
  responseText: string;
  active: boolean;
  /** Ally's safety replies can be reworded but never switched off. */
  required: boolean;
  /** "own" (the owner's), "default" (Ally's), "customised" (Ally's, reworded) or "off". */
  state: "own" | "default" | "customised" | "off";
  defaultId: string | null;
  defaultResponseText: string | null;
  /**
   * Ally's crisis, STOP, START and consent replies: the wording can't change. Absent until ally-be
   * sends it; then a required reply that isn't a question-and-answer is treated as locked.
   */
  locked?: boolean;
  /** Regional helpline numbers added to a locked reply. */
  extraNumbers?: string[];
}

export interface HomeListItems {
  pageAccess: HomeListEntry;
  audience: HomeListEntry;
  team: HomeTeamMember;
  documents: HomeDocument;
  quickReplies: HomeQuickReply;
}

export interface HomeList<K extends HomeListName> {
  list: K;
  items: HomeListItems[K][];
  version: string;
  yourOrganisation?: { id: string; name: string } | null;
}

export interface HomeListChange {
  op: "add" | "edit" | "remove" | "reorder";
  id?: string;
  item?: Record<string, unknown>;
  ids?: string[];
}

/**
 * "How it works" (chunk 20d-2): the instructions as ally-ai builds them for a run. Ally's own
 * layers come with no text (17 Nov 2026): only the owner's parts carry their exact words.
 */
export interface HowItWorks {
  /** The layers in order; `text` is empty for Ally's. */
  parts: { layer: HowLayer; text: string; owner: boolean }[];
  search: {
    top_k: number;
    max_passages: number;
    min_similarity: number;
    searches: number;
    documents: number;
  };
  purpose: string | null;
  safetyPack: string | null;
  /** Lists the assistant books into: Add is Do it (chunk 5b). */
  bookingLists?: string[];
  /** What it can do with each list, where the ability is Do it. */
  tools?: { list: string; can: ("find" | "create" | "update")[] }[];
  /** Each list's playbook (Q3-fast Part 2b): what the list's tools add to how it behaves. */
  playbooks?: { list: string; kind: "booking" | "details" | "orders" | "reference" }[];
}

export type HowLayer =
  | "base"
  | "safety"
  | "purpose"
  | "business"
  | "tone"
  | "instructions"
  | "avoid"
  | "search";

import type {
  BotPageBranding,
  PrechatField,
} from '../../chatbot/type/bot-page.type';
import {
  BotDraftActor,
  BotDraftTone,
  DesignId,
  LearnedSection,
  PurposeId,
  SafetyPackId,
} from '../enum/bot-draft.enum';

type BotDraftAccessMode = 'public' | 'organisation' | 'invite';

/**
 * The assistant being built, as one typed document (chunk 20a). The builder in ally-ai proposes
 * JSON patches against it; `BotDraftService` validates and applies them. Kept in step with
 * `ally-ai/app/schemas/builder.py` (contract fixture: `test/bot-draft.contract.json`).
 */
export interface BotDraft {
  name: string;
  assistantName: string;
  /** Who it is and what it helps with; becomes the welcome (persona.greeting). */
  introduction: string;
  /** How it answers; becomes persona.systemPrompt. */
  instructions: string;
  tone: BotDraftTone;
  /** BCP-47 tags, at least one. It replies in each person's language, from these. */
  languages: string[];
  topics: string[];
  /** Crawled and uploaded documents. Kept by the server; patches can't change it. */
  knowledgeDocumentIds: string[];
  /** Answers the owner gave in chat; published as an "Owner notes" document. */
  ownerNotes: string;
  /**
   * OX1 §3: answers sent word for word when a visitor asks one of these questions, staged like
   * the other answer-shaping fields (`chatbot/exact-answers/exact-answer.ts`).
   */
  exactAnswers?: import('../../chatbot/exact-answers/exact-answer').ExactAnswer[];
  suggestedQuestions: string[];
  prechat: PrechatField[];
  /** What it says when it doesn't know, and where it points people. */
  declineText: string;
  /** Set by the server from the industry; patches can't change it. */
  safetyPackId: SafetyPackId;
  /**
   * The owner's correction of the pack in setup (Q4 A3, "This isn't right for my business"):
   * copied to the assistant's rules when it's published, as the home records its own changes.
   */
  packChange?: import('../../chatbot/entity/chatbot.entity').PackChange | null;
  /** The owner's own rules, on top of the pack's. */
  extraNever: string[];
  /**
   * GR1: the owner's changes to the pack's rules (stricter, reworded, switched off) and the rules
   * they added, staged like every other answer-shaping field (`safety-pack/owner-rules.ts`).
   */
  packRules?: import('../safety-pack/owner-rules').PackRulesState;
  /**
   * CP1: the chat page's look, staged like the other answer-shaping fields once the assistant has
   * gone live (published by Publish changes). Absent until the working copy first syncs with live.
   */
  pageLook?: import('../../chatbot/bot-page/page-look-value').PageLook;
  /**
   * MESH3: the parts' AI and cost settings a builder staged (`{ parts, bot? }`), published by Apply.
   * Absent until first set; the live bot's `chatbots.recipe` is the source otherwise.
   */
  recipe?: Record<string, unknown> | null;
  /**
   * MESH5: shelf and designed parts added to a live bot, waiting for Publish
   * (`shelf/pending-parts.ts`). Absent until a part is added.
   */
  pendingParts?: import('../../shelf/pending-parts').PendingPart[];
  branding: BotPageBranding;
  access: {
    mode: BotDraftAccessMode;
    emails: string[];
    organisationIds: string[];
  };
  design: DesignId | null;
  /** What it's for (chunk 20a-2); null on a draft made before purposes (its design maps). */
  purpose?: PurposeId | null;
  /** "Something else": the owner's own description of what it's for. */
  purposeNote?: string;
  /**
   * Who it serves, in the author's words (book plan D1, an interview essential). Its own field:
   * `audienceAge` is a safety setting, and the purpose note is a different idea.
   */
  audience?: string;
}

/** One sourced fact for "What we learned". A fact without a source is never stored. */
export interface LearnedFact {
  id: string;
  section: LearnedSection;
  text: string;
  sourceUrl: string;
  sourceTitle?: string | null;
  /** Edited or added by the owner (then the source is "From you"). */
  byOwner?: boolean;
  /** Set when the owner corrected this fact after publishing (chunk 20d's "Correct this"). */
  correction?: FactCorrection;
}

/**
 * An owner's correction. It replaces the original for the assistant: in the page's text where the
 * original sentence was found ("page"), otherwise only in the owner's notes ("notes"). The original
 * stays here for "Show original"; `pageHash` lets a later re-read notice the page changed.
 */
export interface FactCorrection {
  text: string;
  originalText: string;
  appliedTo: 'page' | 'notes';
  documentId: string | null;
  notesDocumentId: string | null;
  pageHash: string | null;
  at: string;
}

export interface Learned {
  facts: LearnedFact[];
  /** Facts the builder proposed without a valid source, dropped (reported by the eval). */
  dropped: number;
}

export interface CrawlPage {
  url: string;
  title: string | null;
  status: 'read' | 'skipped' | 'failed';
  /**
   * Why a page failed (Q3-fast Part 3): the site answered with an error status, or with a 200
   * page that is really an error, block or captcha. Shown as "We couldn't read these pages".
   */
  reason?: 'error_page' | 'http_error';
  documentId?: string | null;
  headings?: string[];
  snippet?: string;
}

export interface CrawlBrand {
  logoUrl: string | null;
  accentColour: string | null;
  faviconUrl: string | null;
}

export type CrawlProblem =
  | 'unreachable'
  | 'blocked'
  /** The site answered with an error, block or security check instead of the page (Q3-fast). */
  | 'turned_away'
  | 'script_heavy'
  | 'little_found'
  | 'daily_limit'
  | 'generic';

export interface CrawlState {
  status: 'idle' | 'running' | 'done' | 'partial' | 'failed';
  website?: string;
  domain?: string;
  startedAt?: string;
  finishedAt?: string;
  /** URLs still to visit, saved after every page so a restart can resume. */
  queue: string[];
  /** Queued URLs only the sitemap listed: read after pages the site links to. */
  sitemapOnly?: string[];
  seen: string[];
  pages: CrawlPage[];
  findings: string[];
  brand?: CrawlBrand;
  problem?: CrawlProblem;
  /**
   * Stage 6: when reading the pages' facts paused at a zero free balance (ISO). The facts are read
   * once the builder has credits again (the ledger resumes the batch), and this is cleared then.
   */
  pausedOutOfCredits?: string;
  /**
   * Why the reading paused, as the builder is told it (`CreditPauseKind`): out of credits, the
   * usage feed being off, no billing account, or credits that could not be checked. Absent on
   * crawls paused before the reason was kept: read as out of credits.
   */
  pausedReason?:
    | 'out_of_credits'
    | 'feed_off'
    | 'no_payer'
    | 'ledger_unavailable';
}

/** A JSON Patch operation (the subset onboarding uses). */
export interface PatchOp {
  op: 'add' | 'replace' | 'remove';
  path: string;
  value?: unknown;
}

type DraftEventKind =
  | 'patch'
  | 'undo'
  | 'step'
  | 'publish'
  | 'source'
  | 'safety'
  /** A change by chat on the assistant home (chunk 20a-2): `ops` carry each before and after. */
  | 'change'
  /** Pages taken away (Choose pages, Sources): `ops[0].value` holds what each took, for Undo. */
  | 'pages'
  /** A field saved by hand on the assistant home (chunk 20d-2), with its before and after. */
  | 'edit'
  /** Set up from a use-case template (T1); not undone by Undo, like a step. */
  | 'template'
  /**
   * TF1 round 2: a change made outside the home's fields (go live, pause, access-list removal,
   * helpline confirmed), for the History only: never undone from there.
   */
  | 'activity';

/** One entry of the append-only log; patches carry their inverse for undo. */
export interface DraftEvent {
  id: string;
  at: string;
  actor: BotDraftActor;
  kind: DraftEventKind;
  target?: 'draft' | 'learned';
  ops?: PatchOp[];
  inverse?: PatchOp[];
  summary: string;
  undoneBy?: string;
  /** Chunk 20d-2, for the History: who, where it came from, and the field's before and after. */
  userId?: number | null;
  origin?: 'panel' | 'hand';
  field?: string;
  before?: unknown;
  after?: unknown;
}

export interface TranscriptEntry {
  id: string;
  role: 'builder' | 'owner' | 'note';
  text: string;
  chips?: string[];
  at: string;
  /** Stage 3: a line from Copilot (change by chat) on a live assistant's working copy. */
  kind?: 'copilot';
}

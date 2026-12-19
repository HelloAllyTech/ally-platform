import { BaseWithoutTenantEntity } from '../../common/entity/base-without-tenant.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import {
  BotDraftStatus,
  BotDraftStep,
  Industry,
  SafetyPackId,
} from '../enum/bot-draft.enum';
import type {
  BotDraft as BotDraftConfig,
  CrawlState,
  DraftEvent,
  Learned,
  TranscriptEntry,
} from '../type/bot-draft.type';
import type { OnboardingState } from '../onboarding/onboarding-state';

/**
 * One onboarding session (chunk 20a): everything the owner and the builder have put together so
 * far, until it is published as a chatbot. ally-be owns all of it; the builder in ally-ai only
 * proposes patches to `draftConfig` and `learned`, which `BotDraftService` validates and applies.
 */
@Entity('bot_drafts')
@Index('idx_bot_drafts_owner', ['ownerUserId', 'status', 'updatedAt'])
export class BotDraftEntity extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'owner_user_id', type: 'int' })
  ownerUserId!: number;

  /** The owner's own organisation, for "People in your organisation" and the daily cap. */
  @Column({ name: 'tenant_id', type: 'uuid', nullable: true })
  tenantId?: string | null;

  @Column({ type: 'varchar', length: 16, default: BotDraftStatus.ACTIVE })
  status!: BotDraftStatus;

  @Column({ type: 'varchar', length: 16, default: BotDraftStep.START })
  step!: BotDraftStep;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  source!: {
    website?: string;
    uploads?: string[];
    description?: string;
    /** Started with "Interview me": the owner's answers in chat are what gets learned. */
    interview?: boolean;
    /** The "Owner notes" document publish wrote, so publishing again updates it. */
    ownerNotesDocumentId?: string | null;
    /** The "What we learned" document: the learned facts, one passage each (Q3-fast Part 2). */
    learnedFactsDocumentId?: string | null;
    /** RX1 B3: the "Your answers" document: the exact answers, one passage each. */
    answersDocumentId?: string | null;
    /** Uploads still being read for "What we learned"; the draft shows "reading" until none. */
    readingDocuments?: string[];
    /** The placeholder name the draft started with, until the site or the owner names it. */
    autoName?: string | null;
    /** The pages the owner chose to read (chunk 20a-2); reused when the site is read again. */
    pages?: { include: string[]; exclude: string[] };
    /** Pages the owner removed from what it knows (Sources), never read again until restored. */
    removed?: string[];
    /**
     * Stage 3, a live chatbot only: documents added since go-live, owned by the chatbot but not yet
     * on it (`chatbot_documents`). The working-copy test answers from them; Apply attaches them.
     */
    pendingDocumentIds?: string[];
    /** Stage 3: the working copy's own notes document while its notes differ from live. */
    workingNotesDocumentId?: string | null;
    /** Stage 3: facts read from a staged source; the live facts document follows only on Apply. */
    factsStaged?: boolean;
    /** Stage 3, Copilot: addresses waiting for the crawl that is running to finish. */
    crawlQueue?: string[];
    /**
     * Stage 3: the template this chatbot was set up from. FX17 B4: `base` is its use-case id (the
     * gallery's), `lists` the lists the install made or found, `documents` how many it copied, so
     * the welcome says what was set up, not what the card could set up.
     */
    template?: {
      id: string;
      version: number;
      name: string;
      base?: string;
      lists?: string[];
      documents?: number;
    } | null;
  };

  @Column({
    type: 'jsonb',
    default: () =>
      `'{"status":"idle","queue":[],"seen":[],"pages":[],"findings":[]}'`,
  })
  crawl!: CrawlState;

  @Column({ type: 'jsonb', default: () => `'{"facts":[],"dropped":0}'` })
  learned!: Learned;

  @Column({ type: 'varchar', length: 32, nullable: true })
  industry?: Industry | null;

  @Column({ name: 'safety_pack', type: 'varchar', length: 32, nullable: true })
  safetyPack?: SafetyPackId | null;

  @Column({ name: 'safety_pack_version', type: 'int', nullable: true })
  safetyPackVersion?: number | null;

  /** The owner's answers to the builder's questions, keyed by what was asked. */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  answers!: Record<string, unknown>;

  /** The designs offered and the one chosen. */
  @Column({ type: 'jsonb', default: () => "'{}'" })
  design!: Record<string, unknown>;

  @Column({ name: 'draft_config', type: 'jsonb' })
  draftConfig!: BotDraftConfig;

  @Column({ name: 'chatbot_id', type: 'uuid', nullable: true })
  chatbotId?: string | null;

  /** The builder chat, so a return visit picks up where it left off. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  transcript!: TranscriptEntry[];

  /** Append-only: every change, with how to undo it. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  events!: DraftEvent[];

  /** Bumped on every write; an edit made on an older version is refused (409). */
  @Column({ type: 'int', default: 0 })
  version!: number;

  // ── Stage 3: the working copy (assistants build plan, section 3 "Config model") ──

  /** Created at the click with nothing chosen yet (Create and Build). */
  @Column({ type: 'boolean', default: false })
  blank!: boolean;

  /** The first meaningful action (template, path, source, edit, test). Null = untouched. */
  @Column({ name: 'touched_at', type: 'timestamptz', nullable: true })
  touchedAt?: Date | null;

  /** When the chatbot first went live. After it, edits wait for Apply (R3). */
  @Column({ name: 'live_at', type: 'timestamptz', nullable: true })
  liveAt?: Date | null;

  /** Per staged field: the hash of the live value the working copy last agreed with. */
  @Column({ name: 'live_base', type: 'jsonb', default: () => "'{}'" })
  liveBase!: Record<string, string>;

  /** The builder's last mode on this chatbot. */
  @Column({ name: 'build_mode', type: 'varchar', length: 16, nullable: true })
  buildMode?: 'copilot' | 'form' | null;

  /** The last run of the ten likely questions (Edit → Test it), replaced by the next run. */
  @Column({ name: 'likely_last', type: 'jsonb', nullable: true })
  likelyLast?: {
    at: string;
    generated: number;
    results: Record<string, unknown>[];
  } | null;

  /** UX3 Part 2: the new onboarding's screen, answers and timings (`OnboardingState`). */
  @Column({ type: 'jsonb', nullable: true })
  onboarding?: OnboardingState | null;
}

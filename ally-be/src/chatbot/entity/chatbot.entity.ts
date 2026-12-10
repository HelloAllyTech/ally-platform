import { BaseWithoutTenantEntity } from '../../common/entity/base-without-tenant.entity';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotKnowledgeSource,
  ChatbotStatus,
} from '../enum/chatbot.enum';
import type {
  ChatbotModelChoice,
  ChatbotPersona,
  ChatbotSettingsOverride,
} from '../type/chatbot.type';

/**
 * A configurable bot. Not tied to an organisation: it is reached through the connectors bound to it
 * (a WhatsApp number today), answers from the documents picked for it, and is managed by its
 * members.
 */
@Entity('chatbots')
export class Chatbot extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ type: 'varchar', length: 16, default: ChatbotStatus.DRAFT })
  status!: ChatbotStatus;

  @Column({
    type: 'varchar',
    length: 16,
    name: 'access_mode',
    default: ChatbotAccessMode.LISTED,
  })
  accessMode!: ChatbotAccessMode;

  /**
   * Who can chat on WhatsApp (Good Bots phase 1), apart from the other channels. Null: the same as
   * `accessMode` (a row from before the column was backfilled).
   */
  @Column({
    type: 'varchar',
    length: 16,
    name: 'whatsapp_access',
    nullable: true,
  })
  whatsappAccess?: ChatbotAccessMode | null;

  @Column({
    type: 'varchar',
    length: 32,
    name: 'answer_mode',
    default: ChatbotAnswerMode.DOCUMENTS_ONLY,
  })
  answerMode!: ChatbotAnswerMode;

  @Column({
    type: 'varchar',
    length: 16,
    name: 'knowledge_source',
    default: ChatbotKnowledgeSource.SELECTED,
  })
  knowledgeSource!: ChatbotKnowledgeSource;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  persona!: ChatbotPersona;

  /** Null answers with the platform's default model. */
  @Column({ type: 'jsonb', nullable: true })
  model?: ChatbotModelChoice | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  settings!: ChatbotSettingsOverride;

  @Column({ name: 'created_by', type: 'int' })
  createdBy!: number;

  @Column({ name: 'updated_by', type: 'int', nullable: true })
  updatedBy?: number | null;

  /** When it was last tried in Preview (which stores no messages). */
  @Column({ type: 'timestamp', name: 'last_tested_at', nullable: true })
  lastTestedAt?: Date | null;

  /** UX3: when the owner first copied its link, shared it on WhatsApp or opened its QR code. */
  @Column({ type: 'timestamptz', name: 'shared_at', nullable: true })
  sharedAt?: Date | null;

  /** UX3: when the owner pressed "Looks right" on what it learned. */
  @Column({ type: 'timestamptz', name: 'learned_checked_at', nullable: true })
  learnedCheckedAt?: Date | null;

  /**
   * The safety pack it was built with (chunk 20a onboarding), or null. The engine adds the pack's
   * rules to every run, and a settings change that weakens it is refused.
   */
  @Column({ name: 'safety_pack', type: 'varchar', length: 32, nullable: true })
  safetyPack?: string | null;

  @Column({ name: 'safety_pack_version', type: 'int', nullable: true })
  safetyPackVersion?: number | null;

  /**
   * The owner's own rules, on top of the pack: lines the assistant must never cross. `packChange`
   * (Q3-fast Part 1) is the owner's last change of the safety pack, with their reason when the new
   * pack is less strict; the Safety and Checkup sections show it.
   */
  @Column({ type: 'jsonb', default: () => `'{"never":[]}'` })
  rules!: {
    never: string[];
    avoid?: string[];
    packChange?: PackChange;
    /** GR1: the owner's changes to the pack's rules, published from the working copy. */
    packRules?: { overrides?: Record<string, object>; added?: object[] };
  };

  /**
   * What it's for (chunk 20a-2): answer, enquiries, training, guide or custom; null for bots made
   * before purposes, which run exactly as before. Adds a short section to the agent's instructions
   * after the owner's and before the safety rules.
   */
  @Column({ type: 'varchar', length: 16, nullable: true })
  purpose?: string | null;

  /** "Something else": the owner's own description of what it's for. */
  @Column({ name: 'purpose_note', type: 'text', nullable: true })
  purposeNote?: string | null;

  @Column({ type: 'timestamp', name: 'archived_at', nullable: true })
  archivedAt?: Date | null;

  /** Assistants stage 5 (copy, not share): the chatbot this one was duplicated from. */
  @Column({ type: 'uuid', name: 'copied_from_chatbot_id', nullable: true })
  copiedFromChatbotId?: string | null;

  /**
   * Assistant book (P2): knowledge as Assistant → Chapters → Chunks, with chapter-titled
   * embeddings, hand editing and search. On for every bot made since Good Bots phase 1 (migration
   * `1995510000000`); an older bot is moved by the book migration, which sets it.
   */
  @Column({ name: 'knowledge_book', type: 'boolean', default: true })
  knowledgeBook!: boolean;

  /**
   * Good Bots phase 3 (Check mode): whether the copilot may read this bot's conversations, with
   * personal details removed. On by default; the owner can switch it off, and the copilot then
   * reads only counts and unanswered questions.
   */
  @Column({ name: 'copilot_reads_chats', type: 'boolean', default: true })
  copilotReadsChats!: boolean;

  /**
   * Good Bots phase 3: when the start notice began saying conversations may be reviewed, with
   * personal details removed. Null on a bot made before that line existed until its owner adds
   * it. The copilot reads only conversations that began after it.
   */
  @Column({ name: 'review_notice_at', type: 'timestamp', nullable: true })
  reviewNoticeAt?: Date | null;
}

/** The owner's change of an assistant's safety pack (Q3-fast Part 1). */
export interface PackChange {
  from: string | null;
  to: string;
  /** Only for a less strict pack, where it is required. */
  reason: string | null;
  lessStrict: boolean;
  at: string;
  by: number | null;
}

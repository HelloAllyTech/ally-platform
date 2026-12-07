import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from '../../common/entity/base-without-tenant.entity';
import type { MediaKind } from '../media/media-check';

/** The fields the owner edits; `live` is the published copy of exactly these. */
export interface MediaFields {
  title: string;
  sendWhen: string;
  caption: string | null;
  altText: string | null;
  languages: string[];
  active: boolean;
}

/** The stored objects, by part. Only `main` always exists. */
export interface MediaKeys {
  main: string;
  page?: string;
  poster?: string;
  thumb?: string;
}

/**
 * One file in an assistant's media library (MM1, "What it can send"). See the migration
 * `CreateChatbotMedia1994560000000`.
 */
@Entity('chatbot_media')
@Index('idx_chatbot_media_chatbot', ['chatbotId'])
export class ChatbotMedia extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'chatbot_id' })
  chatbotId!: string;

  @Column({ type: 'uuid', name: 'tenant_id', nullable: true })
  tenantId!: string | null;

  @Column({ type: 'varchar', length: 16 })
  kind!: MediaKind;

  @Column({ type: 'varchar', length: 80 })
  title!: string;

  @Column({ type: 'varchar', length: 160, name: 'send_when', default: '' })
  sendWhen!: string;

  @Column({ type: 'varchar', length: 1024, nullable: true })
  caption!: string | null;

  @Column({ type: 'varchar', length: 250, name: 'alt_text', nullable: true })
  altText!: string | null;

  /** Empty: every language. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  languages!: string[];

  @Column({ type: 'boolean', default: true })
  active!: boolean;

  /** What people see (Publish changes). Null: never published. */
  @Column({ type: 'jsonb', nullable: true })
  live!: MediaFields | null;

  /** A removal waiting for Publish changes. */
  @Column({ type: 'timestamptz', name: 'removed_at', nullable: true })
  removedAt!: Date | null;

  /** "May not have fitted" counts sends from here (set when "Send this when…" changes). */
  @Column({ type: 'timestamptz', name: 'mismatch_since', nullable: true })
  mismatchSince!: Date | null;

  @Column({ type: 'varchar', length: 100 })
  bucket!: string;

  @Column({ type: 'jsonb' })
  keys!: MediaKeys;

  @Column({ type: 'varchar', length: 64, name: 'mime_type' })
  mimeType!: string;

  /** Every stored part, for the 200 MB cap. pg returns bigint as a string. */
  @Column({
    type: 'bigint',
    name: 'size_bytes',
    transformer: {
      to: (v: number) => v,
      from: (v: string | null) => Number(v ?? 0),
    },
  })
  sizeBytes!: number;

  /** The main file alone: what WhatsApp is told, and checked against its limit. */
  @Column({
    type: 'bigint',
    name: 'main_bytes',
    transformer: {
      to: (v: number) => v,
      from: (v: string | null) => Number(v ?? 0),
    },
  })
  mainBytes!: number;

  @Column({ type: 'real', name: 'duration_sec', nullable: true })
  durationSec!: number | null;

  @Column({ type: 'int', nullable: true })
  width!: number | null;

  @Column({ type: 'int', nullable: true })
  height!: number | null;

  @Column({ type: 'varchar', length: 64 })
  sha256!: string;

  @Column({ type: 'varchar', length: 200, name: 'file_name', default: '' })
  fileName!: string;

  @Column({ type: 'uuid', name: 'source_document_id', nullable: true })
  sourceDocumentId!: string | null;

  @Column({ type: 'int', name: 'created_by', nullable: true })
  createdBy!: number | null;
}

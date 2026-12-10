import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { SentenceDef, SentenceScope } from '../sentences/sentence.types';

/** TE1 (ENGINE-SPEC §5.1, §13.1): one of a bot's rules. `key` is unique per bot among live rules. */
@Entity('assistant_sentences')
export class AssistantSentence {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  @Column({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'jsonb' })
  scope!: SentenceScope;

  @Column({ type: 'jsonb' })
  definition!: SentenceDef;

  @Column({ type: 'boolean' })
  hard!: boolean;

  /** A.7: `log_only` rules are worked out and recorded, never acted on. */
  @Column({ type: 'varchar', length: 12, default: 'live' })
  mode!: 'live' | 'log_only';

  @Column({ type: 'int', default: 0 })
  position!: number;

  @Column({ type: 'boolean', default: true })
  on!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  origin?: { template: string; version: number | null; block: string } | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @Column({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}

/** TE1: each time a rule fired (or would have), keyed so nothing fires twice. */
@Entity('sentence_firings')
export class SentenceFiring {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  @Column({ name: 'sentence_id', type: 'uuid' })
  sentenceId!: string;

  @Column({ name: 'subject_kind', type: 'varchar', length: 16 })
  subjectKind!: string;

  @Column({ name: 'subject_id', type: 'varchar', length: 64, nullable: true })
  subjectId?: string | null;

  @Column({ name: 'occurrence_key', type: 'varchar', length: 200 })
  occurrenceKey!: string;

  @Column({ type: 'varchar', length: 16 })
  result!: 'fired' | 'would_send' | 'skipped' | 'capped';

  @Column({ type: 'jsonb', nullable: true })
  detail?: Record<string, unknown> | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  at!: Date;
}

import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
  ShelfPart as ShelfPartBodyOf,
  ShelfPartKind,
} from '../part-format';

export type ShelfScope = 'official' | 'account';
export type ShelfStatus = 'draft' | 'awaiting_review' | 'published' | 'retired';

/**
 * MESH5 §2a: one part on the shelf. `official` parts are Ally's (staff only; a clinician signs off
 * parts from a safety-pack template before builders see them). `account` parts belong to the bot
 * creator's account (`owner_user_id`) and are seen only by builders of that account's bots.
 */
@Entity('shelf_parts')
export class ShelfPartEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 12 })
  scope!: ShelfScope;

  @Column({ name: 'owner_user_id', type: 'int', nullable: true })
  ownerUserId?: number | null;

  @Column({ type: 'varchar', length: 16 })
  kind!: ShelfPartKind;

  /** Official: stable seed key (`list:volunteer_shifts+shift_bookings`). Account: a slug. */
  @Column({ type: 'varchar', length: 120 })
  key!: string;

  @Column({ type: 'varchar', length: 80 })
  title!: string;

  @Column({ type: 'varchar', length: 300, default: '' })
  description!: string;

  @Column({ type: 'text', array: true, default: () => `'{}'` })
  languages!: string[];

  @Column({ type: 'varchar', length: 16 })
  status!: ShelfStatus;

  @Column({ name: 'needs_clinician', type: 'boolean', default: false })
  needsClinician!: boolean;

  @Column({ name: 'clinician_signed_by', type: 'int', nullable: true })
  clinicianSignedBy?: number | null;

  /** Shown as "Clinician reviewed" with the date. */
  @Column({
    name: 'clinician_signed_name',
    type: 'varchar',
    length: 120,
    nullable: true,
  })
  clinicianSignedName?: string | null;

  @Column({ name: 'clinician_signed_at', type: 'timestamptz', nullable: true })
  clinicianSignedAt?: Date | null;

  /** `{ templates: [...] }` for a seed, `{ chatbotId }` for a saved part, `{ designer: true }`. */
  @Column({ type: 'jsonb', nullable: true })
  source?: Record<string, unknown> | null;

  @Column({ name: 'current_version', type: 'int', default: 1 })
  currentVersion!: number;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}

/** One version of a part: the stripped body, what changed, when it was last tested. */
@Entity('shelf_part_versions')
export class ShelfPartVersionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'part_id', type: 'uuid' })
  partId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'jsonb' })
  body!: ShelfPartBodyOf;

  @Column({ type: 'varchar', length: 300, nullable: true })
  changes?: string | null;

  @Column({ name: 'tested_at', type: 'timestamptz', nullable: true })
  testedAt?: Date | null;

  @Column({ name: 'created_by', type: 'int', nullable: true })
  createdBy?: number | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}

export type ShelfUseStatus = 'waiting' | 'live' | 'removed';

/** Which bot took which version of a part: drives "Update available". */
@Entity('shelf_part_uses')
export class ShelfPartUseEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  @Column({ name: 'part_id', type: 'uuid' })
  partId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'varchar', length: 12 })
  status!: ShelfUseStatus;

  @Column({ name: 'added_by', type: 'int', nullable: true })
  addedBy?: number | null;

  @Column({ name: 'added_at', type: 'timestamptz', default: () => 'now()' })
  addedAt!: Date;

  @Column({ name: 'live_at', type: 'timestamptz', nullable: true })
  liveAt?: Date | null;
}

export type ShelfSuggestionStatus = 'waiting' | 'accepted' | 'declined';

/** §2d "Suggest to Ally": a stripped copy of a builder's part in the staff queue. */
@Entity('shelf_suggestions')
export class ShelfSuggestionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'part_id', type: 'uuid' })
  partId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'jsonb' })
  body!: ShelfPartBodyOf;

  @Column({ type: 'varchar', length: 12 })
  status!: ShelfSuggestionStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  note?: string | null;

  @Column({ name: 'official_part_id', type: 'uuid', nullable: true })
  officialPartId?: string | null;

  @Column({ name: 'suggested_by', type: 'int' })
  suggestedBy!: number;

  @Column({ name: 'suggested_at', type: 'timestamptz', default: () => 'now()' })
  suggestedAt!: Date;

  @Column({ name: 'decided_by', type: 'int', nullable: true })
  decidedBy?: number | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;
}

import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from '../../common/entity/base-without-tenant.entity';

/**
 * FX15 B-C9: what happens next after an entry on this list, said after the done line in place of
 * the generic one ("The team will be in touch."). One of a fixed set, each with approved words in
 * every reply language (`LIST_NEXT_STEP`); a list stores the kind, never free text.
 */
export const LIST_NEXT_STEPS = ['call_not_appointment'] as const;
export type ListNextStep = (typeof LIST_NEXT_STEPS)[number];

/** A list's settings (chunk 5a). Each key names a live field of the list. */
export interface CollectionSettings {
  /** The field whose value is the record's title. */
  title_field?: string;
  /** A field key, `-key` for descending. */
  default_sort?: string;
  /** A relation-to-contact field: the person each record belongs to, mirrored into `contact_id`. */
  person_field?: string;
  /** FX15 B-C9: what happens next after an entry, said after the done line. */
  next_step?: ListNextStep;
  /** TE1: where a template block came from (provenance). */
  from?: {
    template: string;
    version: number | null;
    block: string;
    recorded_by?: string;
  };
}

/**
 * TE1 (ENGINE-SPEC §3.1): the kind of table. Every list today is `list`. `people` is one row per
 * person (created when first needed, key `_people`); `content` and `enrolments` come later. Owner
 * screens and agent tools only ever see `list` (see `tables/lists-only.ts`).
 */
export type CollectionKind = 'list' | 'content' | 'people' | 'enrolments';

/**
 * One of a bot's lists (Agents v2, chunk 5a): Slots, Appointments, Leads… Its fields, rules and
 * records hang off it. `key` is a slug, unique per bot among lists not deleted. Deleting is soft;
 * the list can be restored for 30 days if its key is still free.
 */
@Entity('collections')
@Index('idx_collections_chatbot', ['chatbotId'])
export class Collection extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'chatbot_id', type: 'uuid' })
  chatbotId!: string;

  @Column({ type: 'varchar', length: 40 })
  key!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'jsonb', default: {} })
  settings!: CollectionSettings;

  @Column({ type: 'varchar', length: 12, default: 'list' })
  kind!: CollectionKind;

  /** List-wide: the agent may read records (fields still need their own switch). */
  @Column({ name: 'agent_read', type: 'boolean', default: false })
  agentRead!: boolean;

  /** List-wide: the agent may write records (fields still need their own switch). */
  @Column({ name: 'agent_write', type: 'boolean', default: false })
  agentWrite!: boolean;

  @Column({ name: 'deleted_at', type: 'timestamp', nullable: true })
  deletedAt?: Date | null;
}

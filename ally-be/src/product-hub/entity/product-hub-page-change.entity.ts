import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * 12-30: a change to the users, goal, metric or size of an approved PRD, which the product owner
 * decides. The bet in force is the newest accepted one, else the page the PRD was approved on.
 */
@Entity('product_hub_page_changes')
@Index('idx_product_hub_page_changes_opportunity', ['opportunityId', 'askedAt'])
@Index('uq_product_hub_page_changes_waiting', ['opportunityId'], {
  unique: true,
  where: `"status" = 'waiting'`,
})
export class ProductHubPageChange {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'jsonb' })
  before!: Record<string, unknown>;

  @Column({ type: 'jsonb' })
  page!: Record<string, unknown>;

  /** Of `who`, `goal`, `metric`, `size`. */
  @Column({ type: 'text', array: true })
  changed!: string[];

  @Column({ type: 'text' })
  why!: string;

  /** `withdrawn`: taken back, or replaced by a newer one. */
  @Column({ type: 'varchar', length: 10, default: 'waiting' })
  status!: 'waiting' | 'accepted' | 'rejected' | 'withdrawn';

  @Column({ type: 'int', nullable: true })
  askedBy?: number | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  askedAt!: Date;

  @Column({ type: 'int', nullable: true })
  decidedBy?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  comment?: string | null;
}

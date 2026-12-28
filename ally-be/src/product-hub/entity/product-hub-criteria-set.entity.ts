import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * One version of a piece's criteria (plan.md HP5). Append-only: an edit inserts version n + 1
 * and moves `isCurrent`; the rows of older versions are never changed. UNIQUE (pieceId, version)
 * and a partial UNIQUE on the current one hold this in the database, not only in code.
 */
@Entity('product_hub_criteria_sets')
export class ProductHubCriteriaSet {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  pieceId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'boolean', default: false })
  isCurrent!: boolean;

  /** The Hub agent's own checks (12-23): never the piece's current set. */
  @Column({ type: 'boolean', default: false })
  forNotes!: boolean;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn()
  createdAt!: Date;
}

import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * Chunk 10q: "Not quite" on a check the interview settled. The check's evidence is withdrawn
 * (chunk 05's `withdrawFromCheck`) and this row is kept so research alone can't settle it again
 * until a person answers it. Append-only.
 */
@Entity('product_hub_check_reopens')
@Index('idx_product_hub_check_reopens_idea', ['ideaId', 'createdAt'])
export class ProductHubCheckReopen {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  ideaPieceId!: string;

  @Column({ type: 'varchar', length: 80 })
  criterionKey!: string;

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

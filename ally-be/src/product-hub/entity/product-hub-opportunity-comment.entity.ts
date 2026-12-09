import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A comment on a Hub-born Opportunity (chunk 10d), with the people it @mentions. An imported
 * Opportunity's comments stay on the old Roadmap's plan conversation, read and written there.
 */
@Entity('product_hub_opportunity_comments')
@Index('idx_product_hub_opportunity_comments_opp', [
  'opportunityId',
  'createdAt',
])
export class ProductHubOpportunityComment {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  opportunityId!: string;

  @Column({ type: 'int', nullable: true })
  userId?: number | null;

  @Column({ type: 'varchar', length: 4000 })
  body!: string;

  @Column({ type: 'int', array: true, default: () => "'{}'" })
  mentionUserIds!: number[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ type: 'timestamptz', nullable: true })
  deletedAt?: Date | null;
}

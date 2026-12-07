import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** One version of the types × pieces matrix. Append-only, like criteria versions. */
@Entity('product_hub_matrix_versions')
export class ProductHubMatrixVersion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'boolean', default: false })
  isCurrent!: boolean;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn()
  createdAt!: Date;
}

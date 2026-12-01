import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { HandbookRedirectReason } from '../enum/handbook.enum';

/** An old path that now leads to a node, with why, so the reader can be told ("moved here"). */
@Entity('handbook_slug_redirects')
@Unique('UQ_handbook_slug_redirects_path', ['handbookId', 'fromPath'])
export class HandbookSlugRedirect {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'handbook_id', type: 'uuid' })
  handbookId!: string;

  /** Path without a leading slash, e.g. `foundations/models/how-models-learn`. */
  @Column({ name: 'from_path', type: 'text' })
  fromPath!: string;

  @Column({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @Column({ type: 'varchar', length: 8 })
  reason!: HandbookRedirectReason;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

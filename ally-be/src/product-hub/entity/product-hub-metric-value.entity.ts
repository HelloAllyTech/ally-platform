import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

/** 12-29: one measurement of a metric. Never changed: a correction is a newer row for the day. */
@Entity('product_hub_metric_values')
@Index('idx_product_hub_metric_values_metric', [
  'metricId',
  'measuredOn',
  'createdAt',
])
export class ProductHubMetricValue {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  metricId!: string;

  @Column({ type: 'double precision' })
  value!: number;

  @Column({ type: 'date' })
  measuredOn!: string;

  @Column({ type: 'int', nullable: true })
  createdBy?: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

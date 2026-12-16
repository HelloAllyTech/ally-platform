import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * What a shadow run's tools fetched (chunk 13g G2): the shadow's copy of `pm_agent_evidence`,
 * kept apart so a shadow never writes a PM Agent row. The gate reads it to check that every
 * cited id was fetched in that shadow run, exactly as the TS gate checks its run's evidence.
 */
@Entity('pm_agent_shadow_evidence')
@Index('idx_pm_agent_shadow_evidence_run', ['shadowRunId'])
export class PmAgentShadowEvidence {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  shadowRunId!: string;

  @Column({ type: 'varchar', length: 32 })
  source!: string;

  @Column({ type: 'varchar', length: 32 })
  kind!: string;

  @Column({ type: 'varchar', length: 200 })
  label!: string;

  /** What the critic reads of the item (as PmLaneToolsService.record keeps it). */
  @Column({ type: 'text' })
  excerpt!: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  fetchedAt!: Date;
}

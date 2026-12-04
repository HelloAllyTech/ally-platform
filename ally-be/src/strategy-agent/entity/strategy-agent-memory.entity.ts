import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { StrategyMemoryStatus } from '../enum/strategy-agent.enum';

/**
 * Lessons about how the owner likes to be asked (spec §8): they change ranking weights and the
 * question prompt, never strategy content. Kept only with enough support; expire unsupported.
 */
@Entity('strategy_agent_memory')
export class StrategyAgentMemory extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  statement!: string;

  /** format | topic | origin | general */
  @Column({ type: 'varchar', length: 30, default: 'general' })
  scope!: string;

  /** The format, topic or origin the lesson is about. */
  @Column({ type: 'varchar', length: 80, nullable: true })
  scopeValue?: string | null;

  /** Multiplier for the ranker (0.5–1.5) on questions in scope. */
  @Column({ type: 'numeric', precision: 4, scale: 2, default: 1 })
  weight!: string;

  @Column({ type: 'int', default: 0 })
  support!: number;

  @Column({ type: 'numeric', precision: 3, scale: 2, default: 0 })
  consistency!: string;

  @Column({
    type: 'varchar',
    length: 20,
    default: StrategyMemoryStatus.PROPOSED,
  })
  status!: StrategyMemoryStatus;

  @Column({ type: 'timestamptz', nullable: true })
  expiresAt?: Date | null;
}

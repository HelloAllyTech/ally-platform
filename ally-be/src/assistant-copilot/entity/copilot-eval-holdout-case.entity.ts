import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type { CopilotEvalCase } from '../eval/type/copilot-eval.type';

/**
 * One case of the copilot evaluation set's holdout (Good Bots phase 2). The repo is public, so
 * the holdout is never committed: someone who does not tune the copilot's prompts writes it, and
 * a platform admin loads it through the API, replacing the set before. Only the gate reads it; no
 * route returns `payload`. A replaced case is archived, not deleted, so a suite that started on
 * it can still be scored. Not tenant-scoped: every bot in a case is made up.
 */
@Entity('copilot_eval_holdout_cases')
@Index('idx_copilot_eval_holdout_cases_case', ['caseId', 'createdAt'])
export class CopilotEvalHoldoutCase extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** The case's own id; one active row per id. */
  @Column({ type: 'varchar', length: 80 })
  caseId!: string;

  /** The case, as loaded (split `holdout`). */
  @Column({ type: 'jsonb' })
  payload!: CopilotEvalCase;

  @Column({ type: 'integer', nullable: true })
  loadedBy!: number | null;

  /** Set when a later load replaced it, or an admin cleared the holdout. */
  @Column({ type: 'timestamp', nullable: true })
  archivedAt!: Date | null;
}

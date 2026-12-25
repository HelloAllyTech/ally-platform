import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type {
  ProductHubAnswerer,
  ProductHubEvidenceRule,
} from '../constants/product-hub.constants';

/** One criterion inside one criteria version. Never updated once written. */
@Entity('product_hub_criteria')
export class ProductHubCriterion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  criteriaSetId!: string;

  /** Stable across versions, so evidence can follow a criterion from one version to the next. */
  @Column({ type: 'varchar', length: 60 })
  key!: string;

  @Column({ type: 'varchar', length: 200 })
  label!: string;

  /** What must be true, in plain words. */
  @Column({ type: 'text' })
  check!: string;

  @Column({ type: 'varchar', length: 20 })
  answeredBy!: ProductHubAnswerer;

  /** Set exactly when answeredBy = 'expertise' (CHECK in the migration). */
  @Column({ type: 'uuid', nullable: true })
  expertiseTagId?: string | null;

  @Column({ type: 'varchar', length: 20 })
  evidenceRule!: ProductHubEvidenceRule;

  @Column({ type: 'boolean', default: true })
  required!: boolean;

  /** Who answers it: asked of the person, or worked out by the agent (12-23). */
  @Column({ type: 'varchar', length: 10, nullable: true })
  who?: 'person' | 'agent' | null;

  /** 12-25: who answers this check only, instead of the idea's owner: a role or a person. */
  @Column({ type: 'uuid', nullable: true })
  askRoleId?: string | null;

  @Column({ type: 'int', nullable: true })
  askUserId?: number | null;

  @Column({ type: 'int', default: 0 })
  position!: number;
}

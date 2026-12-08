import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import type {
  IdeaPieceState,
  PinnedRequirement,
} from '../pieces/pieces.constants';

/**
 * One piece of one idea (chunk 05). Pins the criteria version and the matrix version it was set up
 * from (plan.md HP5): Settings edits never move it; moving to a newer criteria version is an
 * explicit action. `state` is decided in code (HP3): it locks when every required criterion is
 * met, and only a person reopens it.
 */
@Entity('product_hub_idea_pieces')
@Index('uq_product_hub_idea_pieces', ['ideaId', 'pieceId'], { unique: true })
export class ProductHubIdeaPiece extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ideaId!: string;

  @Column({ type: 'uuid' })
  pieceId!: string;

  /** The pinned criteria version. */
  @Column({ type: 'uuid' })
  criteriaSetId!: string;

  /** The matrix version the piece and its requirement came from. */
  @Column({ type: 'uuid' })
  matrixVersionId!: string;

  @Column({ type: 'varchar', length: 20 })
  requirement!: PinnedRequirement;

  /** Required: true; optional: false; required if it has screens: null until a person says. */
  @Column({ type: 'boolean', nullable: true })
  needed?: boolean | null;

  @Column({ type: 'varchar', length: 10, default: 'open' })
  state!: IdeaPieceState;

  @Column({ type: 'timestamptz', nullable: true })
  lockedAt?: Date | null;
}

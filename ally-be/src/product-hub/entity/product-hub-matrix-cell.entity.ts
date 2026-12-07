import { Column, Entity, PrimaryColumn } from 'typeorm';
import type { ProductHubRequirement } from '../constants/product-hub.constants';

/** A non-empty cell of a matrix version. A missing cell means `not_used`, which is never stored. */
@Entity('product_hub_matrix_cells')
export class ProductHubMatrixCell {
  @PrimaryColumn({ type: 'uuid' })
  matrixVersionId!: string;

  @PrimaryColumn({ type: 'uuid' })
  typeId!: string;

  @PrimaryColumn({ type: 'uuid' })
  pieceId!: string;

  @Column({ type: 'varchar', length: 20 })
  requirement!: Exclude<ProductHubRequirement, 'not_used'>;
}

import { Column, Entity, PrimaryColumn } from 'typeorm';

/** A piece's default expertise tags, in order. */
@Entity('product_hub_piece_expertise')
export class ProductHubPieceExpertise {
  @PrimaryColumn({ type: 'uuid' })
  pieceId!: string;

  @PrimaryColumn({ type: 'uuid' })
  tagId!: string;

  @Column({ type: 'int', default: 0 })
  position!: number;
}

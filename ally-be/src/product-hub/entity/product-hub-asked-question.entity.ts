import { CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * 12-29: a question put in front of someone who decides, on one day (India time). The rows of a
 * day are what counts towards their limit; `questionId` is the id its own table (`kind`) uses.
 */
@Entity('product_hub_asked_questions')
export class ProductHubAskedQuestion {
  @PrimaryColumn({ type: 'int' })
  userId!: number;

  @PrimaryColumn({ type: 'date' })
  day!: string;

  @PrimaryColumn({ type: 'varchar', length: 16 })
  kind!: string;

  @PrimaryColumn({ type: 'varchar', length: 200 })
  questionId!: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;
}

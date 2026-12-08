import { Column, Entity, PrimaryColumn } from 'typeorm';

/** One row per person per IST day the Needs you email went out (chunk 07): at most one a day. */
@Entity('product_hub_daily_emails')
export class ProductHubDailyEmail {
  @PrimaryColumn({ type: 'int' })
  userId!: number;

  /** The IST day, YYYY-MM-DD. */
  @PrimaryColumn({ type: 'date' })
  day!: string;

  @Column({ type: 'int', default: 0 })
  items!: number;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  sentAt!: Date;
}

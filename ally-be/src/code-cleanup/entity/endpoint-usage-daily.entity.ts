import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * How often each API route was called on a UTC day, so code nobody uses can be found. Counts only:
 * never who called, the ids in the path, the query or the body.
 */
@Entity('endpoint_usage_daily')
export class EndpointUsageDaily {
  @PrimaryColumn({ type: 'date' })
  day!: string;

  @PrimaryColumn({ type: 'varchar', length: 10 })
  method!: string;

  /** The route's template without `/api`, e.g. `/v1/users/:id`. */
  @PrimaryColumn({ type: 'varchar', length: 300 })
  route!: string;

  @Column({ type: 'int', default: 0 })
  hits!: number;

  /** How many of the hits were answered with a 4xx or 5xx. */
  @Column({ type: 'int', default: 0 })
  refused!: number;
}

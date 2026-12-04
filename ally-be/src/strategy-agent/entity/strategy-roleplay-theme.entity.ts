import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

/**
 * A de-identified theme from learner roleplays (spec §5.3): published only when backed by at
 * least STRATEGY_THEMES.MIN_SESSIONS sessions from STRATEGY_THEMES.MIN_ORGS organisations. No
 * session id, learner id, organisation name or quote is ever stored here.
 */
@Entity('strategy_roleplay_themes')
export class StrategyRoleplayTheme {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  theme!: string;

  @Column({ type: 'text', default: '' })
  description!: string;

  @Column({ type: 'int' })
  sessionCount!: number;

  @Column({ type: 'int' })
  orgCount!: number;

  @Column({ type: 'timestamptz' })
  windowStart!: Date;

  @Column({ type: 'timestamptz' })
  windowEnd!: Date;

  @Column({ type: 'uuid', nullable: true })
  runId?: string | null;

  @CreateDateColumn()
  createdAt!: Date;
}

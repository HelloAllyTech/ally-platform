import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { LineSituation } from '../wisdom/wisdom';

/**
 * A staff member's verdict on one character line of a Lab run: does it sound
 * like a real caller ("real") or not ("not_real", with a reason). One row per
 * person per line; rating again replaces it. Every staff member's rating
 * counts the same. A line rated real by someone and not real by nobody is a
 * golden line. `situation` is where in the call the line came, copied from the
 * run's log when it was rated, so golden lines can be searched by it. Part of
 * the Lab's private wisdom store.
 */
@Entity('roleplay_lab_line_ratings')
@Index('uq_roleplay_lab_line_ratings_line_user', ['runId', 'seq', 'userId'], {
  unique: true,
})
export class RoleplayLabLineRating {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** The character line's `seq` in the run's transcript. */
  @Column({ type: 'int' })
  seq!: number;

  /** Who rated it. Null once that user is deleted. */
  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  @Column({ type: 'varchar', length: 16 })
  verdict!: 'real' | 'not_real';

  /** Why not real (RATING_REASONS); null for a real line. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  reason!: string | null;

  @Column({ type: 'text', default: '' })
  note!: string;

  @Column({ type: 'jsonb', nullable: true })
  situation!: LineSituation | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

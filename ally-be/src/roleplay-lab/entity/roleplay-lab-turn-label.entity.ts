import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * The micro-skill behaviours (ING-001: `MS-02.U2`…) a staff member heard in
 * one counselor turn of a Lab run. One row per person per turn; labelling
 * again replaces it. An empty list means "none of them". These labels are the
 * gold set the skill observer (ING-002) and the judges are checked against.
 * Part of the Lab's private wisdom store.
 */
@Entity('roleplay_lab_turn_labels')
@Index('uq_roleplay_lab_turn_labels_turn_user', ['runId', 'seq', 'userId'], {
  unique: true,
})
export class RoleplayLabTurnLabel {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'run_id', type: 'uuid' })
  runId!: string;

  /** The counselor (player) line's `seq`. */
  @Column({ type: 'int' })
  seq!: number;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId!: number | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  behaviours!: string[];

  @Column({ type: 'text', default: '' })
  note!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

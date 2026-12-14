import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/** Where a task stands. `done` is the only one that stamps `doneAt`. */
export const STAFF_TODO_STATUSES = [
  'todo',
  'in_progress',
  'blocked',
  'done',
] as const;
export type StaffTodoStatus = (typeof STAFF_TODO_STATUSES)[number];

/**
 * One task on the Ally team's shared to-do list. Shared by every admin holding
 * the `staff_todo` toggle. Platform-wide.
 */
@Entity('staff_todos')
export class StaffTodo extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 300 })
  title!: string;

  @Column({ type: 'varchar', length: 20, default: 'todo' })
  status!: StaffTodoStatus;

  /** The one person the task belongs to. Null when unassigned. */
  @Index('idx_staff_todos_owner')
  @Column({ name: 'owner_id', type: 'integer', nullable: true })
  ownerId!: number | null;

  /** The day it is due (a calendar date, not a timestamp). */
  @Column({ name: 'due_on', type: 'date', nullable: true })
  dueOn!: string | null;

  /** When it was marked done; null while it is not done. Set by the service. */
  @Column({ name: 'done_at', type: 'timestamptz', nullable: true })
  doneAt!: Date | null;

  /** Lowercased, de-duplicated free-text labels. */
  @Column({ type: 'text', array: true, default: () => "'{}'" })
  tags!: string[];

  @Column({ type: 'text', nullable: true })
  notes!: string | null;

  @Column({ name: 'created_by', type: 'integer', nullable: true })
  createdBy!: number | null;

  @Column({ name: 'updated_by', type: 'integer', nullable: true })
  updatedBy!: number | null;
}

import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/** A checklist item under a task. Deleted with its task. */
@Entity('staff_todo_subtasks')
@Index('idx_staff_todo_subtasks_todo_position', ['todoId', 'position'])
export class StaffTodoSubtask extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'todo_id', type: 'uuid' })
  todoId!: string;

  @Column({ type: 'varchar', length: 300 })
  title!: string;

  @Column({ type: 'boolean', default: false })
  done!: boolean;

  /** Order within the task, oldest first; a new sub-task goes last. */
  @Column({ type: 'integer', default: 0 })
  position!: number;
}

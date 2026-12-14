import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StaffTodoController } from './controller/staff-todo.controller';
import { StaffTodoSubtask } from './entity/staff-todo-subtask.entity';
import { StaffTodo } from './entity/staff-todo.entity';
import { StaffTodoSubtaskRepository } from './repository/staff-todo-subtask.repository';
import { StaffTodoRepository } from './repository/staff-todo.repository';
import { StaffTodoService } from './service/staff-todo.service';

/**
 * To-do: the admin console's shared internal task list. Gated by the
 * `staff_todo` feature toggle; see StaffTodoController.
 */
@Module({
  imports: [TypeOrmModule.forFeature([StaffTodo, StaffTodoSubtask])],
  controllers: [StaffTodoController],
  providers: [
    StaffTodoRepository,
    StaffTodoSubtaskRepository,
    StaffTodoService,
  ],
})
export class StaffTodoModule {}

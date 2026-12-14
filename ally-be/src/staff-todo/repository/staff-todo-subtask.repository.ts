import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';

import { StaffTodoSubtask } from '../entity/staff-todo-subtask.entity';

@Injectable()
export class StaffTodoSubtaskRepository extends Repository<StaffTodoSubtask> {
  constructor(private readonly dataSource: DataSource) {
    super(StaffTodoSubtask, dataSource.createEntityManager());
  }
}

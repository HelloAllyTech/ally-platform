import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';

import { StaffTodo } from '../entity/staff-todo.entity';

@Injectable()
export class StaffTodoRepository extends Repository<StaffTodo> {
  constructor(private readonly dataSource: DataSource) {
    super(StaffTodo, dataSource.createEntityManager());
  }
}

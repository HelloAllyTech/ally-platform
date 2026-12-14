import { DataSource } from 'typeorm';

import { ExecutionManager } from 'src/common/execution/execution-manager';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';

import { StaffTodoSubtask } from '../../entity/staff-todo-subtask.entity';
import { StaffTodo } from '../../entity/staff-todo.entity';
import { StaffTodoSubtaskRepository } from '../../repository/staff-todo-subtask.repository';
import { StaffTodoRepository } from '../../repository/staff-todo.repository';
import { StaffTodoService } from '../staff-todo.service';

/**
 * The To-do list on real Postgres: the list's raw SQL (snake_case columns, the tags array, the
 * sub-task EXISTS), its two orders, and the CHECK that keeps `done_at` in step with `status`.
 * Mocked repositories cannot see any of these.
 */
describePg('StaffTodoService (Postgres)', () => {
  let dataSource: DataSource;
  let service: StaffTodoService;
  const ME = 7701;

  beforeAll(async () => {
    dataSource = await openTestDataSource([StaffTodo, StaffTodoSubtask]);
    service = new StaffTodoService(
      new StaffTodoRepository(dataSource),
      new StaffTodoSubtaskRepository(dataSource),
      {
        listEnabledHolderIds: async () => [ME],
        isWithheld: async () => false,
      } as never,
      dataSource,
    );
  });
  afterAll(() => closeTestDataSource(dataSource));

  beforeEach(async () => {
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(String(ME));
    await dataSource.query(`TRUNCATE staff_todo_subtasks, staff_todos CASCADE`);
    await dataSource.query(
      `INSERT INTO users (id, email, name, status, username, tenant_id)
       VALUES ($1, 'asha.todo@example.test', 'Asha Rao', 'active', 'asha-todo', 't1')
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [ME],
    );
  });
  afterEach(() => jest.restoreAllMocks());

  it('lists open tasks soonest due first, undated last, and leaves out done ones', async () => {
    const undated = await service.create({ title: 'Undated' });
    const later = await service.create({ title: 'Later', dueOn: '2027-01-20' });
    const sooner = await service.create({
      title: 'Sooner',
      dueOn: '2027-01-02',
    });
    const done = await service.create({ title: 'Finished' });
    await service.update(done.id, { status: 'done' });

    const { todos } = await service.list('open');

    expect(todos.map((t) => t.id)).toEqual([sooner.id, later.id, undated.id]);
    expect(todos[0]).toEqual(
      expect.objectContaining({
        dueOn: '2027-01-02',
        ownerId: ME,
        ownerName: 'Asha Rao',
        createdByName: 'Asha Rao',
        tags: [],
        subtasks: [],
      }),
    );
  });

  it('lists done tasks newest done first, with their done date', async () => {
    const first = await service.create({ title: 'First done' });
    const second = await service.create({ title: 'Second done' });
    await service.update(first.id, { status: 'done' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    await service.update(second.id, { status: 'done' });

    const { todos } = await service.list('done');

    expect(todos.map((t) => t.id)).toEqual([second.id, first.id]);
    expect(todos.every((t) => t.doneAt !== null)).toBe(true);
  });

  it('finds a task by its title, notes, tags or a sub-task', async () => {
    const byTitle = await service.create({ title: 'Renew the domain' });
    const byNotes = await service.create({
      title: 'Plain',
      notes: 'Ask about the invoice',
    });
    const byTag = await service.create({ title: 'Tagged', tags: ['Board'] });
    const bySubtask = await service.create({ title: 'Parent' });
    await service.addSubtask(bySubtask.id, { title: 'Call the printer' });
    await service.create({ title: 'Unrelated' });

    const ids = async (term: string) =>
      (await service.list('open', term)).todos.map((t) => t.id);

    expect(await ids('DOMAIN')).toEqual([byTitle.id]);
    expect(await ids('invoice')).toEqual([byNotes.id]);
    expect(await ids('board')).toEqual([byTag.id]);
    expect(await ids('printer')).toEqual([bySubtask.id]);
  });

  it('matches a typed % literally', async () => {
    const percent = await service.create({ title: 'Cut costs by 10%' });
    await service.create({ title: 'Cut costs by 100' });

    const { todos } = await service.list('open', '10%');

    expect(todos.map((t) => t.id)).toEqual([percent.id]);
  });

  it('keeps sub-tasks in the order they were added and deletes them with the task', async () => {
    const todo = await service.create({ title: 'Launch' });
    await service.addSubtask(todo.id, { title: 'One' });
    await service.addSubtask(todo.id, { title: 'Two' });
    const withThree = await service.addSubtask(todo.id, { title: 'Three' });
    expect(withThree.subtasks.map((s) => s.title)).toEqual([
      'One',
      'Two',
      'Three',
    ]);

    await service.remove(todo.id);

    const [{ n }] = await dataSource.query(
      `SELECT count(*)::int AS n FROM staff_todo_subtasks WHERE todo_id = $1`,
      [todo.id],
    );
    expect(n).toBe(0);
  });

  it('refuses a done task without a done date at the database', async () => {
    await expect(
      dataSource.query(
        `INSERT INTO staff_todos (title, status) VALUES ('Sneaky', 'done')`,
      ),
    ).rejects.toThrow(/CHK_staff_todos_done_at/);
  });
});

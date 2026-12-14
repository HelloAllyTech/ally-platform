import { BadRequestException } from '@nestjs/common';

import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { NotFoundException } from 'src/exception/custom.exception';

import type { StaffTodoSubtaskRepository } from '../../repository/staff-todo-subtask.repository';
import type { StaffTodoRepository } from '../../repository/staff-todo.repository';
import {
  SUBTASKS_MAX,
  StaffTodoService,
  applyStatus,
  escapeLike,
  normalizeTags,
} from '../staff-todo.service';

const ME = 7;

const task = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  title: 'Send the board pack',
  status: 'todo',
  ownerId: ME,
  dueOn: null,
  doneAt: null,
  tags: [],
  notes: null,
  createdBy: ME,
  updatedBy: ME,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
  ...over,
});

describe('normalizeTags', () => {
  it('trims, drops a leading #, hyphenates spaces and lowercases', () => {
    expect(normalizeTags(['  #Q1 Plan ', 'Ops'])).toEqual(['q1-plan', 'ops']);
  });

  it('drops blanks and duplicates, keeping the first spelling’s place', () => {
    expect(normalizeTags(['ops', '', '  ', 'OPS', '#ops', 'web'])).toEqual([
      'ops',
      'web',
    ]);
  });

  it('caps the number of tags', () => {
    const many = Array.from({ length: 20 }, (_, i) => `t${i}`);
    expect(normalizeTags(many)).toHaveLength(12);
  });
});

describe('applyStatus', () => {
  const now = new Date('2026-12-14T09:00:00Z');

  it('stamps the done date when a task is marked done', () => {
    const todo = { status: 'in_progress' as const, doneAt: null };
    applyStatus(todo, 'done', now);
    expect(todo).toEqual({ status: 'done', doneAt: now });
  });

  it('keeps the original done date when it is already done', () => {
    const earlier = new Date('2026-12-01T00:00:00Z');
    const todo = { status: 'done' as const, doneAt: earlier };
    applyStatus(todo, 'done', now);
    expect(todo.doneAt).toBe(earlier);
  });

  it('clears the done date when a task is reopened', () => {
    const todo = {
      status: 'done' as 'done' | 'todo',
      doneAt: now as Date | null,
    };
    applyStatus(todo, 'todo', now);
    expect(todo).toEqual({ status: 'todo', doneAt: null });
  });
});

describe('StaffTodoService', () => {
  let todos: {
    findOne: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };
  let subtasks: {
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
    maximum: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
  };
  let toggles: { listEnabledHolderIds: jest.Mock; isWithheld: jest.Mock };
  let dataSource: { query: jest.Mock };
  let service: StaffTodoService;

  beforeEach(() => {
    jest.spyOn(ExecutionManager, 'getUserId').mockReturnValue(String(ME));
    todos = {
      findOne: jest.fn(async () => task()),
      save: jest.fn(async (v) => ({ id: 't1', ...v })),
      create: jest.fn((v) => ({ ...v })),
      delete: jest.fn(),
    };
    subtasks = {
      find: jest.fn(async () => []),
      findOne: jest.fn(async () => null),
      count: jest.fn(async () => 0),
      maximum: jest.fn(async () => null),
      save: jest.fn(),
      create: jest.fn((v) => v),
      delete: jest.fn(),
    };
    toggles = {
      listEnabledHolderIds: jest.fn(async () => [ME, 9]),
      isWithheld: jest.fn(async () => false),
    };
    dataSource = {
      query: jest.fn(async (sql: string, params: unknown[] = []) => {
        if (!sql.includes('FROM "users"')) return [];
        const ids = (params[0] as number[]) ?? [];
        return [
          { id: ME, name: 'Zed' },
          { id: 9, name: 'Amy' },
        ].filter((u) => ids.includes(u.id));
      }),
    };
    service = new StaffTodoService(
      todos as unknown as StaffTodoRepository,
      subtasks as unknown as StaffTodoSubtaskRepository,
      toggles as never,
      dataSource as never,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  it('escapes LIKE wildcards in a search term', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });

  it('offers the holders of the To-do toggle, by name', async () => {
    const { people } = await service.people();

    expect(toggles.listEnabledHolderIds).toHaveBeenCalledWith(
      FeatureToggleKey.STAFF_TODO,
    );
    expect(people).toEqual([
      { userId: 9, name: 'Amy' },
      { userId: ME, name: 'Zed' },
    ]);
  });

  it('leaves out a holder restricted to some organisations', async () => {
    toggles.isWithheld.mockImplementation(async (id: number) => id === 9);

    const { people } = await service.people();

    expect(people.map((p) => p.userId)).toEqual([ME]);
  });

  it('makes a quick-added task mine, to do, with nothing else set', async () => {
    await service.create({ title: 'Book the venue' });

    expect(todos.save).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Book the venue',
        status: 'todo',
        ownerId: ME,
        createdBy: ME,
        doneAt: null,
        dueOn: null,
        tags: [],
        notes: null,
      }),
    );
    expect(toggles.listEnabledHolderIds).not.toHaveBeenCalled();
  });

  it('leaves a task unassigned when the owner is null', async () => {
    await service.create({ title: 'Someone pick this up', ownerId: null });

    expect(todos.save).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: null }),
    );
  });

  it('refuses an owner who lacks access when creating', async () => {
    await expect(
      service.create({ title: 'x', ownerId: 99 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(todos.save).not.toHaveBeenCalled();
  });

  it('stamps the done date when a task is created already done', async () => {
    await service.create({ title: 'Already handled', status: 'done' });

    const saved = todos.save.mock.calls[0][0];
    expect(saved.status).toBe('done');
    expect(saved.doneAt).toBeInstanceOf(Date);
  });

  it('normalises tags and blanks on create', async () => {
    await service.create({
      title: 'x',
      tags: ['#Ops', 'ops', 'Board Pack'],
      notes: '   ',
    });

    expect(todos.save).toHaveBeenCalledWith(
      expect.objectContaining({
        tags: ['ops', 'board-pack'],
        notes: null,
      }),
    );
  });

  it('stamps the done date when a task is marked done, and clears it on reopening', async () => {
    await service.update('t1', { status: 'done' });
    const done = todos.save.mock.calls[0][0];
    expect(done.status).toBe('done');
    expect(done.doneAt).toBeInstanceOf(Date);

    todos.findOne.mockResolvedValue(
      task({ status: 'done', doneAt: new Date('2026-12-10T10:00:00Z') }),
    );
    await service.update('t1', { status: 'in_progress' });
    const reopened = todos.save.mock.calls[1][0];
    expect(reopened.status).toBe('in_progress');
    expect(reopened.doneAt).toBeNull();
  });

  it('does not re-check an owner that is unchanged', async () => {
    todos.findOne.mockResolvedValue(task({ ownerId: 42 }));

    await service.update('t1', { notes: 'New note', ownerId: 42 });

    expect(toggles.listEnabledHolderIds).not.toHaveBeenCalled();
    expect(todos.save).toHaveBeenCalled();
  });

  it('refuses changing to an owner without access', async () => {
    await expect(service.update('t1', { ownerId: 99 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(todos.save).not.toHaveBeenCalled();
  });

  it('clears the due date and owner with null', async () => {
    todos.findOne.mockResolvedValue(task({ dueOn: '2026-12-20', ownerId: 9 }));

    await service.update('t1', { dueOn: null, ownerId: null });

    expect(todos.save).toHaveBeenCalledWith(
      expect.objectContaining({ dueOn: null, ownerId: null }),
    );
  });

  it('answers a missing task with not found', async () => {
    todos.findOne.mockResolvedValue(null);

    await expect(service.get('nope')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.addSubtask('nope', { title: 'x' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns a task with its owner’s and creator’s names and its sub-tasks in order', async () => {
    todos.findOne.mockResolvedValue(task({ ownerId: 9 }));
    subtasks.find.mockResolvedValue([
      { id: 's1', todoId: 't1', title: 'Draft', done: true, position: 0 },
      { id: 's2', todoId: 't1', title: 'Send', done: false, position: 1 },
    ]);

    const dto = await service.get('t1');

    expect(dto).toEqual(
      expect.objectContaining({
        ownerId: 9,
        ownerName: 'Amy',
        createdById: ME,
        createdByName: 'Zed',
        doneAt: null,
        subtasks: [
          { id: 's1', title: 'Draft', done: true },
          { id: 's2', title: 'Send', done: false },
        ],
      }),
    );
  });

  it('adds a sub-task after the last one', async () => {
    subtasks.maximum.mockResolvedValue(3);

    await service.addSubtask('t1', { title: 'Print copies' });

    expect(subtasks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        todoId: 't1',
        title: 'Print copies',
        done: false,
        position: 4,
      }),
    );
  });

  it('starts the first sub-task at position 0', async () => {
    await service.addSubtask('t1', { title: 'First' });

    expect(subtasks.save).toHaveBeenCalledWith(
      expect.objectContaining({ position: 0 }),
    );
  });

  it('refuses a sub-task past the cap', async () => {
    subtasks.count.mockResolvedValue(SUBTASKS_MAX);

    await expect(
      service.addSubtask('t1', { title: 'One too many' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(subtasks.save).not.toHaveBeenCalled();
  });

  it('refuses a sub-task that belongs to another task', async () => {
    await expect(
      service.updateSubtask('t1', 's9', { done: true }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(subtasks.findOne).toHaveBeenCalledWith({
      where: { id: 's9', todoId: 't1' },
    });
  });

  it('ticks off a sub-task', async () => {
    subtasks.findOne.mockResolvedValue({
      id: 's1',
      todoId: 't1',
      title: 'Draft',
      done: false,
      position: 0,
    });

    await service.updateSubtask('t1', 's1', { done: true });

    expect(subtasks.save).toHaveBeenCalledWith(
      expect.objectContaining({ id: 's1', done: true, title: 'Draft' }),
    );
  });
});

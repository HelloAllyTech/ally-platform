import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { NotFoundException } from 'src/exception/custom.exception';
import { LoggerService } from 'src/logger/logger.service';

import {
  CreateStaffTodoDto,
  CreateStaffTodoSubtaskDto,
  StaffTodoDto,
  StaffTodoListDto,
  StaffTodoPeopleDto,
  StaffTodoPersonDto,
  StaffTodoView,
  TAG_MAX,
  TAGS_MAX,
  UpdateStaffTodoDto,
  UpdateStaffTodoSubtaskDto,
} from '../dto/staff-todo.dto';
import { StaffTodo, type StaffTodoStatus } from '../entity/staff-todo.entity';
import { StaffTodoSubtask } from '../entity/staff-todo-subtask.entity';
import { StaffTodoSubtaskRepository } from '../repository/staff-todo-subtask.repository';
import { StaffTodoRepository } from '../repository/staff-todo.repository';

const DEFAULT_LIMIT = 300;
/** Enough for any real checklist; stops a runaway script, not a person. */
export const SUBTASKS_MAX = 50;

/** Escapes LIKE wildcards so a typed `%` or `_` is matched literally. */
export const escapeLike = (term: string): string =>
  term.replace(/[\\%_]/g, (c) => `\\${c}`);

const blankToNull = (value: string | null | undefined): string | null =>
  value == null ? null : value.trim() || null;

/**
 * Tags as stored: trimmed, without a leading `#`, spaces turned into hyphens,
 * lowercased (so "Q1 Plan" and "q1-plan" are one tag), de-duplicated, and
 * capped in length and number.
 */
export const normalizeTags = (tags: string[]): string[] => {
  const out: string[] = [];
  for (const raw of tags) {
    const tag = raw
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .toLowerCase()
      .slice(0, TAG_MAX);
    if (tag && !out.includes(tag)) out.push(tag);
  }
  return out.slice(0, TAGS_MAX);
};

/**
 * Moves a task to `status`. The done date follows the status: stamped when a
 * task becomes done, kept while it stays done, cleared when it is reopened.
 */
export const applyStatus = (
  todo: Pick<StaffTodo, 'status' | 'doneAt'>,
  status: StaffTodoStatus,
  now: Date,
): void => {
  if (todo.status === status) return;
  todo.status = status;
  todo.doneAt = status === 'done' ? now : null;
};

/**
 * The admin console's To-do tab: the Ally team's shared internal task list.
 *
 * Every holder of the `staff_todo` toggle sees and edits every task; the
 * controller's guard is the access check. The rules enforced here are who may
 * own a task (someone who holds the toggle too), how the done date follows the
 * status, and how tags are normalised.
 */
@Injectable()
export class StaffTodoService {
  private readonly logger = LoggerService.getInstance(StaffTodoService.name);

  constructor(
    private readonly todos: StaffTodoRepository,
    private readonly subtasks: StaffTodoSubtaskRepository,
    private readonly toggles: FeatureToggleService,
    private readonly dataSource: DataSource,
  ) {}

  // ---- Tasks -------------------------------------------------------------------

  async list(
    view: StaffTodoView = 'open',
    search?: string,
    limit = DEFAULT_LIMIT,
  ): Promise<StaffTodoListDto> {
    const qb = this.todos.createQueryBuilder('t');
    if (view === 'done') {
      qb.where(`t.status = 'done'`).orderBy('t.done_at', 'DESC', 'NULLS LAST');
    } else {
      // Soonest due first; undated tasks after, newest first.
      qb.where(`t.status <> 'done'`)
        .orderBy('t.due_on', 'ASC', 'NULLS LAST')
        .addOrderBy('t.createdAt', 'DESC');
    }
    const term = search?.trim();
    if (term) {
      qb.andWhere(
        `(t.title ILIKE :like OR t.notes ILIKE :like
          OR array_to_string(t.tags, ' ') ILIKE :like
          OR EXISTS (SELECT 1 FROM "staff_todo_subtasks" s
                      WHERE s.todo_id = t.id AND s.title ILIKE :like))`,
        { like: `%${escapeLike(term)}%` },
      );
    }
    const rows = await qb.limit(limit).getMany();
    return { todos: await this.toDtos(rows) };
  }

  async get(id: string): Promise<StaffTodoDto> {
    const [dto] = await this.toDtos([await this.findTodo(id)]);
    return dto;
  }

  async create(body: CreateStaffTodoDto): Promise<StaffTodoDto> {
    const userId = this.userId();
    // Omitted means "mine": the quick-add line sends only a title.
    const ownerId = body.ownerId === undefined ? userId : body.ownerId;
    if (body.ownerId != null) await this.assertOwner(body.ownerId);
    const todo = this.todos.create({
      title: body.title,
      status: 'todo',
      doneAt: null,
      ownerId,
      dueOn: body.dueOn ?? null,
      tags: normalizeTags(body.tags ?? []),
      notes: blankToNull(body.notes),
      createdBy: userId,
      updatedBy: userId,
    });
    if (body.status) applyStatus(todo, body.status, new Date());
    const saved = await this.todos.save(todo);
    this.logger.info(`[To-do] Task ${saved.id} created by user ${userId}`);
    return this.get(saved.id);
  }

  async update(id: string, body: UpdateStaffTodoDto): Promise<StaffTodoDto> {
    const todo = await this.findTodo(id);
    if (
      body.ownerId !== undefined &&
      body.ownerId !== null &&
      body.ownerId !== todo.ownerId
    ) {
      // Only a *change* is checked, so editing a task whose owner has since
      // lost access does not fail.
      await this.assertOwner(body.ownerId);
    }
    if (body.title !== undefined) todo.title = body.title;
    if (body.status !== undefined) applyStatus(todo, body.status, new Date());
    if (body.ownerId !== undefined) todo.ownerId = body.ownerId;
    if (body.dueOn !== undefined) todo.dueOn = body.dueOn;
    if (body.tags !== undefined) todo.tags = normalizeTags(body.tags);
    if (body.notes !== undefined) todo.notes = blankToNull(body.notes);
    todo.updatedBy = this.userId();
    await this.todos.save(todo);
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const todo = await this.findTodo(id);
    await this.todos.delete({ id: todo.id });
    this.logger.info(`[To-do] Task ${id} deleted by user ${this.userId()}`);
  }

  // ---- Sub-tasks ---------------------------------------------------------------

  async addSubtask(
    todoId: string,
    body: CreateStaffTodoSubtaskDto,
  ): Promise<StaffTodoDto> {
    await this.findTodo(todoId);
    const count = await this.subtasks.count({ where: { todoId } });
    if (count >= SUBTASKS_MAX) {
      throw new BadRequestException(
        `A task can have at most ${SUBTASKS_MAX} sub-tasks.`,
      );
    }
    const last = await this.subtasks.maximum('position', { todoId });
    await this.subtasks.save(
      this.subtasks.create({
        todoId,
        title: body.title,
        done: false,
        position: (last ?? -1) + 1,
      }),
    );
    return this.get(todoId);
  }

  async updateSubtask(
    todoId: string,
    subtaskId: string,
    body: UpdateStaffTodoSubtaskDto,
  ): Promise<StaffTodoDto> {
    const subtask = await this.findSubtask(todoId, subtaskId);
    if (body.title !== undefined) subtask.title = body.title;
    if (body.done !== undefined) subtask.done = body.done;
    await this.subtasks.save(subtask);
    return this.get(todoId);
  }

  async removeSubtask(
    todoId: string,
    subtaskId: string,
  ): Promise<StaffTodoDto> {
    const subtask = await this.findSubtask(todoId, subtaskId);
    await this.subtasks.delete({ id: subtask.id });
    return this.get(todoId);
  }

  // ---- Owners ------------------------------------------------------------------

  /** Everyone who holds the To-do toggle: the choices for a task's owner. */
  async people(): Promise<StaffTodoPeopleDto> {
    return { people: await this.eligibleOwners() };
  }

  private async eligibleOwners(): Promise<StaffTodoPersonDto[]> {
    const holderIds = await this.toggles.listEnabledHolderIds(
      FeatureToggleKey.STAFF_TODO,
    );
    if (!holderIds.length) return [];
    // An admin restricted to some organizations is refused this platform-wide
    // surface by the guard, so they are not a choice either.
    const withheld = await Promise.all(
      holderIds.map((id) =>
        this.toggles.isWithheld(id, FeatureToggleKey.STAFF_TODO),
      ),
    );
    const ids = holderIds.filter((_, i) => !withheld[i]);
    const names = await this.nameMap(ids);
    return [...names.entries()]
      .map(([userId, name]) => ({ userId, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async assertOwner(userId: number): Promise<void> {
    const eligible = await this.eligibleOwners();
    if (!eligible.some((p) => p.userId === userId)) {
      throw new BadRequestException(
        'A task’s owner must be someone with access to To-do.',
      );
    }
  }

  // ---- Helpers -----------------------------------------------------------------

  private async findTodo(id: string): Promise<StaffTodo> {
    const todo = await this.todos.findOne({ where: { id } });
    if (!todo) throw new NotFoundException('Task not found');
    return todo;
  }

  private async findSubtask(
    todoId: string,
    subtaskId: string,
  ): Promise<StaffTodoSubtask> {
    const subtask = await this.subtasks.findOne({
      where: { id: subtaskId, todoId },
    });
    if (!subtask) throw new NotFoundException('Sub-task not found');
    return subtask;
  }

  private async toDtos(rows: StaffTodo[]): Promise<StaffTodoDto[]> {
    if (!rows.length) return [];
    const subtasks = await this.subtasks.find({
      where: { todoId: In(rows.map((r) => r.id)) },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    const subtasksByTodo = new Map<string, StaffTodoSubtask[]>();
    for (const s of subtasks) {
      const list = subtasksByTodo.get(s.todoId) ?? [];
      list.push(s);
      subtasksByTodo.set(s.todoId, list);
    }
    const names = await this.nameMap(
      rows
        .flatMap((r) => [r.ownerId, r.createdBy])
        .filter((v): v is number => v != null),
    );
    const nameOf = (id: number | null) =>
      id != null ? (names.get(id) ?? null) : null;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      ownerId: r.ownerId,
      ownerName: nameOf(r.ownerId),
      dueOn: r.dueOn,
      doneAt: r.doneAt ? r.doneAt.toISOString() : null,
      tags: r.tags ?? [],
      notes: r.notes,
      subtasks: (subtasksByTodo.get(r.id) ?? []).map((s) => ({
        id: s.id,
        title: s.title,
        done: s.done,
      })),
      createdById: r.createdBy,
      createdByName: nameOf(r.createdBy),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  private async nameMap(userIds: number[]): Promise<Map<number, string>> {
    const unique = [...new Set(userIds)];
    if (!unique.length) return new Map();
    const users: { id: number; name: string | null }[] =
      await this.dataSource.query(
        `SELECT id, name FROM "users" WHERE id = ANY($1)`,
        [unique],
      );
    return new Map(users.map((u) => [Number(u.id), u.name || `User ${u.id}`]));
  }

  private userId(): number | null {
    const id = ExecutionManager.getUserId();
    return id ? Number(id) : null;
  }
}

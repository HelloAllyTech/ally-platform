import { FC, useState } from "react";

import { Ban, Circle, CircleCheck, CircleDot, ListChecks } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { StaffTodo, StaffTodoStatus, useUpdateStaffTodoMutation } from "@api";
import { ROUTES, en } from "@constants";

import { dueGroupOf, formatShortDay, subtaskProgress, toIsoDay } from "./todoListView";

interface TodoRowProps {
  todo: StaffTodo;
  /** "YYYY-MM-DD" in the viewer's timezone. */
  today: string;
}

/** Set on the way in from the list, so closing the task can go back rather than forward. */
export interface TodoLinkState {
  fromList: true;
}

/** The status a task goes back to when "done" is undone or a done task is reopened. */
const reopenedStatus = (todo: StaffTodo): StaffTodoStatus =>
  todo.status === "done" ? "todo" : todo.status;

/**
 * One task: a round tick on the left that marks it done (or reopens it) in one tap, and the rest
 * of the row is a link to the task's own address, which opens it — so it can also be opened in a
 * new tab or its link copied with a long-press. Status is an icon and a word, never a colour alone.
 */
export const TodoRow: FC<TodoRowProps> = ({ todo, today }) => {
  const t = en.staffTodo;
  const [updateTodo] = useUpdateStaffTodoMutation();
  // Shown at once while the save is in flight; the refetch then moves the task out of this view.
  const [optimisticDone, setOptimisticDone] = useState<boolean | null>(null);
  const isDone = optimisticDone ?? todo.status === "done";
  const { done: subDone, total: subTotal } = subtaskProgress(todo);
  const group = isDone ? null : dueGroupOf(todo.dueOn, today);

  const setStatus = async (status: StaffTodoStatus) =>
    updateTodo({ id: todo.id, data: { status } });

  const toggle = async () => {
    const wasDone = todo.status === "done";
    const before = reopenedStatus(todo);
    setOptimisticDone(!wasDone);
    const result = await setStatus(wasDone ? "todo" : "done");
    if ("error" in result && result.error) {
      setOptimisticDone(null);
      toast.error(t.toasts.saveFailed);
      return;
    }
    if (wasDone) {
      toast.success(t.toasts.reopened(todo.title));
    } else {
      toast.success(t.toasts.done(todo.title), {
        action: { label: t.toasts.undo, onClick: () => void setStatus(before) },
      });
    }
  };

  let dueText: string | null = null;
  if (isDone && todo.doneAt) dueText = t.row.done(formatShortDay(toIsoDay(new Date(todo.doneAt))));
  else if (group === "overdue" && todo.dueOn) dueText = t.row.overdue(formatShortDay(todo.dueOn));
  else if (group === "today") dueText = t.row.dueToday;
  else if (todo.dueOn) dueText = t.row.due(formatShortDay(todo.dueOn));

  return (
    <li className="flex items-start gap-1" data-testid="todo-row">
      <button
        type="button"
        role="checkbox"
        aria-checked={isDone}
        aria-label={isDone ? t.row.reopen(todo.title) : t.row.markDone(todo.title)}
        onClick={toggle}
        className="flex h-11 w-11 shrink-0 items-center justify-center text-typography-700 hover:text-primary-500"
        data-testid="todo-toggle"
      >
        {isDone ? (
          <CircleCheck size={22} className="text-primary-500" aria-hidden />
        ) : (
          <Circle size={22} aria-hidden />
        )}
      </button>
      <Link
        to={ROUTES.STAFF_TODO_TASK(todo.id)}
        state={{ fromList: true } satisfies TodoLinkState}
        aria-label={t.row.open(todo.title)}
        className="flex min-h-[44px] min-w-0 flex-1 flex-col gap-1 py-2.5 pr-1 text-left no-underline active:bg-background-secondary md:hover:bg-background-secondary"
        data-testid="todo-open"
      >
        <span
          className={`break-words text-base md:text-sm ${
            isDone ? "text-typography-700 line-through" : "text-typography-900"
          }`}
        >
          {todo.title}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-typography-700">
          {todo.status === "in_progress" && !isDone && (
            <span className="inline-flex items-center gap-1 text-typography-900">
              <CircleDot size={12} aria-hidden />
              {t.status.in_progress}
            </span>
          )}
          {todo.status === "blocked" && !isDone && (
            <span className="inline-flex items-center gap-1 text-destructive-500">
              <Ban size={12} aria-hidden />
              {t.status.blocked}
            </span>
          )}
          {dueText && (
            <span
              className={group === "overdue" ? "font-medium text-destructive-500" : undefined}
              data-testid="todo-due"
            >
              {dueText}
            </span>
          )}
          <span>{todo.ownerName ?? t.row.unassigned}</span>
          {subTotal > 0 && (
            <span
              className="inline-flex items-center gap-1"
              aria-label={t.row.subtasks(subDone, subTotal)}
            >
              <ListChecks size={12} aria-hidden />
              {subDone}/{subTotal}
            </span>
          )}
          {todo.tags.map(tag => (
            <span key={tag} className="border border-border-light px-1.5 text-typography-900">
              {tag}
            </span>
          ))}
        </span>
      </Link>
    </li>
  );
};

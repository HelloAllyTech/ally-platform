import { FC, FormEvent, useState } from "react";

import { Circle, CircleCheck, X } from "lucide-react";
import { toast } from "sonner";

import { Button as DsButton, Input } from "@ally-ui-mono/design-system";
import {
  StaffTodoSubtask,
  useAddStaffTodoSubtaskMutation,
  useDeleteStaffTodoSubtaskMutation,
  useUpdateStaffTodoSubtaskMutation,
} from "@api";
import { Button } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";

interface TodoSubtasksProps {
  todoId: string;
  subtasks: StaffTodoSubtask[];
}

/**
 * A task's checklist. Unlike the fields above it, every change here saves at once — a tick is
 * not something anyone expects to have to save.
 */
export const TodoSubtasks: FC<TodoSubtasksProps> = ({ todoId, subtasks }) => {
  const t = en.staffTodo.panel;
  const [draft, setDraft] = useState("");
  const [addSubtask, { isLoading: isAdding }] = useAddStaffTodoSubtaskMutation();
  const [updateSubtask] = useUpdateStaffTodoSubtaskMutation();
  const [deleteSubtask] = useDeleteStaffTodoSubtaskMutation();
  const done = subtasks.filter(s => s.done).length;

  const fail = (result: { error?: unknown }) => {
    if (result.error) toast.error(en.staffTodo.toasts.subtaskFailed);
  };

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title) return;
    const result = await addSubtask({ todoId, title });
    fail(result);
    if (!("error" in result && result.error)) setDraft("");
  };

  return (
    <section className="flex flex-col gap-2" data-testid="todo-subtasks">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm font-medium text-typography-900">{t.subtasks}</h3>
        {subtasks.length > 0 && (
          <span className="text-xs text-typography-700">
            {t.subtasksCount(done, subtasks.length)}
          </span>
        )}
      </div>
      {subtasks.length === 0 ? (
        <p className="text-sm text-typography-700">{t.noSubtasks}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border-light border-y border-border-light">
          {subtasks.map(subtask => (
            <li key={subtask.id} className="flex items-center gap-1">
              <DsButton
                variant="ghost"
                iconOnly
                role="checkbox"
                aria-checked={subtask.done}
                aria-label={t.subtaskToggle(subtask.title, subtask.done)}
                onClick={async () =>
                  fail(
                    await updateSubtask({
                      todoId,
                      subtaskId: subtask.id,
                      data: { done: !subtask.done },
                    }),
                  )
                }
                icon={
                  subtask.done ? (
                    <CircleCheck size={20} className="text-ds-accent" aria-hidden />
                  ) : (
                    <Circle size={20} aria-hidden />
                  )
                }
              />
              <span
                className={`min-w-0 flex-1 break-words text-base md:text-sm ${
                  subtask.done ? "text-typography-700 line-through" : "text-typography-900"
                }`}
              >
                {subtask.title}
              </span>
              <DsButton
                variant="ghost"
                iconOnly
                aria-label={t.removeSubtask(subtask.title)}
                onClick={async () => fail(await deleteSubtask({ todoId, subtaskId: subtask.id }))}
                icon={<X size={16} aria-hidden />}
              />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={handleAdd} className="flex items-center gap-2">
        <label htmlFor="todo-subtask-new" className="sr-only">
          {t.subtaskPlaceholder}
        </label>
        <div className="min-w-0 flex-1">
          <Input
            id="todo-subtask-new"
            type="text"
            value={draft}
            onChange={e => setDraft(e.target.value)}
            placeholder={t.subtaskPlaceholder}
            maxLength={300}
            enterKeyHint="enter"
          />
        </div>
        <Button
          type="submit"
          variant={ButtonVariant.TERTIARY}
          disabled={!draft.trim() || isAdding}
          className="shrink-0"
        >
          {t.subtaskAdd}
        </Button>
      </form>
    </section>
  );
};

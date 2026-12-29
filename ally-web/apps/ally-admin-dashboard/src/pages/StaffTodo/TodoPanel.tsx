import { FC, useEffect, useMemo, useState } from "react";

import { Link2 } from "lucide-react";
import { toast } from "sonner";

import {
  Button as DsButton,
  Dropdown,
  Field,
  Textarea,
  Tooltip,
  TooltipProvider,
} from "@ally-ui-mono/design-system";
import {
  StaffTodo,
  StaffTodoBody,
  StaffTodoStatus,
  useDeleteStaffTodoMutation,
  useGetStaffTodoOwnersQuery,
  useGetStaffTodoQuery,
  useUpdateStaffTodoMutation,
} from "@api";
import { TooltipIcon } from "@assets";
import { ActionConfirmationPopup, Button, EntitySidePanel } from "@components";
import { ButtonVariant } from "@components/types";
import { en } from "@constants";
import { formatTimestamp } from "@pages/Contacts/formatDay";
import { useIsMobile } from "@pages/Contacts/useIsMobile";

import { DueDatePicker } from "./DueDatePicker";
import { TagInput } from "./TagInput";
import { taskAddress } from "./todoListView";
import { TodoSubtasks } from "./TodoSubtasks";

export interface TodoFormValues {
  title: string;
  status: StaffTodoStatus;
  /** "" is unassigned; otherwise the user id as a string (a dropdown's value). */
  ownerId: string;
  /** "YYYY-MM-DD" or "". */
  dueOn: string;
  tags: string[];
  notes: string;
}

export const toFormValues = (todo: StaffTodo): TodoFormValues => ({
  title: todo.title,
  status: todo.status,
  ownerId: todo.ownerId == null ? "" : String(todo.ownerId),
  dueOn: todo.dueOn ?? "",
  tags: todo.tags,
  notes: todo.notes ?? "",
});

/** Only what changed, so a save never overwrites a field someone else just changed. */
export const diffFormValues = (values: TodoFormValues, original: TodoFormValues): StaffTodoBody => {
  const body: StaffTodoBody = {};
  if (values.title.trim() !== original.title) body.title = values.title.trim();
  if (values.status !== original.status) body.status = values.status;
  if (values.ownerId !== original.ownerId)
    body.ownerId = values.ownerId === "" ? null : Number(values.ownerId);
  if (values.dueOn !== original.dueOn) body.dueOn = values.dueOn || null;
  if (values.tags.join("\n") !== original.tags.join("\n")) body.tags = values.tags;
  if (values.notes !== original.notes) body.notes = values.notes;
  return body;
};

const STATUSES: StaffTodoStatus[] = ["todo", "in_progress", "blocked", "done"];

interface TodoPanelProps {
  todoId: string;
  /** Every tag in use, offered while typing a new one. */
  knownTags: string[];
  onClose: () => void;
}

/** Edit one task: its fields with Save, and its sub-tasks, which save as they change. */
export const TodoPanel: FC<TodoPanelProps> = ({ todoId, knownTags, onClose }) => {
  const t = en.staffTodo.panel;
  const isMobile = useIsMobile();
  const size = isMobile ? "md" : "sm";

  const { data: todo, isLoading, isError } = useGetStaffTodoQuery(todoId);
  const { data: ownersData } = useGetStaffTodoOwnersQuery();
  const [updateTodo, { isLoading: isSaving }] = useUpdateStaffTodoMutation();
  const [deleteTodo, { isLoading: isDeleting }] = useDeleteStaffTodoMutation();

  const original = useMemo(() => (todo ? toFormValues(todo) : null), [todo]);
  const [values, setValues] = useState<TodoFormValues | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Load the saved values into the form once per task — not on every refetch, which would
  // overwrite what is being typed whenever a sub-task is ticked.
  useEffect(() => {
    if (todo && loadedId !== todo.id) {
      setValues(toFormValues(todo));
      setLoadedId(todo.id);
    }
  }, [todo, loadedId]);

  const set = <K extends keyof TodoFormValues>(key: K, value: TodoFormValues[K]) =>
    setValues(prev => (prev ? { ...prev, [key]: value } : prev));

  // The people the server offers, plus the current owner if they have since lost access, so the
  // dropdown never silently shows "Unassigned" for a task that has an owner.
  const ownerChoices = useMemo(() => {
    const choices = (ownersData?.people ?? []).map(p => ({
      value: String(p.userId),
      label: p.name,
    }));
    if (todo?.ownerId != null && !choices.some(c => c.value === String(todo.ownerId))) {
      choices.push({
        value: String(todo.ownerId),
        label: todo.ownerName ?? `User ${todo.ownerId}`,
      });
    }
    return [{ value: "", label: t.noOwner }, ...choices];
  }, [ownersData, todo, t.noOwner]);

  const body = values && original ? diffFormValues(values, original) : {};
  const dirty = Object.keys(body).length > 0;
  const titleMissing = values ? values.title.trim() === "" : false;
  const blockedReason = titleMissing ? t.titleRequired : undefined;

  const handleSave = async () => {
    const result = await updateTodo({ id: todoId, data: body });
    if ("error" in result && result.error) {
      const message = (result.error as { data?: { message?: string | string[] } }).data?.message;
      toast.error(
        (Array.isArray(message) ? message[0] : message) ?? en.staffTodo.toasts.saveFailed,
      );
      return;
    }
    toast.success(en.staffTodo.toasts.saved);
    if ("data" in result && result.data) setValues(toFormValues(result.data));
  };

  const handleDelete = async () => {
    const result = await deleteTodo(todoId);
    setConfirmDelete(false);
    if ("error" in result && result.error) {
      toast.error(en.staffTodo.toasts.deleteFailed);
      return;
    }
    toast.success(en.staffTodo.toasts.deleted);
    onClose();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(taskAddress(window.location.origin, todoId));
      toast.success(en.staffTodo.toasts.linkCopied);
    } catch {
      toast.error(en.staffTodo.toasts.linkCopyFailed);
    }
  };

  return (
    <EntitySidePanel
      isOpen
      title={t.title}
      dirty={dirty}
      saveDisabled={!dirty || Boolean(blockedReason) || isSaving}
      saveDisabledReason={blockedReason}
      unsavedChangesWarning={t.unsavedChangesWarning}
      stickyFooter
      onClose={onClose}
      onSave={handleSave}
    >
      {isLoading || (!values && !isError) ? (
        <p className="text-typography-700">{t.loading}</p>
      ) : isError || !todo || !values ? (
        <p className="text-destructive-500">{t.loadFailed}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div
            className="grid grid-cols-2 gap-x-3 md:gap-x-4 gap-y-3 [&_input]:text-base [&_textarea]:text-base md:[&_input]:text-sm md:[&_textarea]:text-sm"
            data-testid="todo-details"
          >
            <div className="col-span-2 flex flex-col gap-1">
              <label htmlFor="todo-title" className="text-xs text-typography-700">
                {t.titleLabel}
              </label>
              <Textarea
                id="todo-title"
                aria-label={t.titleLabel}
                rows={2}
                maxLength={300}
                value={values.title}
                onChange={e => set("title", e.target.value.replace(/\n/g, " "))}
              />
            </div>

            <div className="col-span-2 md:col-span-1">
              <Field id="todo-status" label={t.status}>
                <Dropdown
                  options={STATUSES.map(s => ({ value: s, label: en.staffTodo.status[s] }))}
                  value={values.status}
                  onValueChange={status => set("status", status as StaffTodoStatus)}
                />
              </Field>
            </div>

            <div className="col-span-2 md:col-span-1">
              <Field
                id="todo-owner"
                label={t.owner}
                labelAddon={
                  <TooltipProvider>
                    <Tooltip label={t.ownerHelp}>
                      <DsButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t.ownerHelp}
                        icon={<TooltipIcon />}
                      />
                    </Tooltip>
                  </TooltipProvider>
                }
              >
                <Dropdown
                  options={ownerChoices}
                  value={values.ownerId}
                  onValueChange={ownerId => set("ownerId", ownerId)}
                />
              </Field>
            </div>

            <div className="col-span-2 md:col-span-1">
              <DueDatePicker
                id="todo-due"
                label={t.due}
                clearLabel={t.clearDue}
                size={size}
                value={values.dueOn}
                onChange={dueOn => set("dueOn", dueOn)}
              />
            </div>

            <div className="col-span-2">
              <TagInput
                id="todo-tags"
                label={t.tags}
                labelAddon={
                  <TooltipProvider>
                    <Tooltip label={t.tagsHelp}>
                      <DsButton
                        variant="ghost"
                        size="sm"
                        iconOnly
                        aria-label={t.tagsHelp}
                        icon={<TooltipIcon />}
                      />
                    </Tooltip>
                  </TooltipProvider>
                }
                placeholder={t.tagsPlaceholder}
                removeLabel={t.removeTag}
                tags={values.tags}
                suggestions={knownTags}
                onChange={tags => set("tags", tags)}
              />
            </div>

            <div className="col-span-2 flex flex-col gap-1">
              <label htmlFor="todo-notes" className="text-xs text-typography-700">
                {t.notes}
              </label>
              <Textarea
                id="todo-notes"
                aria-label={t.notes}
                rows={3}
                placeholder={t.notesPlaceholder}
                value={values.notes}
                onChange={e => set("notes", e.target.value)}
              />
            </div>
          </div>

          <TodoSubtasks todoId={todo.id} subtasks={todo.subtasks} />

          <div
            className="flex flex-col gap-0.5 text-xs text-typography-700"
            data-testid="todo-meta"
          >
            <span>{t.created(formatTimestamp(todo.createdAt), todo.createdByName)}</span>
            {todo.doneAt && <span>{t.doneOn(formatTimestamp(todo.doneAt))}</span>}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border-light pt-2">
            <TooltipProvider>
              <Tooltip label={t.copyLinkHelp}>
                <Button
                  variant={ButtonVariant.TEXT}
                  onClick={() => void copyLink()}
                  data-testid="todo-copy-link"
                >
                  <Link2 size={16} aria-hidden />
                  {t.copyLink}
                </Button>
              </Tooltip>
            </TooltipProvider>
            <Button
              variant={ButtonVariant.TEXT}
              onClick={() => setConfirmDelete(true)}
              disabled={isDeleting}
              className="text-destructive-500"
            >
              {t.delete}
            </Button>
          </div>
          <ActionConfirmationPopup
            isOpen={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            title={t.deleteTitle}
            description={t.deleteDescription(todo.title)}
            primaryButton={{ label: t.deleteConfirm, onClick: handleDelete }}
            secondaryButton={{ label: t.deleteCancel, onClick: () => setConfirmDelete(false) }}
          />
        </div>
      )}
    </EntitySidePanel>
  );
};

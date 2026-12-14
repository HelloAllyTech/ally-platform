import { FC, FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { Plus } from "lucide-react";
import { useSelector } from "react-redux";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  StaffTodoView,
  useCreateStaffTodoMutation,
  useGetStaffTodoOwnersQuery,
  useGetStaffTodosQuery,
} from "@api";
import { Button, EmptyState } from "@components";
import { ButtonVariant } from "@components/types";
import { ROUTES, en } from "@constants";
import { ChoiceDropdown } from "@pages/Contacts/ChoiceDropdown";
import { useIsMobile } from "@pages/Contacts/useIsMobile";
import { RootState } from "@store";

import {
  DEFAULT_FILTERS,
  StatusFilter,
  TodoFilters,
  collectTags,
  filterTodos,
  groupOpenTodos,
  hasActiveFilters,
  toIsoDay,
} from "./todoListView";
import { TodoPanel } from "./TodoPanel";
import { TodoLinkState, TodoRow } from "./TodoRow";

/**
 * To-do: the team's shared internal task list. Mobile first: one line to add a task at the top,
 * then search, a few filters, and the list grouped by when things are due. A tap on the round tick
 * marks a task done; a tap anywhere else opens it in a side panel with every field.
 *
 * Every task has its own address, `/todo/:todoId`: the open task is the URL, not page state, so a
 * task can be shared, bookmarked or reopened with Back. Both addresses are one route, so opening a
 * task keeps the list's search and filters as they were.
 */
export const StaffTodo: FC = () => {
  const t = en.staffTodo;
  const meId = useSelector((state: RootState) => state.user.user?.id ?? null);
  const isMobile = useIsMobile();
  const { todoId } = useParams<{ todoId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const openId = todoId ?? null;

  const [view, setView] = useState<StaffTodoView>("open");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<TodoFilters>(DEFAULT_FILTERS);
  const [draft, setDraft] = useState("");
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handle = setTimeout(() => setSearch(searchInput.trim()), 250);
    return () => clearTimeout(handle);
  }, [searchInput]);

  const { data, isLoading, isError } = useGetStaffTodosQuery({
    view,
    search: search || undefined,
    limit: 500,
  });
  const { data: ownersData } = useGetStaffTodoOwnersQuery();
  const [createTodo, { isLoading: isAdding }] = useCreateStaffTodoMutation();

  const allTodos = useMemo(() => data?.todos ?? [], [data]);
  // Done tasks have no status to filter by; the status filter only applies to open ones.
  const effectiveFilters = useMemo<TodoFilters>(
    () => (view === "done" ? { ...filters, status: "any" } : filters),
    [filters, view],
  );
  const todos = useMemo(
    () => filterTodos(allTodos, effectiveFilters, meId),
    [allTodos, effectiveFilters, meId],
  );
  const today = toIsoDay(new Date());
  const groups = useMemo(
    () => (view === "open" ? groupOpenTodos(todos, today) : [{ key: "done", todos }]),
    [todos, view, today],
  );
  const knownTags = useMemo(() => collectTags(allTodos), [allTodos]);
  const filtering = hasActiveFilters(effectiveFilters);

  const ownerChoices = useMemo(
    () => [
      { value: "mine", label: t.filters.ownerMine },
      { value: "all", label: t.filters.ownerAll },
      { value: "unassigned", label: t.filters.ownerUnassigned },
      ...(ownersData?.people ?? [])
        .filter(p => p.userId !== meId)
        .map(p => ({ value: String(p.userId), label: p.name })),
    ],
    [ownersData, meId, t.filters],
  );
  // The selected tag stays offered even when no task in this view carries it any more.
  const tagChoices = useMemo(() => {
    const tags =
      filters.tag !== "all" && !knownTags.includes(filters.tag)
        ? [...knownTags, filters.tag]
        : knownTags;
    return [
      { value: "all", label: t.filters.tagAll },
      ...tags.map(tag => ({ value: tag, label: tag })),
    ];
  }, [knownTags, filters.tag, t.filters.tagAll]);
  const statusChoices = [
    { value: "any", label: t.filters.statusAny },
    { value: "todo", label: t.status.todo },
    { value: "in_progress", label: t.status.in_progress },
    { value: "blocked", label: t.status.blocked },
  ];

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    const title = draft.trim();
    if (!title) return;
    const result = await createTodo({ title });
    if ("error" in result && result.error) {
      toast.error(t.toasts.addFailed);
      return;
    }
    toast.success(t.toasts.added(title));
    setDraft("");
    setView("open");
    // Ready for the next one: adding several in a row is the common case.
    addInputRef.current?.focus();
  };

  const emptyMessage = filtering
    ? t.list.noneMatch
    : search
      ? t.list.noMatches
      : view === "open"
        ? t.list.emptyOpen
        : t.list.emptyDone;
  const groupLabel: Record<string, string> = { ...t.groups, done: t.views.done };

  // Opened from this list: going back closes it and leaves no extra history entry. Opened from a
  // shared link: there is no list behind it, so close to the list in place.
  const closeTask = () => {
    if ((location.state as TodoLinkState | null)?.fromList) navigate(-1);
    else navigate(ROUTES.STAFF_TODO, { replace: true });
  };

  return (
    <div className="md:h-full md:overflow-y-auto custom-scrollbar font-primary flex flex-col pb-6 max-w-3xl">
      <div className="shrink-0">
        <h1 className="text-2xl text-typography-900 font-secondary">{t.title}</h1>
        <p className="hidden md:block text-sm text-typography-700 mt-1">{t.description}</p>
      </div>

      <form onSubmit={handleAdd} className="mt-3 md:mt-5 flex items-stretch gap-2 shrink-0">
        <label htmlFor="todo-add" className="sr-only">
          {t.add.label}
        </label>
        <input
          id="todo-add"
          ref={addInputRef}
          type="text"
          value={draft}
          onChange={e => setDraft(e.target.value)}
          placeholder={t.add.placeholder}
          maxLength={300}
          enterKeyHint="enter"
          autoComplete="off"
          className="h-12 md:h-10 min-w-0 flex-1 border-b border-border-dark bg-background-secondary px-3 text-base md:text-sm outline-none focus:outline focus:outline-2 focus:outline-primary-500"
          data-testid="todo-add-input"
        />
        <Button
          type="submit"
          disabled={!draft.trim() || isAdding}
          className="h-12 md:h-10 shrink-0"
          data-testid="todo-add-button"
        >
          <Plus size={18} aria-hidden />
          {t.add.button}
        </Button>
      </form>
      <p className="mt-1 text-xs text-typography-700 shrink-0">{t.add.hint}</p>

      <div className="mt-4 flex flex-col md:flex-row md:items-end gap-2 md:gap-3 shrink-0">
        <div
          role="group"
          aria-label={t.views.label}
          className="grid grid-cols-2 border border-border-dark md:w-48 shrink-0"
        >
          {(["open", "done"] as const).map(v => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`h-11 md:h-10 text-sm ${
                view === v
                  ? "bg-primary-500 text-white"
                  : "bg-white text-typography-900 hover:bg-background-secondary"
              }`}
              data-testid={`todo-view-${v}`}
            >
              {t.views[v]}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="todo-search" className="sr-only">
            {t.searchLabel}
          </label>
          <input
            id="todo-search"
            type="search"
            enterKeyHint="search"
            value={searchInput}
            onChange={e => setSearchInput(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full h-11 md:h-10 rounded border border-border-light px-3 bg-white text-base md:text-sm outline-none focus:border-primary-500"
            data-testid="todo-search"
          />
        </div>
      </div>

      <div className="mt-2 grid grid-cols-2 md:grid-cols-3 gap-2 shrink-0">
        <div className="min-w-0">
          <ChoiceDropdown
            id="todo-filter-owner"
            label={t.filters.owner}
            size={isMobile ? "md" : "sm"}
            choices={ownerChoices}
            value={filters.owner}
            onChange={owner => setFilters(prev => ({ ...prev, owner }))}
          />
        </div>
        <div className="min-w-0">
          <ChoiceDropdown
            id="todo-filter-tag"
            label={t.filters.tag}
            size={isMobile ? "md" : "sm"}
            choices={tagChoices}
            value={filters.tag}
            onChange={tag => setFilters(prev => ({ ...prev, tag }))}
          />
        </div>
        {view === "open" && (
          <div className="min-w-0 col-span-2 md:col-span-1">
            <ChoiceDropdown
              id="todo-filter-status"
              label={t.filters.status}
              size={isMobile ? "md" : "sm"}
              choices={statusChoices}
              value={filters.status}
              onChange={status => setFilters(prev => ({ ...prev, status: status as StatusFilter }))}
            />
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 md:justify-start shrink-0">
        {!isLoading && !isError && (
          <span className="text-sm text-typography-700" data-testid="todo-count">
            {/* "Showing 2 of 3" whenever anything is hidden, the default Mine included, so the
                list never reads as the whole team's when it isn't. */}
            {todos.length < allTodos.length
              ? t.filters.showing(todos.length, allTodos.length)
              : t.list.count(todos.length)}
          </span>
        )}
        {filtering && (
          <Button
            variant={ButtonVariant.TEXT}
            onClick={() => setFilters(DEFAULT_FILTERS)}
            data-testid="todo-clear-filters"
          >
            {t.filters.clear}
          </Button>
        )}
      </div>

      <div className="mt-1 md:flex-1">
        {isLoading ? (
          <p className="text-typography-700">{t.list.loading}</p>
        ) : isError ? (
          <p className="text-destructive-500">{t.list.loadFailed}</p>
        ) : todos.length === 0 ? (
          <EmptyState title={emptyMessage} hideActionButton />
        ) : (
          groups.map(group => (
            <section key={group.key} className="mt-3" aria-labelledby={`todo-group-${group.key}`}>
              <h2
                id={`todo-group-${group.key}`}
                className={`text-xs font-medium uppercase tracking-wide ${
                  group.key === "overdue" ? "text-destructive-500" : "text-typography-700"
                }`}
              >
                {groupLabel[group.key]} · {group.todos.length}
              </h2>
              <ul className="mt-1 flex flex-col divide-y divide-border-light border-y border-border-light">
                {group.todos.map(todo => (
                  <TodoRow key={todo.id} todo={todo} today={today} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      {openId && (
        <TodoPanel key={openId} todoId={openId} knownTags={knownTags} onClose={closeTask} />
      )}
    </div>
  );
};

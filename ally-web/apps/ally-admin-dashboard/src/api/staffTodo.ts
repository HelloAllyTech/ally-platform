import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** Where a task stands. Moving to `done` stamps `doneAt`; moving away clears it. */
export type StaffTodoStatus = "todo" | "in_progress" | "blocked" | "done";

export interface StaffTodoSubtask {
  id: string;
  title: string;
  done: boolean;
}

/** One task on the team's shared to-do list. */
export interface StaffTodo {
  id: string;
  title: string;
  status: StaffTodoStatus;
  ownerId: number | null;
  ownerName: string | null;
  /** YYYY-MM-DD */
  dueOn: string | null;
  /** When it was marked done (ISO timestamp). */
  doneAt: string | null;
  /** Lowercased, hyphenated. */
  tags: string[];
  notes: string | null;
  /** In order. */
  subtasks: StaffTodoSubtask[];
  createdById: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Someone who can own a task: a holder of the To-do toggle. */
export interface StaffTodoPerson {
  userId: number;
  name: string;
}

export type StaffTodoView = "open" | "done";

export interface StaffTodoBody {
  title?: string;
  status?: StaffTodoStatus;
  /** null leaves it unassigned. Omitted on create means "me". */
  ownerId?: number | null;
  /** YYYY-MM-DD; null clears it. */
  dueOn?: string | null;
  /** Replaces the whole list. */
  tags?: string[];
  notes?: string;
}

const invalidatesTodo = (id: string) => [
  TAG_TYPES.STAFF_TODOS,
  { type: TAG_TYPES.STAFF_TODOS, id },
];

export const staffTodoAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getStaffTodos: builder.query<
      { todos: StaffTodo[] },
      { view: StaffTodoView; search?: string; limit?: number }
    >({
      query: params => ({
        url: ApiEndpoints.STAFF_TODO.TODOS,
        method: HttpMethod.GET,
        params,
      }),
      providesTags: [TAG_TYPES.STAFF_TODOS],
    }),
    getStaffTodo: builder.query<StaffTodo, string>({
      query: id => ({ url: ApiEndpoints.STAFF_TODO.TODO(id), method: HttpMethod.GET }),
      providesTags: (_result, _error, id) => [{ type: TAG_TYPES.STAFF_TODOS, id }],
    }),
    getStaffTodoOwners: builder.query<{ people: StaffTodoPerson[] }, void>({
      // Untagged: who holds the toggle doesn't change when a task does.
      query: () => ({ url: ApiEndpoints.STAFF_TODO.OWNERS, method: HttpMethod.GET }),
    }),
    createStaffTodo: builder.mutation<StaffTodo, StaffTodoBody & { title: string }>({
      query: body => ({ url: ApiEndpoints.STAFF_TODO.TODOS, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.STAFF_TODOS],
    }),
    updateStaffTodo: builder.mutation<StaffTodo, { id: string; data: StaffTodoBody }>({
      query: ({ id, data }) => ({
        url: ApiEndpoints.STAFF_TODO.TODO(id),
        method: HttpMethod.PATCH,
        body: data,
      }),
      invalidatesTags: (_result, _error, { id }) => invalidatesTodo(id),
    }),
    deleteStaffTodo: builder.mutation<void, string>({
      query: id => ({ url: ApiEndpoints.STAFF_TODO.TODO(id), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.STAFF_TODOS],
    }),
    addStaffTodoSubtask: builder.mutation<StaffTodo, { todoId: string; title: string }>({
      query: ({ todoId, title }) => ({
        url: ApiEndpoints.STAFF_TODO.SUBTASKS(todoId),
        method: HttpMethod.POST,
        body: { title },
      }),
      invalidatesTags: (_result, _error, { todoId }) => invalidatesTodo(todoId),
    }),
    updateStaffTodoSubtask: builder.mutation<
      StaffTodo,
      { todoId: string; subtaskId: string; data: { title?: string; done?: boolean } }
    >({
      query: ({ todoId, subtaskId, data }) => ({
        url: ApiEndpoints.STAFF_TODO.SUBTASK(todoId, subtaskId),
        method: HttpMethod.PATCH,
        body: data,
      }),
      invalidatesTags: (_result, _error, { todoId }) => invalidatesTodo(todoId),
    }),
    deleteStaffTodoSubtask: builder.mutation<StaffTodo, { todoId: string; subtaskId: string }>({
      query: ({ todoId, subtaskId }) => ({
        url: ApiEndpoints.STAFF_TODO.SUBTASK(todoId, subtaskId),
        method: HttpMethod.DELETE,
      }),
      invalidatesTags: (_result, _error, { todoId }) => invalidatesTodo(todoId),
    }),
  }),
});

export const {
  useGetStaffTodosQuery,
  useGetStaffTodoQuery,
  useGetStaffTodoOwnersQuery,
  useCreateStaffTodoMutation,
  useUpdateStaffTodoMutation,
  useDeleteStaffTodoMutation,
  useAddStaffTodoSubtaskMutation,
  useUpdateStaffTodoSubtaskMutation,
  useDeleteStaffTodoSubtaskMutation,
} = staffTodoAPI;

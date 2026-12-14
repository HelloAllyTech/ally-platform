import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockTodos, mockTodo, mockOwners, mockCreate, mockUpdate, mockAddSubtask, mockToast } =
  vi.hoisted(() => ({
    mockTodos: vi.fn(),
    mockTodo: vi.fn(),
    mockOwners: vi.fn(),
    mockCreate: vi.fn(),
    mockUpdate: vi.fn(),
    mockAddSubtask: vi.fn(),
    mockToast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  }));

vi.mock("sonner", () => ({ toast: mockToast }));

vi.mock("react-redux", async importOriginal => {
  const actual = await importOriginal<typeof import("react-redux")>();
  return {
    ...actual,
    useSelector: (select: (state: unknown) => unknown) => select({ user: { user: { id: 7 } } }),
  };
});

vi.mock("@api", async importOriginal => {
  const actual = await importOriginal<typeof import("@api")>();
  return {
    ...actual,
    useGetStaffTodosQuery: (...a: any[]) => mockTodos(...a),
    useGetStaffTodoQuery: (...a: any[]) => mockTodo(...a),
    useGetStaffTodoOwnersQuery: (...a: any[]) => mockOwners(...a),
    useCreateStaffTodoMutation: () => [mockCreate, { isLoading: false }],
    useUpdateStaffTodoMutation: () => [mockUpdate, { isLoading: false }],
    useDeleteStaffTodoMutation: () => [vi.fn(), { isLoading: false }],
    useAddStaffTodoSubtaskMutation: () => [mockAddSubtask, { isLoading: false }],
    useUpdateStaffTodoSubtaskMutation: () => [vi.fn(), { isLoading: false }],
    useDeleteStaffTodoSubtaskMutation: () => [vi.fn(), { isLoading: false }],
  };
});

// Same import order the app uses, so the api -> utils -> store cycle resolves.
import "@constants";

import type { StaffTodo as StaffTodoItem } from "@api";

import { StaffTodo } from "../StaffTodo";
import { diffFormValues, toFormValues } from "../TodoPanel";
import { toIsoDay } from "../todoListView";

const LocationProbe = () => <div data-testid="location">{useLocation().pathname}</div>;

/** The page at an address, on the same `/todo/:todoId?` route the app uses. */
const renderPage = (path = "/todo") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/todo/:todoId?" element={<StaffTodo />} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );

const daysFromToday = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return toIsoDay(d);
};

const item = (over: Partial<StaffTodoItem> = {}): StaffTodoItem => ({
  id: "t1",
  title: "Send the board pack",
  status: "todo",
  ownerId: 7,
  ownerName: "Zed",
  dueOn: null,
  doneAt: null,
  tags: [],
  notes: null,
  subtasks: [],
  createdById: 7,
  createdByName: "Zed",
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  ...over,
});

const overdue = item({ id: "late", title: "Renew the domain", dueOn: daysFromToday(-2) });
const dueToday = item({
  id: "today",
  title: "Book the venue",
  dueOn: daysFromToday(0),
  status: "blocked",
  tags: ["events"],
  subtasks: [
    { id: "s1", title: "Shortlist", done: true },
    { id: "s2", title: "Call", done: false },
  ],
});
const amys = item({ id: "amy", title: "Amy's task", ownerId: 9, ownerName: "Amy" });

describe("StaffTodo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTodos.mockReturnValue({
      data: { todos: [overdue, dueToday, amys] },
      isLoading: false,
      isError: false,
    });
    mockTodo.mockReturnValue({ data: undefined, isLoading: true, isError: false });
    mockOwners.mockReturnValue({
      data: {
        people: [
          { userId: 9, name: "Amy" },
          { userId: 7, name: "Zed" },
        ],
      },
    });
    mockCreate.mockResolvedValue({ data: item({ id: "new" }) });
    mockUpdate.mockResolvedValue({ data: item() });
  });

  it("opens on my open tasks, grouped by when they're due", () => {
    renderPage();

    expect(mockTodos).toHaveBeenCalledWith(expect.objectContaining({ view: "open" }));
    const overdueGroup = screen.getByRole("region", { name: /Overdue/ });
    expect(within(overdueGroup).getByText("Renew the domain")).toBeInTheDocument();
    const todayGroup = screen.getByRole("region", { name: /Due today/ });
    expect(within(todayGroup).getByText("Book the venue")).toBeInTheDocument();
    // Amy's task is hidden until the owner filter says Everyone.
    expect(screen.queryByText("Amy's task")).not.toBeInTheDocument();
    expect(screen.getByTestId("todo-count")).toHaveTextContent("Showing 2 of 3");
  });

  it("shows status as an icon and a word, and sub-task progress", () => {
    renderPage();

    const row = screen.getByText("Book the venue").closest("li") as HTMLElement;
    expect(within(row).getByText("Blocked")).toBeInTheDocument();
    expect(within(row).getByLabelText("1 of 2 sub-tasks done")).toBeInTheDocument();
    expect(within(row).getByText("events")).toBeInTheDocument();
  });

  it("adds a task from the one-line box and clears it for the next", async () => {
    renderPage();
    const input = screen.getByTestId("todo-add-input");

    fireEvent.change(input, { target: { value: "  Order lanyards " } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith({ title: "Order lanyards" }));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(mockToast.success).toHaveBeenCalledWith('Added "Order lanyards"');
  });

  it("won't add a blank task", () => {
    renderPage();

    expect(screen.getByTestId("todo-add-button")).toBeDisabled();
  });

  it("marks a task done with one tap and offers to undo it", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("checkbox", { name: 'Mark "Renew the domain" done' }));

    await waitFor(() =>
      expect(mockUpdate).toHaveBeenCalledWith({ id: "late", data: { status: "done" } }),
    );
    await waitFor(() =>
      expect(mockToast.success).toHaveBeenCalledWith(
        "Done: Renew the domain",
        expect.objectContaining({ action: expect.objectContaining({ label: "Undo" }) }),
      ),
    );
  });

  it("asks the server for done tasks on the Done view", () => {
    renderPage();

    fireEvent.click(screen.getByTestId("todo-view-done"));

    expect(mockTodos).toHaveBeenLastCalledWith(expect.objectContaining({ view: "done" }));
  });

  it("says so when there is nothing to do", () => {
    mockTodos.mockReturnValue({ data: { todos: [] }, isLoading: false, isError: false });
    renderPage();

    expect(screen.getByText("Nothing to do. Add a task above.")).toBeInTheDocument();
  });

  it("opens a task at its own address, in the side panel", () => {
    renderPage();

    const row = screen.getByRole("link", { name: "Open Book the venue" });
    expect(row).toHaveAttribute("href", "/todo/today");
    fireEvent.click(row);

    expect(screen.getByTestId("location")).toHaveTextContent("/todo/today");
    expect(mockTodo).toHaveBeenCalledWith("today");
  });

  it("opens the task a shared link names, even one the list's filters hide", () => {
    renderPage("/todo/amy");

    expect(mockTodo).toHaveBeenCalledWith("amy");
  });

  it("copies the task's own address", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    mockTodo.mockReturnValue({ data: dueToday, isLoading: false, isError: false });
    renderPage("/todo/today");

    fireEvent.click(await screen.findByTestId("todo-copy-link"));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/todo/today`),
    );
    expect(mockToast.success).toHaveBeenCalledWith("Link copied");
  });
});

describe("the task panel's save body", () => {
  const original = toFormValues(item({ dueOn: "2026-12-20", tags: ["ops"] }));

  it("sends only what changed", () => {
    expect(diffFormValues({ ...original, notes: "New" }, original)).toEqual({ notes: "New" });
    expect(diffFormValues(original, original)).toEqual({});
  });

  it("clears the due date and owner with null", () => {
    expect(diffFormValues({ ...original, dueOn: "", ownerId: "" }, original)).toEqual({
      dueOn: null,
      ownerId: null,
    });
  });

  it("sends the whole tag list when a tag changes", () => {
    expect(diffFormValues({ ...original, tags: ["ops", "web"] }, original)).toEqual({
      tags: ["ops", "web"],
    });
  });
});

import "@constants";
import React from "react";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Permissions } from "@constants";

/**
 * User interviews in the Hub (chunk 10e, Part 1): the old Roadmap's notes and API, shown in the
 * Hub's panel and pages. Who may change a note is the old rule: the author or a manager.
 */
const s = vi.hoisted(() => ({
  permissions: [] as string[],
  features: [] as string[],
  me: 7 as number | null,
  notes: [] as Record<string, unknown>[],
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  listArgs: [] as unknown[],
}));

const ok = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });

// Recent chats (revamp R1) reads ideas and the Roadmap: recentChats.test.tsx covers it.
vi.mock("../RecentChats", () => ({ RecentChats: () => null }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<object>()),
  useGetRoadmapInterviewNotesQuery: (args: unknown, opts?: { skip?: boolean }) => {
    s.listArgs.push(args);
    return opts?.skip
      ? { data: undefined, isError: false, refetch: vi.fn() }
      : { data: { items: s.notes, count: s.notes.length }, isError: false, refetch: vi.fn() };
  },
  useCreateRoadmapInterviewNoteMutation: () => [s.create, { isLoading: false }],
  useUpdateRoadmapInterviewNoteMutation: () => [s.update, { isLoading: false }],
  useDeleteRoadmapInterviewNoteMutation: () => [s.remove, { isLoading: false }],
}));
vi.mock("@api/roadmapTransfers", () => ({
  useGetRoadmapPeopleQuery: () => ({
    data: {
      people: [
        { id: 7, name: "Gopi Krishnan", role: "admin" },
        { id: 9, name: "Ankita Rao", role: "idea" },
      ],
    },
  }),
}));
vi.mock("@pages/Roadmap/hooks/useRoadmapAccess", () => ({
  useRoadmapAccess: () => ({ permissions: s.permissions, features: s.features }),
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Gopi Krishnan", initials: "GK", userId: s.me }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { InterviewNotePage, InterviewsHome, NewInterviewNotePage, EditInterviewNotePage } =
  await import("../interviews/InterviewsPages");
const { ToolColumn } = await import("../ToolColumn");
const { useToolLinks } = await import("../HubHeader");

// The updates bell and toast (board F §2) have their own suite (shellDeclutter.test.tsx).
vi.mock("../HubUpdatesBell", () => ({ HubUpdatesBell: () => null, HubUpdateToast: () => null }));
vi.mock("../home/SinceAway", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/SinceAway")>()),
  useMissedUpdates: () => ({ missed: [] }),
}));
// Bugs in the panel (chunk 10l) has its own suite (bugs.test.tsx).
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../pm-agent/access", () => ({
  // The PM Agent's own gate is tested in agentsInHub.test.tsx; here the panel has no PM Agent cell.
  useHubPmAgent: () => ({ see: false, known: true }),
}));
vi.mock("../strategy/access", async importOriginal => ({
  ...(await importOriginal<typeof import("../strategy/access")>()),
  // Strategy's own gates are tested in strategy.test.tsx; here the panel has no Strategy cell.
  useHubStrategy: () => ({ see: false, known: true, isOwner: false, views: ["strategy"] }),
}));

const Where: React.FC = () => <span data-testid="where">{useLocation().pathname}</span>;

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/product-hub/interviews"
          // The phone list is the page itself; on desktop the same list is in the panel.
          element={<InterviewsHome />}
        />
        <Route path="/product-hub/interviews/new" element={<NewInterviewNotePage />} />
        <Route path="/product-hub/interviews/:id" element={<InterviewNotePage />} />
        <Route path="/product-hub/interviews/:id/edit" element={<EditInterviewNotePage />} />
        <Route path="*" element={<p>elsewhere</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

const note = (id: string, createdBy: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Trainer ${id}`,
  interviewee: null,
  transcript: null,
  summary: "They screenshot results.\n\n“It takes two days every month.”",
  createdBy,
  createdAt: "2026-12-08T10:00:00.000Z",
  updatedAt: "2026-12-08T10:00:00.000Z",
  ...extra,
});

const VIEW = Permissions.VIEW_PRODUCT_ROADMAP;
const VOTE = Permissions.VOTE_PRODUCT_ROADMAP;
const EDIT = Permissions.EDIT_PRODUCT_ROADMAP;

beforeEach(() => {
  s.permissions = [VIEW, VOTE];
  s.features = ["product_roadmap", "product_hub"];
  s.me = 7;
  s.notes = [note("a", 9), note("b", 7)];
  s.create.mockReset().mockReturnValue(ok({ id: "new-1" }));
  s.update.mockReset().mockReturnValue(ok({}));
  s.remove.mockReset().mockReturnValue(ok(undefined));
  s.listArgs = [];
});

describe("Tools: Interviews", () => {
  const ToolKeys: React.FC = () => (
    <p data-testid="tool-keys">
      {useToolLinks()
        .map(l => l.key)
        .join(",")}
    </p>
  );
  const toolKeys = () => {
    render(
      <MemoryRouter>
        <ToolKeys />
      </MemoryRouter>,
    );
    return screen.getByTestId("tool-keys").textContent;
  };

  it("is in the Tools menu, with the notes beside its pages", () => {
    expect(toolKeys()).toBe("interviews,roadmap");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/product-hub/interviews/a"]}>
        <Routes>
          <Route element={<ToolColumn tool="interviews" />}>
            <Route path="/product-hub/interviews/:id" element={<p>note page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(
      within(screen.getByTestId("hub-tool-list")).getByTestId("hub-interviews-list"),
    ).toBeTruthy();
  });

  it("is absent for someone who couldn't open User Interviews in the old Roadmap", () => {
    s.permissions = [];
    expect(toolKeys()).not.toContain("interviews");
  });
});

describe("Interviews list", () => {
  it("lists every note, newest first as the API sends them, with date and first name", () => {
    renderAt("/product-hub/interviews");
    const rows = screen.getAllByTestId("hub-interview-row");
    expect(rows.map(r => r.textContent)).toEqual([
      "Trainer a8 Dec · Ankita",
      "Trainer b8 Dec · Gopi",
    ]);
    expect(screen.getAllByTestId("hub-interviews-count")[0].textContent).toBe("2");
    // One read of the old API, for all of them (it clamps at 500).
    expect(s.listArgs.at(-1)).toEqual({ limit: 500 });
  });

  it("Mine shows only my notes, with its own empty line", () => {
    renderAt("/product-hub/interviews");
    fireEvent.change(screen.getAllByTestId("hub-interviews-view")[0], {
      target: { value: "mine" },
    });
    expect(screen.getAllByTestId("hub-interview-row").map(r => r.textContent)).toEqual([
      "Trainer b8 Dec · Gopi",
    ]);
    s.me = 1;
    fireEvent.change(screen.getAllByTestId("hub-interviews-view")[0], {
      target: { value: "all" },
    });
    fireEvent.change(screen.getAllByTestId("hub-interviews-view")[0], {
      target: { value: "mine" },
    });
    expect(screen.getByText("You haven't written an interview note yet.")).toBeTruthy();
    fireEvent.change(screen.getAllByTestId("hub-interviews-view")[0], {
      target: { value: "all" },
    });
  });

  it("offers + New note only to someone who may write one", () => {
    const { unmount } = renderAt("/product-hub/interviews");
    expect(screen.getAllByRole("link", { name: "+ New note" }).length).toBeGreaterThan(0);
    unmount();
    s.permissions = [VIEW];
    renderAt("/product-hub/interviews");
    expect(screen.queryByRole("link", { name: "+ New note" })).toBeNull();
  });
});

describe("A note", () => {
  it("shows who, when and by whom, the notes with quotes set as quotes, and nothing from Part 2", () => {
    renderAt("/product-hub/interviews/b");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Trainer b");
    expect(screen.getAllByText("Interview note · 8 Dec · by Gopi").length).toBeGreaterThan(0);
    expect(screen.getByText("“It takes two days every month.”").tagName).toBe("BLOCKQUOTE");
    const page = screen.getByTestId("hub-interview-note");
    expect(page.textContent).not.toMatch(
      /Supports|possible match|What the Hub found|Make it an idea/,
    );
    expect(page.textContent).not.toMatch(/Coming soon/);
  });

  it("shows an older note's interviewee and transcript as they are", () => {
    s.notes = [note("old", 9, { interviewee: "District trainer", transcript: "Q: hi\nA: hello" })];
    renderAt("/product-hub/interviews/old");
    expect(screen.getByText("District trainer")).toBeTruthy();
    expect(screen.getByText("Transcript")).toBeTruthy();
  });

  it("lets the author edit and delete; someone else's note is read-only", () => {
    const { unmount } = renderAt("/product-hub/interviews/a");
    expect(screen.queryByRole("link", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
    unmount();
    renderAt("/product-hub/interviews/b");
    expect(screen.getByRole("link", { name: "Edit" }).getAttribute("href")).toBe(
      "/product-hub/interviews/b/edit",
    );
    expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
  });

  it("lets a manager change anyone's note", () => {
    s.permissions = [VIEW, VOTE, EDIT];
    s.features = [...s.features, "product_roadmap_manage"];
    renderAt("/product-hub/interviews/a");
    expect(screen.getByRole("link", { name: "Edit" })).toBeTruthy();
  });

  it("deletes from the ⋯ menu after a confirmation, then goes back to the list", async () => {
    renderAt("/product-hub/interviews/b");
    fireEvent.click(screen.getByRole("button", { name: "More" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete note" }));
    expect(s.remove).not.toHaveBeenCalled();
    expect(screen.getByText("Delete interview note")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/product-hub/interviews"),
    );
    expect(s.remove).toHaveBeenCalledWith("b");
  });

  it("says when a note isn't there", () => {
    renderAt("/product-hub/interviews/zzz");
    expect(screen.getByText(/That note isn't here/)).toBeTruthy();
  });
});

describe("New and edited notes", () => {
  it("saves Who and Notes on the old API and opens the new note", async () => {
    renderAt("/product-hub/interviews/new");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByPlaceholderText(/A role and organisation/), {
      target: { value: "  Trainer, district health programme " },
    });
    expect(save).toHaveProperty("disabled", true);
    fireEvent.change(screen.getByPlaceholderText(/Paste or type your notes/), {
      target: { value: "Monthly reports take two days." },
    });
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/product-hub/interviews/new-1"),
    );
    expect(s.create).toHaveBeenCalledWith({
      title: "Trainer, district health programme",
      summary: "Monthly reports take two days.",
    });
    // When is the day it is saved: no picker that would store nothing.
    expect(screen.queryByRole("textbox", { name: "When" })).toBeNull();
  });

  it("edits only Who and Notes, leaving an older note's interviewee and transcript alone", async () => {
    s.notes = [note("b", 7, { interviewee: "X", transcript: "T" })];
    renderAt("/product-hub/interviews/b/edit");
    fireEvent.change(screen.getByDisplayValue("Trainer b"), { target: { value: "Trainer, Pune" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.update).toHaveBeenCalled());
    expect(s.update).toHaveBeenCalledWith({
      id: "b",
      body: { title: "Trainer, Pune", summary: note("b", 7).summary },
    });
  });

  it("sends someone who may not change a note back to it", () => {
    renderAt("/product-hub/interviews/a/edit");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/interviews/a");
  });

  it("sends someone who may not write away from the new-note form", () => {
    s.permissions = [VIEW];
    renderAt("/product-hub/interviews/new");
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/interviews");
  });
});

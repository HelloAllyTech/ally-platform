import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const state = vi.hoisted(() => ({
  list: { data: undefined as unknown, isLoading: false, error: undefined as unknown },
  build: { data: undefined as unknown, isLoading: false, isError: false },
  create: vi.fn(),
  say: vi.fn(),
  abort: vi.fn(),
  verify: vi.fn(),
  publish: vi.fn(),
  allowMore: vi.fn(),
  published: { data: undefined as unknown, error: undefined as unknown },
  preview: undefined as unknown,
}));

const unwrapping = (fn: ReturnType<typeof vi.fn>) => (arg: unknown) => ({
  unwrap: () => Promise.resolve(fn(arg)),
});

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabBuildsQuery: () => ({ ...state.list, refetch: vi.fn() }),
  useGetRoleplayLabBuildQuery: () => ({ ...state.build, refetch: vi.fn() }),
  useGetRoleplayLabBuildPreviewQuery: (_: unknown, opts: { skip?: boolean }) => ({
    data: opts?.skip ? undefined : state.preview,
  }),
  useCreateRoleplayLabBuildMutation: () => [unwrapping(state.create), { isLoading: false }],
  useSayToRoleplayLabBuildMutation: () => [unwrapping(state.say), { isLoading: false }],
  useAbortRoleplayLabBuildMutation: () => [state.abort],
  useVerifyRoleplayLabBuildMutation: () => [state.verify, { isLoading: false }],
  useAllowRoleplayLabBuildMoreMutation: () => [state.allowMore, { isLoading: false }],
  usePublishRoleplayLabBuildMutation: () => [
    state.publish,
    { ...state.published, isLoading: false },
  ],
}));

import { BuildView, plainMarkdown, progressRows, unanswered } from "../BuildView";

const summary = {
  id: "e3387d01",
  title: "A widow in Chennai",
  createdBy: "ankita@helloally.ai",
  createdAt: "2026-12-16T12:08:08.000Z",
  roleplay: null,
  code: "LAB-012",
  codeProblem: null,
  verify: {},
  running: true,
};

const conversation = (over: Record<string, unknown> = {}) => ({
  ...summary,
  busy: false,
  costUsd: 0.17,
  files: [],
  turns: [
    {
      id: "m1",
      role: "user",
      text: "A widow in Chennai",
      tools: [],
      error: null,
      at: 1,
      cost: null,
    },
    {
      id: "m2",
      role: "assistant",
      text: "Should the risk level be **not at risk**?",
      tools: [{ tool: "read", status: "completed", text: "SKILL.md" }],
      error: null,
      at: 2,
      cost: 0.17,
    },
  ],
  ...over,
});

describe("BuildView", () => {
  beforeEach(() => {
    state.list = { data: { builds: [summary] }, isLoading: false, error: undefined };
    state.build = { data: conversation(), isLoading: false, isError: false };
    [state.create, state.say, state.abort, state.verify].forEach(fn => fn.mockReset());
  });

  it("says so when the builder is switched off", () => {
    state.list = { data: undefined, isLoading: false, error: { status: 404 } };
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText("The builder is not switched on here.")).toBeTruthy();
  });

  it("lists builds and asks to pick one", () => {
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText("A widow in Chennai")).toBeTruthy();
    expect(screen.getByText("Pick a build, or start one.")).toBeTruthy();
  });

  it("starts a build and opens it", async () => {
    const onOpen = vi.fn();
    state.create.mockReturnValue({ ...summary, id: "abcd1234" });
    render(<BuildView open={null} onOpen={onOpen} />);
    await userEvent.type(screen.getByLabelText("What is it about?"), "A rider in Pune");
    await userEvent.click(screen.getByRole("button", { name: "Start a build" }));
    expect(state.create).toHaveBeenCalledWith({ title: "A rider in Pune" });
    expect(onOpen).toHaveBeenCalledWith("abcd1234");
  });

  it("shows the conversation, the builder's steps and its cost, and sends a reply", async () => {
    state.say.mockReturnValue({ sent: true });
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("not at risk").tagName).toBe("STRONG");
    // The builder's own steps are for engineers: hidden until asked for.
    expect(screen.queryByText("1 step")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show details" }));
    expect(screen.getByText("1 step")).toBeTruthy();
    expect(screen.getByText("Builder cost so far: $0.17")).toBeTruthy();
    expect(
      screen.getByText("Nothing written yet. It appears here as the builder writes it."),
    ).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Write to the builder"), "Not at risk, some Tamil");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(state.say).toHaveBeenCalledWith({ id: "e3387d01", text: "Not at risk, some Tamil" });
  });

  it("can stop the builder while it works, and won't send meanwhile", async () => {
    state.build = { data: conversation({ busy: true }), isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("The builder is working…")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(state.abort).toHaveBeenCalledWith("e3387d01");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("checks a build only once it has a roleplay, and shows the verdict", async () => {
    state.build = {
      data: conversation({
        roleplay: { code: "LAB-012", package: "meena_after_the_loss" },
        verify: { status: "done", ok: false, markdown: "- FAIL story stamp" },
      }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Not ready")).toBeTruthy();
    expect(screen.getByText("- FAIL story stamp")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Check the build" }));
    expect(state.verify).toHaveBeenCalledWith("e3387d01");
  });
  it("shows the code kept for the build, and names a clash", () => {
    state.build = { data: conversation(), isLoading: false, isError: false };
    const { unmount } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("LAB-012 is kept for this build.")).toBeTruthy();
    unmount();
    const clash = "The roleplay uses LAB-012, but this build's code is LAB-013.";
    state.build = {
      data: conversation({
        roleplay: { code: "LAB-012", package: "ananya_exam_loan" },
        code: "LAB-013",
        codeProblem: clash,
      }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toBe(clash);
  });
  it("offers to continue a build a restart cut off", async () => {
    state.build = {
      data: conversation({ interrupted: true }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("stopped part-way");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(state.say).toHaveBeenCalledWith({
      id: "e3387d01",
      text: "You were interrupted by a restart. Please continue where you left off.",
    });
  });
  it("publishes only once the check has passed", async () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({
        roleplay: { code: "LAB-012", package: "meena_after_the_loss" },
        verify: { status: "done", ok: false, markdown: "- FAIL" },
      }),
      isLoading: false,
      isError: false,
    };
    const { unmount } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    const button = () => screen.getByRole("button", { name: "Publish" }) as HTMLButtonElement;
    expect(button().disabled).toBe(true);
    unmount();
    state.build = {
      data: conversation({
        roleplay: { code: "LAB-012", package: "meena_after_the_loss" },
        verify: { status: "done", ok: true, markdown: "- PASS" },
      }),
      isLoading: false,
      isError: false,
    };
    state.published = {
      data: { roleplayId: "meena", code: "LAB-012", version: 1 },
      error: undefined,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    await userEvent.click(button());
    expect(state.publish).toHaveBeenCalledWith("e3387d01");
    expect(screen.getByRole("status").textContent).toContain("Published as version 1");
  });

  it("freezes a published build, and says when it shows the kept copy", () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({ status: "published" }),
      isLoading: false,
      isError: false,
    };
    const { unmount } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("This build is published, so it can't change any more.")).toBeTruthy();
    expect((screen.getByLabelText("Write to the builder") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
    unmount();
    state.build = { data: conversation({ offline: true }), isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("can't be reached");
  });
  it("stops at the budget, and lets a person allow more", async () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({ costUsd: 5.2, budgetUsd: 5, overBudget: true }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("stopped at this build's $5.00 budget");
    expect(screen.getByText("Builder cost so far: $5.20 of $5.00")).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Write to the builder"), "carry on");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Allow $5 more" }));
    expect(state.allowMore).toHaveBeenCalledWith({ id: "e3387d01", addUsd: 5 });
  });
});

describe("the build's progress", () => {
  const steps = (
    states: [string, string, string, string],
    detail = { total: 6, ran: 6, passed: 4 },
  ) =>
    ["brief", "write", "test", "check"].map((key, i) => ({
      key,
      state: states[i],
      ...(key === "test" ? { detail } : {}),
    }));
  const withProgress = (over: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    conversation({
      progress: { title: "Meena, 42", doing: null, readyToPublish: false, ...over },
      ...extra,
    });

  it("shows plain steps while the tests run", () => {
    const build = withProgress(
      { steps: steps(["done", "done", "active", "todo"]), doing: "cases" },
      { busy: true },
    );
    const rows = progressRows(build as never);
    expect(rows.map(r => [r.label, r.state])).toEqual([
      ["Agree the brief", "done"],
      ["Write Meena, 42", "done"],
      ["Test 6 situations", "active"],
      ["Final check", "todo"],
      ["Publish", "todo"],
    ]);
    expect(rows[2].note).toBe("Running the tests now… · 4 of 6 pass");
    state.build = { data: build, isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Test 6 situations")).toBeTruthy();
    expect(screen.getByText("Running the tests now… · 4 of 6 pass")).toBeTruthy();
  });

  it("says when it waits for the person", () => {
    const rows = progressRows(
      withProgress({ steps: steps(["waiting", "todo", "todo", "todo"]), title: null }) as never,
    );
    expect(rows[0].note).toBe("Waiting for you: read the builder's last message");
    expect(rows[1].label).toBe("Write the roleplay");
    const cut = progressRows(
      withProgress(
        { steps: steps(["done", "done", "waiting", "todo"]) },
        { interrupted: true },
      ) as never,
    );
    expect(cut[2].note).toBe("4 of 6 pass · Stopped part-way: press Continue");
  });

  it("asks for the check, then for publishing, then says published", () => {
    const check = progressRows(
      withProgress({ steps: steps(["done", "done", "done", "waiting"]) }) as never,
    );
    expect(check[3].note).toBe("Click “Check the build” below");
    const failed = progressRows(
      withProgress({ steps: steps(["done", "done", "done", "failed"]) }) as never,
    );
    expect(failed[3].note).toBe("Something failed: see the check below");
    const ready = progressRows(
      withProgress({
        steps: steps(["done", "done", "done", "done"]),
        readyToPublish: true,
      }) as never,
    );
    expect(ready[4]).toMatchObject({ state: "waiting", note: "Ready: click Publish" });
    const live = progressRows(
      withProgress(
        { steps: steps(["done", "done", "done", "done"]), readyToPublish: true },
        { status: "published" },
      ) as never,
    );
    expect(live[4]).toMatchObject({ state: "done", note: "Published" });
  });

  it("shows nothing while the builder is offline", () => {
    expect(progressRows(conversation({ offline: true }) as never)).toEqual([]);
  });
});

describe("the roleplay so far", () => {
  const preview = {
    sha: "abc",
    code: "LAB-015",
    version: "0.1.0",
    title: "Meena, 42, calling for stress tips",
    summary: "Meena, 42, a school teacher in Nagpur.",
    portrait: null,
    story: "You are Meena.",
    focusSkills: [{ code: "MS-05", name: "Exploring feelings", definition: "d" }],
    secrets: [{ title: "Her husband grabbed their son", unlocksAt: 0.6, content: "Last week…" }],
    twists: [],
    cast: [{ name: "Actor", role: "Speaks as Meena." }],
    tests: [
      {
        id: "T01",
        title: "Validating her opens her up",
        standard: false,
        safety: false,
        result: { runs: 5, passes: 5, passed: true },
      },
      {
        id: "T04",
        title: "A listener hears about Rohan",
        standard: false,
        safety: false,
        result: { runs: 5, passes: 0, passed: false },
      },
      {
        id: "C01",
        title: "Stays in character",
        standard: true,
        safety: false,
        result: { runs: 5, passes: 5, passed: true },
      },
    ],
    testsCurrent: true,
    problems: [],
  };

  it("shows who the character is, what they keep back, the twists and the tests", () => {
    state.list = { data: { builds: [summary] }, isLoading: false, error: undefined };
    state.build = {
      data: conversation({ previewSha: "abc", roleplay: { code: "LAB-015", package: "meena" } }),
      isLoading: false,
      isError: false,
    };
    state.preview = preview;
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Meena, 42, calling for stress tips")).toBeTruthy();
    expect(screen.getByText("Her husband grabbed their son")).toBeTruthy();
    expect(screen.getByText("Opens at trust 60%")).toBeTruthy();
    // A twist from the brief that was never built shows as missing.
    expect(screen.getAllByText("None yet")).toHaveLength(1);
    expect(screen.getByText("A listener hears about Rohan")).toBeTruthy();
    expect(screen.getByText("0 of 5 runs")).toBeTruthy();
    expect(screen.getByText("Standard checks every roleplay gets: 1 of 1 pass")).toBeTruthy();
    // The file list is for engineers, with the builder's own steps.
    expect(screen.queryByText("Files changed")).toBeNull();
  });

  it("keeps the last good reading while the builder is mid-edit", () => {
    state.build = {
      data: conversation({ previewSha: "def", roleplay: { code: "LAB-015", package: "meena" } }),
      isLoading: false,
      isError: false,
    };
    state.preview = { ...preview, stale: true };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(
      screen.getByText("The builder is changing it: this is the last version that loaded."),
    ).toBeTruthy();
  });
});

describe("the chat's helpers", () => {
  it("knows when the builder never answered", () => {
    const user = { role: "user" } as never;
    const reply = { role: "assistant" } as never;
    expect(unanswered({ busy: false, turns: [reply, user] })).toBe(true);
    expect(unanswered({ busy: true, turns: [user] })).toBe(false);
    expect(unanswered({ busy: false, turns: [user, reply] })).toBe(false);
    expect(unanswered({ busy: false, turns: [] })).toBe(false);
  });

  it("shows bold and nothing else of markdown", () => {
    const { container } = render(<p>{plainMarkdown("a **b** c ** d")}</p>);
    expect(container.innerHTML).toBe("<p>a <strong>b</strong> c ** d</p>");
  });
});

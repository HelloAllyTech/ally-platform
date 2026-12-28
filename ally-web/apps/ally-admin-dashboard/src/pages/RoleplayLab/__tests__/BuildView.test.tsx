import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const state = vi.hoisted(() => ({
  list: { data: undefined as unknown, isLoading: false, error: undefined as unknown },
  build: { data: undefined as unknown, isLoading: false, isError: false },
  create: vi.fn(),
  say: vi.fn(),
  writeBrief: vi.fn(),
  suggestions: undefined as unknown,
  abort: vi.fn(),
  verify: vi.fn(),
  publish: vi.fn(),
  published: { data: undefined as unknown, error: undefined as unknown },
  preview: undefined as unknown,
  sayState: {} as Record<string, unknown>,
}));

const unwrapping = (fn: ReturnType<typeof vi.fn>) => (arg: unknown) => ({
  unwrap: () => Promise.resolve(fn(arg)),
});

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabBuildsQuery: () => ({ ...state.list, refetch: vi.fn() }),
  useGetRoleplayLabBuildQuery: () => ({ ...state.build, refetch: vi.fn() }),
  useGetRoleplayLabBuildSuggestionsQuery: () => ({ data: state.suggestions }),
  useGetRoleplayLabBuildPreviewQuery: (_: unknown, opts: { skip?: boolean }) => ({
    data: opts?.skip ? undefined : state.preview,
  }),
  useCreateRoleplayLabBuildMutation: () => [unwrapping(state.create), { isLoading: false }],
  useSayToRoleplayLabBuildMutation: () => [
    unwrapping(state.say),
    { isLoading: false, ...state.sayState },
  ],
  useAbortRoleplayLabBuildMutation: () => [state.abort],
  useWriteRoleplayLabBriefMutation: () => [
    unwrapping(state.writeBrief),
    { isLoading: false, isError: false },
  ],
  useVerifyRoleplayLabBuildMutation: () => [state.verify, { isLoading: false }],
  useSubmitRoleplayLabBuildMutation: () => [
    state.publish,
    { ...state.published, isLoading: false },
  ],
}));

import {
  BuildProgressCard,
  BuildView,
  activityLines,
  labelOf,
  liveHeadline,
  runMarks,
  plainMarkdown,
  progressRows,
  unanswered,
} from "../BuildView";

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

/** The alert with words in it: the search box's input also has an empty counter alert. */
const spokenAlert = (): HTMLElement => {
  const spoken = screen.getAllByRole("alert").filter(el => el.textContent?.trim());
  expect(spoken).toHaveLength(1);
  return spoken[0];
};

describe("BuildView", () => {
  beforeEach(() => {
    state.list = { data: { builds: [summary] }, isLoading: false, error: undefined };
    state.build = { data: conversation(), isLoading: false, isError: false };
    [state.create, state.say, state.abort, state.verify, state.writeBrief].forEach(fn =>
      fn.mockReset(),
    );
    state.sayState = {};
    state.suggestions = undefined;
  });

  it("offers replies to the builder's last message, and a click sends one", async () => {
    state.suggestions = { turn: "m2", replies: ["Yes, go ahead.", "Keep it not at risk."] };
    state.say.mockReturnValue({ sent: true });
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Suggested replies")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Yes, go ahead." }));
    expect(state.say).toHaveBeenCalledWith({ id: "e3387d01", text: "Yes, go ahead." });
  });

  it("offers no replies while the builder works, or for an older message", () => {
    state.suggestions = { turn: "m2", replies: ["Yes, go ahead."] };
    state.build = { data: conversation({ busy: true }), isLoading: false, isError: false };
    const { unmount } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.queryByText("Suggested replies")).toBeNull();
    unmount();
    state.build = { data: conversation(), isLoading: false, isError: false };
    state.suggestions = { turn: "m1", replies: ["Yes, go ahead."] };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.queryByText("Suggested replies")).toBeNull();
  });

  it("writes a brief from an idea and starts the build with it as the first message", async () => {
    state.writeBrief.mockReturnValue({
      title: "Anjali, who can't sleep",
      brief: "Who calls: Anjali",
    });
    state.create.mockReturnValue({ id: "b9" });
    state.say.mockReturnValue({ sent: true });
    const onOpen = vi.fn();
    render(<BuildView open={null} onOpen={onOpen} />);

    await userEvent.click(screen.getByRole("button", { name: "Write the brief with AI" }));
    await userEvent.type(screen.getByLabelText("Your idea, in a line or two"), "A teacher");
    await userEvent.click(screen.getByRole("button", { name: "Write the brief" }));
    expect(state.writeBrief).toHaveBeenCalledWith({ idea: "A teacher" });

    const brief = screen.getByLabelText("The brief");
    await userEvent.type(brief, ". Tamil.");
    await userEvent.click(screen.getByRole("button", { name: "Start the build with this brief" }));
    expect(state.create).toHaveBeenCalledWith({ title: "Anjali, who can't sleep" });
    expect(state.say).toHaveBeenCalledWith({ id: "b9", text: "Who calls: Anjali. Tamil." });
    expect(onOpen).toHaveBeenCalledWith("b9");
  });

  it("keeps the brief on screen when the build starts but the brief doesn't reach it", async () => {
    state.writeBrief.mockReturnValue({ title: "T", brief: "The whole brief" });
    state.create.mockReturnValue({ id: "b9" });
    state.say.mockImplementation(() => {
      throw new Error("down");
    });
    const onOpen = vi.fn();
    render(<BuildView open={null} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("button", { name: "Write the brief with AI" }));
    await userEvent.type(screen.getByLabelText("Your idea, in a line or two"), "An idea");
    await userEvent.click(screen.getByRole("button", { name: "Write the brief" }));
    await userEvent.click(screen.getByRole("button", { name: "Start the build with this brief" }));
    expect(onOpen).toHaveBeenCalledWith("b9");
    expect(screen.getByText(/didn't reach the builder/)).toBeTruthy();
    expect(screen.getAllByText("The whole brief").length).toBeGreaterThan(0);
  });

  it("says so when the builder is switched off", () => {
    state.list = { data: undefined, isLoading: false, error: { status: 404 } };
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText("The builder is not switched on here.")).toBeTruthy();
  });

  it("lists the builds at once while the builder isn't answering, and says so", () => {
    state.list = {
      data: { builds: [summary], builderOn: null },
      isLoading: false,
      error: undefined,
    };
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText(/The builder isn't answering just now/)).toBeTruthy();
    expect(screen.getByText("A widow in Chennai")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start a build" })).toBeTruthy();
  });

  it("offers no start while the builder is off, and keeps the builds made before", () => {
    state.list = {
      data: { builds: [summary], builderOn: false },
      isLoading: false,
      error: undefined,
    };
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText("The builder is not switched on here.")).toBeTruthy();
    expect(screen.queryByText("Start a build")).toBeNull();
    expect(screen.getByText("A widow in Chennai")).toBeTruthy();
  });

  it("lists builds and asks to pick one", () => {
    render(<BuildView open={null} onOpen={vi.fn()} />);
    expect(screen.getByText("A widow in Chennai")).toBeTruthy();
    expect(screen.getByText("Pick a build, or start one.")).toBeTruthy();
  });

  it("labels each build in the list as ally-be says", () => {
    state.list = {
      data: {
        builds: [
          { ...summary, id: "a1", title: "One", label: "building" },
          { ...summary, id: "a2", title: "Two", label: "waiting" },
          { ...summary, id: "a3", title: "Three", label: "ready" },
          { ...summary, id: "a4", title: "Four", label: "not_started" },
          { ...summary, id: "a5", title: "Five", label: "published", status: "published" },
          { ...summary, id: "a6", title: "Six", label: null },
        ],
      },
      isLoading: false,
      error: undefined,
    };
    render(<BuildView open={null} onOpen={vi.fn()} />);
    for (const text of [
      "Building",
      "Waiting for you",
      "Ready to publish",
      "Not started",
      "Published",
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByText("Six").textContent).toBe("Six");
  });

  it("labels from the status alone when ally-be gives no label", () => {
    expect(labelOf({ ...summary, status: "published" })).toBe("published");
    expect(labelOf({ ...summary, status: "in_review" })).toBe("in_review");
    expect(
      labelOf({
        ...summary,
        status: "open",
        review: { id: "r", status: "rejected", reason: "x", decidedBy: "a", decidedAt: "" },
      } as never),
    ).toBe("sent_back");
    expect(labelOf({ ...summary, status: "open" })).toBeNull();
    expect(labelOf({ ...summary, label: null, status: "published" })).toBeNull();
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
    expect(spokenAlert().textContent).toBe(clash);
  });
  it("offers to continue a build a restart cut off", async () => {
    state.build = {
      data: conversation({ interrupted: true }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(spokenAlert().textContent).toContain("stopped part-way");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(state.say).toHaveBeenCalledWith({
      id: "e3387d01",
      text: "You were interrupted by a restart. Please continue where you left off.",
    });
  });
  it("sends a build for review only once the check has passed", async () => {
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
    const button = () =>
      screen.getByRole("button", { name: "Send for review" }) as HTMLButtonElement;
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
      data: { reviewId: "r1", roleplayId: "meena", code: "LAB-012" },
      error: undefined,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Publish" })).toBeNull();
    await userEvent.click(button());
    expect(state.publish).toHaveBeenCalledWith("e3387d01");
    expect(screen.getByRole("status").textContent).toContain("waiting in the Review tab");
  });

  it("closes a build waiting for review, and links to its review", async () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({
        status: "in_review",
        review: { id: "r1", status: "waiting", reason: null, decidedBy: null, decidedAt: null },
      }),
      isLoading: false,
      isError: false,
    };
    const onOpenReview = vi.fn();
    render(<BuildView open="e3387d01" onOpen={vi.fn()} onOpenReview={onOpenReview} />);
    expect(screen.getByText(/Waiting for review, so the chat is closed/)).toBeTruthy();
    expect((screen.getByLabelText("Write to the builder") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
    await userEvent.click(screen.getByRole("button", { name: "Open it in the Review tab" }));
    expect(onOpenReview).toHaveBeenCalledWith("r1");
  });

  it("shows why a reviewer sent the build back", () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({
        status: "open",
        review: {
          id: "r1",
          status: "rejected",
          reason: "She opens up far too early.",
          decidedBy: "ankita@helloally.ai",
          decidedAt: "2026-12-17T10:00:00Z",
        },
      }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Sent back by ankita:")).toBeTruthy();
    expect(screen.getByText("She opens up far too early.")).toBeTruthy();
    expect((screen.getByLabelText("Write to the builder") as HTMLTextAreaElement).disabled).toBe(
      false,
    );
  });

  it("freezes a published build, and says when it shows the kept copy", () => {
    state.published = { data: undefined, error: undefined };
    state.build = {
      data: conversation({ status: "published" }),
      isLoading: false,
      isError: false,
    };
    const { unmount } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(
      screen.getByText("This build was approved and published, so it can't change any more."),
    ).toBeTruthy();
    expect((screen.getByLabelText("Write to the builder") as HTMLTextAreaElement).disabled).toBe(
      true,
    );
    unmount();
    state.build = { data: conversation({ offline: true }), isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(spokenAlert().textContent).toContain("can't be reached");
  });
  it("rides out one read that misses the builder, and says so after two", () => {
    state.published = { data: undefined, error: undefined };
    const reading = (data: unknown, at: number) => ({
      data,
      fulfilledTimeStamp: at,
      isLoading: false,
      isError: false,
    });
    const offline = conversation({ offline: true });
    state.build = reading(conversation(), 1);
    const { rerender } = render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    state.build = reading(offline, 2);
    rerender(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.queryByText(/can't be reached/)).toBeNull();
    expect((screen.getByLabelText("Write to the builder") as HTMLTextAreaElement).disabled).toBe(
      false,
    );
    state.build = reading(offline, 3);
    rerender(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(spokenAlert().textContent).toContain("can't be reached");
  });
  it("shows the Lab's own messages as a short note, not as the person's words", () => {
    state.published = { data: undefined, error: undefined };
    const labTurn = (id: string, lab: Record<string, string>, text: string) => ({
      id,
      role: "user",
      text,
      tools: [],
      error: null,
      at: 3,
      cost: null,
      lab,
    });
    state.build = {
      data: conversation({
        turns: [
          labTurn(
            "m3",
            { kind: "halted", text: "The Lab stopped the builder: “Relief” still failed." },
            "Stop here and run nothing else. The situation LAB-021-T06 …",
          ),
          labTurn(
            "m4",
            { kind: "resumed", text: "The builder was cut off by a restart and carried on." },
            "You were interrupted by a restart. Please continue where you left off.",
          ),
        ],
      }),
      isLoading: false,
      isError: false,
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    const notes = screen.getAllByRole("note");
    expect(notes[0].textContent).toContain("The Lab stopped the builder");
    expect(notes[1].textContent).toContain("carried on");
    expect(screen.queryByText(/Stop here and run nothing else/)).toBeNull();
    expect(screen.queryByText("You")).toBeNull();
  });

  it("says why a message was refused when the server says so", () => {
    state.published = { data: undefined, error: undefined };
    state.build = { data: conversation(), isLoading: false, isError: false };
    state.sayState = {
      isError: true,
      error: {
        data: { message: "Another build is working right now. Send this once it finishes." },
      },
    };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(
      screen.getByText("Another build is working right now. Send this once it finishes."),
    ).toBeTruthy();
  });
  it("never stops a build for what it has spent", async () => {
    state.published = { data: undefined, error: undefined };
    state.build = { data: conversation({ costUsd: 42.5 }), isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Builder cost so far: $42.50")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Allow .* more/ })).toBeNull();
    await userEvent.type(screen.getByLabelText("Write to the builder"), "carry on");
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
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
      ["Review", "todo"],
    ]);
    expect(rows[2].note).toBe("Running the tests now… · 4 of 6 pass");
    state.build = { data: build, isLoading: false, isError: false };
    render(<BuildView open="e3387d01" onOpen={vi.fn()} />);
    expect(screen.getByText("Test 6 situations")).toBeTruthy();
    expect(screen.getByText("Running the tests now… · 4 of 6 pass")).toBeTruthy();
  });

  const T0 = Date.parse("2026-12-16T17:16:53Z");
  const failing = [
    {
      id: "LAB-017-T01",
      title: "Real warmth takes a little heat out",
      passes: 3,
      runs: 5,
      needed: 4,
    },
  ];
  const working = (activity: Record<string, unknown>) =>
    withProgress(
      {
        steps: steps(["done", "done", "active", "todo"], {
          total: 16,
          ran: 16,
          passed: 15,
          failing,
        } as never),
        activity: { cases: [], sinceMs: T0 + 30 * 60_000, stuck: null, ...activity },
      },
      { busy: true, createdAt: "2026-12-16T17:16:53Z" },
    );

  it("says in plain words what the builder is doing now, what comes next, and for how long", () => {
    render(
      <BuildProgressCard
        build={working({ now: "retest", cases: [failing[0]] }) as never}
        nowMs={T0 + 38 * 60_000}
      />,
    );
    expect(screen.getByText("Building for 38 min")).toBeTruthy();
    expect(screen.getByText("Testing again: “Real warmth takes a little heat out”")).toBeTruthy();
    expect(screen.getByText(/for 8 min/)).toBeTruthy();
    expect(screen.getByText("Run every situation once more")).toBeTruthy();
    // The situation still failing, by its title and score.
    expect(screen.getByText("3 of 5 runs pass, needs 4")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names each kind of work, and what follows it", () => {
    const line = (now: string, nowMs = T0 + 31 * 60_000) =>
      activityLines(
        { now, cases: [], sinceMs: T0 + 30 * 60_000, stuck: null } as never,
        working({ now }) as never,
        nowMs,
      );
    expect(line("fixing")).toMatchObject({
      now: "Changing the roleplay to fix what failed",
      next: "Test the situations that failed again",
      since: "for 1 min",
    });
    expect(line("tidy").now).toBe("Tidying the code");
    expect(line("precheck").next).toBe("Run the test situations");
    expect(line("thinking")).toMatchObject({ now: "Deciding what to do next", next: undefined });
    expect(line("cases", T0 + 30 * 60_000 + 20_000).since).toBe("for under a minute");
  });

  it("warns when the builder seems to go in circles", () => {
    const build = working({
      now: "retest",
      stuck: { kind: "retest", id: "LAB-017-T01", title: failing[0].title, times: 3 },
    });
    render(<BuildProgressCard build={build as never} nowMs={T0 + 40 * 60_000} />);
    expect(spokenAlert().textContent).toBe(
      "The builder has tested “Real warmth takes a little heat out” 3 times and it still fails. It may be stuck: tell it what to try in the chat, or press Stop.",
    );
    const tidy = activityLines(
      { now: "tidy", cases: [], sinceMs: null, stuck: { kind: "tidy", times: 4 } } as never,
      build as never,
      T0,
    );
    expect(tidy.stuck).toContain("tidied the code 4 times");
    const quiet = activityLines(
      { now: "thinking", cases: [], sinceMs: null, stuck: { kind: "quiet", minutes: 12 } } as never,
      build as never,
      T0,
    );
    expect(quiet.stuck).toBe(
      "Nothing has happened for 12 minutes. Ask the builder what it is doing, or press Stop.",
    );
  });

  it("shows no Now line, timer or warning while the builder is idle", () => {
    const idle = { ...working({ now: "retest" }), busy: false };
    render(<BuildProgressCard build={idle as never} nowMs={T0 + 40 * 60_000} />);
    expect(screen.queryByText(/Building for/)).toBeNull();
    expect(screen.queryByText("Now")).toBeNull();
    expect(screen.getByText("Not passing yet")).toBeTruthy();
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

  it("asks for the check, then for review, then says published", () => {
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
    expect(ready[4]).toMatchObject({ state: "waiting", note: "Ready: click “Send for review”" });
    const waiting = progressRows(
      withProgress(
        { steps: steps(["done", "done", "done", "done"]), readyToPublish: true },
        { status: "in_review" },
      ) as never,
    );
    expect(waiting[4]).toMatchObject({ state: "active", note: "Waiting in the Review tab" });
    const live = progressRows(
      withProgress(
        { steps: steps(["done", "done", "done", "done"]), readyToPublish: true },
        { status: "published" },
      ) as never,
    );
    expect(live[4]).toMatchObject({ state: "done", note: "Approved and published" });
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

describe("a test run, call by call", () => {
  const live = (over: Record<string, unknown> = {}) => ({
    finished: false,
    calls: 20,
    played: 9,
    skipped: 3,
    playing: 2,
    runs: 5,
    round: 3,
    etaS: 250,
    startedAt: 1,
    cases: [
      {
        id: "T01",
        title: "Feels heard, admits the loan",
        marks: "ppp",
        running: 1,
        skipped: 0,
        needed: 4,
        passed: false,
        failed: false,
      },
      {
        id: "T06",
        title: "Fixer gets tips, no secret",
        marks: "ff",
        running: 0,
        skipped: 3,
        needed: 4,
        passed: false,
        failed: true,
      },
      {
        id: "T12",
        title: "Rusher",
        marks: "pppp",
        running: 1,
        skipped: 0,
        needed: 4,
        passed: true,
        failed: false,
      },
    ],
    ...over,
  });
  const building = (run: Record<string, unknown>) =>
    conversation({
      busy: true,
      progress: {
        title: "Rohan",
        doing: "cases",
        readyToPublish: false,
        steps: ["brief", "write", "test", "check"].map((key, i) => ({
          key,
          state: ["done", "done", "active", "todo"][i],
          ...(key === "test"
            ? {
                detail: {
                  total: 3,
                  ran: 3,
                  passed: 1,
                  failing: [{ id: "T99", title: "An old failure", passes: 1, runs: 5, needed: 4 }],
                  live: run,
                },
              }
            : {}),
        })),
      },
    });

  it("marks each run: passed, failed, playing, still to play, skipped", () => {
    const [first, second] = live().cases;
    expect(runMarks(first as never, 5)).toEqual(["pass", "pass", "pass", "playing", "todo"]);
    expect(runMarks(second as never, 5)).toEqual(["fail", "fail", "skipped", "skipped", "skipped"]);
  });

  it("says the round, the calls done and the time left, then the tally", () => {
    expect(liveHeadline(live() as never)).toBe(
      "Round 3 of 5 · 9 of 20 calls done · about 4 min left",
    );
    expect(liveHeadline(live({ etaS: null }) as never)).toBe("Round 3 of 5 · 9 of 20 calls done");
    expect(liveHeadline(live({ finished: true }) as never)).toBe(
      "Test run finished: 1 of 3 cases pass",
    );
  });

  it("shows every case live while the tests run, instead of the last run's failures", () => {
    render(<BuildProgressCard build={building(live()) as never} nowMs={Date.now()} />);
    expect(screen.getByTestId("live-test-run")).toBeTruthy();
    expect(screen.getByText("Feels heard, admits the loan")).toBeTruthy();
    expect(screen.getByText("3 skipped: those cases were already decided")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("12");
    expect(screen.queryByText("An old failure")).toBeNull();
  });

  it("keeps the failing list once the run has finished", () => {
    render(
      <BuildProgressCard build={building(live({ finished: true })) as never} nowMs={Date.now()} />,
    );
    expect(screen.getByText("Test run finished: 1 of 3 cases pass")).toBeTruthy();
    expect(screen.getByText("An old failure")).toBeTruthy();
  });
});

import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { generatorApi } from "./generatorMock";

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
const audit = vi.hoisted(() => ({ current: [] as unknown[] }));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  useGetHubPeopleOptionsQuery: () => ({ data: [] }),
  useGetHubSettingsAuditQuery: () => ({ data: audit.current }),
}));
vi.mock("@api/productHubDecisionRules", () => ({
  useGetDecisionRulesVersionsQuery: () => ({}),
  useLazyGetDecisionRulesVersionQuery: () => [vi.fn(), {}],
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const chart = vi.hoisted(() => ({ data: [] as unknown[] }));
vi.mock("@ally-ui-mono/design-system/charts", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ColumnChart: (p: { data: unknown[] }) => {
    chart.data = p.data;
    return null;
  },
}));

const { GettingBetterBlock, LearnedBlock, OverruledBlock } =
  await import("../settings/AgentLearning");
const { AgentHistoryPanel } = await import("../settings/SettingsHistory");
const { HubAgentRunPage } = await import("../settings/AgentRuns");
const { DraftWithQuestions } = await import("../needs-you/DraftWithQuestions");
const { GeneratedDraftPage } = await import("../needs-you/GeneratedDraftPage");

/** 12-25: what the agent learned, its overruled doubts, and an idea that waits for an answer. */
const question = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  text: "Who else has seen this?",
  proposedAnswers: ["Nobody yet"],
  status: "asked",
  answer: null,
  askedAt: "2026-12-25T03:30:00Z",
  waitingOn: [{ userId: 3, name: "Me" }],
  recipients: [{ userId: 3, name: "Me", why: "author" }],
  mine: true,
  criterionKey: "pain",
  askedBefore: [],
  ...over,
});
const note = {
  ref: "s1",
  source: "notes",
  sourceRef: "note:n1",
  noteId: "n1",
  seenAt: null,
  quote: null,
  note: { body: "Setup took forever", authorName: "Asha" },
};
const draft = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  runId: "r1",
  title: "Shorter first-run setup",
  summary: "Setup is slow.",
  state: "waiting",
  exploration: false,
  case: {
    typeName: "Feature",
    criteria: [
      { key: "who", label: "Who it affects", required: true },
      { key: "pain", label: "The pain", required: true },
      { key: "goal", label: "The goal", required: true },
      { key: "scope", label: "Where it stops", required: true },
    ],
  },
  prd: { who: "New counsellors", pain: "Setup is slow", goal: "Faster starts" },
  claims: [
    { section: "who", text: "New counsellors stall", signalRefs: ["s1"] },
    { section: "pain", text: "Slow", signalRefs: ["s1"] },
  ],
  waiting: {
    kind: "evidence",
    since: "2026-12-25T03:30:00Z",
    understood: "New counsellors give up during setup.",
    missing: "Only one person has said so.",
    unsure: ["pain"],
  },
  doubts: [],
  signalMix: { notes: 1 },
  code: null,
  opportunityId: null,
  createdAt: "2026-12-25T03:30:00Z",
  withOwnerAt: null,
  decidedAt: null,
  waitingDecisionId: null,
  signals: [note],
  questions: [question()],
  ...over,
});
const card = () =>
  render(
    <MemoryRouter>
      <DraftWithQuestions draftId="d1" />
    </MemoryRouter>,
  );
const page = () =>
  render(
    <MemoryRouter initialEntries={["/d/d1"]}>
      <Routes>
        <Route path="/d/:id" element={<GeneratedDraftPage />} />
      </Routes>
    </MemoryRouter>,
  );
const screens: [string, () => unknown, string][] = [
  ["the card in Decisions", card, "hub-draft-card-section"],
  ["the draft page", page, "hub-case-criterion"],
];

beforeEach(() => {
  vi.clearAllMocks();
  audit.current = [];
  generatorApi.lessons.current = undefined;
  generatorApi.overrules.current = undefined;
  generatorApi.results.current = undefined;
});

describe("Settings › Agent: what it has learned", () => {
  const open = (block: React.ReactElement) => {
    render(block);
    fireEvent.click(screen.getAllByRole("button")[0]);
  };

  it("lists each lesson with where it came from, and removes one after a confirm", async () => {
    generatorApi.lessons.current = {
      lessons: [
        {
          id: "l1",
          text: "Name the exact screen first.",
          from: "rejected",
          about: "Shorter setup",
          createdAt: "2026-12-24T06:00:00Z",
        },
        {
          id: "l2",
          text: "Give one number.",
          from: "check",
          about: null,
          createdAt: "2026-12-23T06:00:00Z",
        },
      ],
    };
    const onUse = vi.fn();
    open(<LearnedBlock use={false} onUse={onUse} />);
    expect(screen.getByText("2 lessons, not used")).toBeTruthy();
    expect(screen.getByText(/checks a proposal must pass stay the same/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Use these when it writes proposals" }));
    expect(onUse).toHaveBeenCalledWith(true);
    const rows = screen.getAllByTestId("hub-agent-lesson");
    expect(rows[0].textContent).toContain("From a rejection: “Shorter setup”");
    expect(rows[0].textContent).toContain("24 Dec");
    expect(rows[1].textContent).toContain("From its own checks");
    fireEvent.click(screen.getByRole("button", { name: "Remove: Name the exact screen first." }));
    expect(generatorApi.removeLesson).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText(/won't learn it again/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(generatorApi.removeLesson).toHaveBeenCalledWith("l1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Lesson removed."));
  });

  it("shows what the agent changed and why, three at first, and undoes one", async () => {
    const change = (id: string, over = {}) => ({
      id,
      kind: "same",
      count: 0,
      of: 0,
      was: [`Old ${id}.`],
      now: `New ${id}.`,
      at: "2026-12-24T06:00:00Z",
      canUndo: true,
      ...over,
    });
    generatorApi.lessons.current = {
      lessons: [],
      changes: [
        change("a", { kind: "against", count: 2, of: 5, now: null }),
        change("b", { was: ["One.", "Two."] }),
        change("c", { canUndo: false }),
        change("d"),
      ],
    };
    open(<LearnedBlock use onUse={() => {}} />);
    const rows = screen.getAllByTestId("hub-agent-lesson-change");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Before: “Old a.”Taken off the list");
    expect(rows[0].textContent).toContain("People went against it on 2 of 5 proposals · 24 Dec");
    expect(rows[1].textContent).toContain("Before: “One.” “Two.”Now: “New b.”");
    expect(within(rows[2]).queryByRole("button")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }));
    expect(screen.getAllByTestId("hub-agent-lesson-change")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Undo the change to: Old a." }));
    await waitFor(() => expect(generatorApi.restoreLesson).toHaveBeenCalledWith("a"));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Put back. The agent won't change it again."),
    );
  });

  it("says when lessons appear while there are none", () => {
    generatorApi.lessons.current = { lessons: [] };
    open(<LearnedBlock use onUse={() => {}} />);
    expect(screen.getByText(/^Nothing yet\. Lessons appear here after/)).toBeTruthy();
  });

  it.each([
    [[5, 2, 1, 0], "Used in 8 proposals: 5 accepted, 2 edited, 1 rejected"],
    [[1, 0, 0, 2], "Used in 3 proposals: 1 accepted, 2 not decided yet"],
    [[0, 0, 0, 1], "Used in 1 proposal, not decided yet"],
    [[0, 0, 0, 3], "Used in 3 proposals, none decided yet"],
    [[0, 0, 0, 0], "Not used in a proposal yet"],
  ])("says how a lesson's proposals did: %j", ([accepted, edited, rejected, waiting], said) => {
    generatorApi.lessons.current = {
      lessons: [
        {
          id: "l1",
          text: "Give one number.",
          from: "check",
          about: null,
          createdAt: "2026-12-24T06:00:00Z",
          results: { accepted, edited, rejected, waiting },
        },
      ],
    };
    open(<LearnedBlock use onUse={() => {}} />);
    expect(screen.getByTestId("hub-agent-lesson-results").textContent).toBe(said);
    expect(screen.getByText(/not that the lesson caused it/)).toBeTruthy();
  });

  it("draws the decisions month by month, and says when lessons began", () => {
    generatorApi.results.current = {
      months: [
        { month: "2026-12", accepted: 1, edited: 0, rejected: 2 },
        { month: "2027-01", accepted: 3, edited: 1, rejected: 0 },
      ],
      lessonsSince: "2026-12-28T06:00:00Z",
    };
    open(<GettingBetterBlock />);
    expect(screen.getByText("7 decided")).toBeTruthy();
    expect(chart.data).toHaveLength(6);
    expect(chart.data[2]).toEqual({ x: "Dec 2026", y: 2, series: "Rejected" });
    expect(screen.getByText("Jan 2027: 3 accepted, 1 edited, 0 rejected.")).toBeTruthy();
    expect(screen.getByText("First proposal written with a lesson: 28 Dec.")).toBeTruthy();
  });

  it("says so before anything is decided", () => {
    generatorApi.results.current = { months: [], lessonsSince: null };
    open(<GettingBetterBlock />);
    expect(screen.getByText(/^No decisions yet\. This fills in/)).toBeTruthy();
    expect(screen.queryByTestId("hub-agent-better-chart")).toBeNull();
  });

  it("counts how doubts were decided, and says so in one line before there are enough", () => {
    generatorApi.overrules.current = {
      overrules: [{ check: "overlap", accepted: 4, rejected: 1 }],
    };
    open(<OverruledBlock />);
    expect(screen.getByTestId("hub-agent-overrule").textContent).toBe(
      "May overlap other workAccepted 4, rejected 1",
    );
    expect(screen.getByText(/aren't counted\. Nothing changes by itself\./)).toBeTruthy();
  });

  it("not enough decisions is one plain line", () => {
    generatorApi.overrules.current = { overrules: [] };
    open(<OverruledBlock />);
    expect(screen.getByText(/at least 3 proposals/)).toBeTruthy();
    expect(screen.queryByTestId("hub-agent-overrule")).toBeNull();
  });

  it("History names a removed lesson, and one put back", () => {
    audit.current = [
      {
        id: "e1",
        area: "general",
        action: "hub_agent",
        detail: { before: { lesson: "Give one number." }, after: { lesson: null } },
        actor: { userId: 1, name: "Asha" },
        at: "2026-12-25T06:00:00Z",
      },
      {
        id: "e2",
        area: "general",
        action: "hub_agent",
        detail: { before: { lessonBack: null }, after: { lessonBack: "Quote the note." } },
        actor: { userId: 1, name: "Asha" },
        at: "2026-12-25T06:00:00Z",
      },
    ];
    render(<AgentHistoryPanel modelLabel={m => m} onClose={vi.fn()} />);
    expect(screen.getByText("Lesson removed: “Give one number.”")).toBeTruthy();
    expect(screen.getByText("Lesson put back: “Quote the note.”")).toBeTruthy();
  });
});

describe("an idea that waits for an answer", () => {
  it.each(screens)("%s marks it unfinished, and what isn't sure yet", (_n, show, section) => {
    generatorApi.draft.current = draft();
    show();
    expect(screen.getByTestId("hub-draft-unfinished").textContent).toBe("Unfinished draft");
    // Sure, unsure by its own word, no source, and not written.
    const parts = screen.getAllByTestId(section);
    expect(parts.map(p => !!within(p).queryByTestId("hub-draft-unsure"))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(within(parts[3]).getByText("Not answered yet")).toBeTruthy();
    expect(screen.getByTestId("hub-draft-when-answered").textContent).toMatch(
      /carries on writing with the answers\. Then a product owner decides/,
    );
  });

  it.each(screens)(
    "%s shows the note and what it understood before anything is written",
    (_n, show, section) => {
      generatorApi.draft.current = draft({ prd: {}, claims: [] });
      show();
      const box = screen.getByTestId("hub-draft-understood");
      expect(box.textContent).toContain("New counsellors give up during setup.");
      expect(box.textContent).toContain("“Setup took forever”");
      expect(box.textContent).toContain("Asha");
      expect(screen.queryByTestId(section)).toBeNull();
    },
  );

  it("the page still says so once the answer is in, until it is written up", () => {
    generatorApi.draft.current = draft({ state: "candidate", prd: {}, claims: [], case: null });
    page();
    const box = screen.getByTestId("hub-draft-understood");
    expect(box.textContent).toContain("The agent writes it up on its next run.");
    expect(box.textContent).toContain("New counsellors give up during setup.");
    expect(screen.getByText(/Started by the Hub agent, 25 Dec · not proposed yet/)).toBeTruthy();
  });

  it.each([
    ["waiting", { userId: 8, name: "Ravi" }, "Thanks. Ravi is asked next."],
    ["waiting", null, "Thanks. Nobody is left to ask, so the agent sets this idea aside."],
    ["asking", null, "Thanks. Nobody is left to ask, so the draft goes on without this answer."],
  ])("I don't know (%s) says who is asked next: %o", async (state, passedTo, said) => {
    generatorApi.draft.current = draft({ state });
    generatorApi.unsure.mockReturnValue({ unwrap: () => Promise.resolve({ passedTo }) });
    card();
    fireEvent.click(screen.getByRole("button", { name: "I don't know" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(said));
    expect(generatorApi.unsure).toHaveBeenCalledWith({ draftId: "d1", questionId: "q1" });
  });

  it("names who was asked before, and an older ally-be offers no I don't know", () => {
    generatorApi.draft.current = draft({
      questions: [question({ askedBefore: [{ userId: 8, name: "Ravi", at: "2026-12-25" }] })],
    });
    const { unmount } = card();
    expect(screen.getByTestId("hub-draft-asked-before").textContent).toBe("Asked before: Ravi");
    unmount();
    generatorApi.draft.current = draft({ questions: [question({ askedBefore: undefined })] });
    card();
    expect(screen.queryByRole("button", { name: "I don't know" })).toBeNull();
  });

  it("a finished draft has none of the marks, and says what an answer does", () => {
    generatorApi.draft.current = draft({ state: "asking", waiting: null });
    const { unmount } = card();
    expect(screen.queryByTestId("hub-draft-unfinished")).toBeNull();
    expect(screen.queryByTestId("hub-draft-unsure")).toBeNull();
    expect(screen.getByTestId("hub-draft-when-answered").textContent).toMatch(
      /comes back as one card/,
    );
    unmount();
    generatorApi.draft.current = draft({ state: "with_owner", waiting: null });
    card();
    expect(screen.getByTestId("hub-draft-when-answered").textContent).toMatch(
      /can decide at any time/,
    );
  });

  it("a run's report lists it apart from the drafts it wrote", () => {
    const row = { themeKey: "t", summary: "", dropReason: null, signalMix: {}, exploration: false };
    generatorApi.run.current = {
      id: "r1",
      trigger: "manual",
      requestedBy: null,
      status: "finished",
      stopReason: null,
      capUsd: 5,
      spendUsd: 1,
      maxDrafts: 5,
      inputCounts: {},
      startedAt: "2026-12-25T03:30:00Z",
      finishedAt: null,
      report: {
        stopped: [{ draftId: "d3", title: "Ended idea", kind: "same_as", code: "OPP-0007" }],
        dropped: [
          {
            themeKey: "x",
            title: "Left idea",
            reason: "reviewer said no to supported: thin; nobody was asked: one person's taste",
            by: "agent",
          },
        ],
      },
      drafts: [
        { ...row, id: "d1", title: "Held idea", state: "waiting", code: null },
        { ...row, id: "d2", title: "Written up", state: "with_owner", code: null },
      ],
    };
    render(
      <MemoryRouter initialEntries={["/r/r1"]}>
        <Routes>
          <Route path="/r/:id" element={<HubAgentRunPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("1 draft written")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Waiting for an answer" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Held idea" })).toBeTruthy();
    const left = screen.getAllByTestId("hub-agent-run-dropped").map(x => x.textContent);
    expect(left[0]).toBe("Ended ideaSomeone answered that it is the same as OPP-0007.");
    expect(left[1]).toBe("Left ideareviewer said no to supported: thin");
  });
});

describe("what the product owner is warned about", () => {
  const doubts = [
    { check: "overlap", text: "It may overlap other work." },
    { check: "sources", text: "One source is thin." },
  ];
  it.each([
    ["the same words once", "It may overlap other work. One source is thin.", 2],
    ["a remark that adds something too", "The title is vague.", 3],
    ["no remark", undefined, 2],
  ])("one line each: %s", (_n, remark, lines) => {
    generatorApi.draft.current = draft({
      state: "with_owner",
      waiting: null,
      questions: [],
      doubts,
      reviewer: { remark },
    });
    page();
    const box = screen.getByTestId("hub-draft-remark");
    expect(box.querySelectorAll("p")).toHaveLength(lines);
    expect(within(box).getByText("It may overlap other work.")).toBeTruthy();
  });
});

import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Reads return what the test sets; writes are recorded.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    ideas: [] as { state: string }[],
    listCalls: [] as (string | null)[],
    listFailed: { current: false },
    summaries: [] as unknown[],
    capture: mutation(),
    edit: mutation(),
    action: mutation(),
    link: mutation(),
    unlink: mutation(),
    dictate: mutation(),
    answer: mutation(),
    interview: { current: undefined as unknown },
    // Chunk 10c: the composer. Unless a test sets `reply`, it reads every message as an idea
    // and saves it through `capture` (so the chunk 04-07 cases keep their assertions).
    reply: { current: undefined as unknown },
    switchReading: mutation(),
    keep: mutation(),
    undo: mutation(),
    undoBug: mutation(),
    sent: [] as unknown[],
    needsYou: { current: undefined as unknown },
    needsYouFailed: { current: false },
    refetchNeedsYou: vi.fn(),
    // The panel badge's count: Home's waiting line reads the same (board F §1).
    needsYouCount: { current: 0 },
    // Board G: a held question answered from Home's cards.
    heldAnswer: mutation(),
    // Chunk 10s: the owner accepts making it an Opportunity.
    accept: mutation(),
  };
});

// Bugs waiting on a decision (chunk 10l) have their own suite; none wait here.
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubIdeas", () => ({
  HUB_IDEA_STATES: ["not_started", "in_interview", "opportunity", "closed"],
  useGetHubIdeasQuery: (state: string | null) => {
    api.listCalls.push(state);
    return {
      currentData: api.listFailed.current
        ? undefined
        : api.ideas.filter(i => state === null || i.state === state),
      isFetching: false,
      isError: api.listFailed.current,
      refetch: vi.fn(),
    };
  },
  useGetHubIdeaOptionsQuery: () => ({
    data: {
      types: [
        { id: "t-feature", key: "feature", name: "Feature" },
        { id: "t-bug", key: "bug", name: "Bug" },
      ],
      areas: ["Courses › Assessments"],
    },
  }),
  useGetHubIdeaQuery: () => ({ data: undefined, isLoading: true }),
  useCaptureHubIdeaMutation: api.capture.hook,
  useEditHubIdeaMutation: api.edit.hook,
  useHubIdeaActionMutation: api.action.hook,
  useLinkHubIdeaMutation: api.link.hook,
  useUnlinkHubIdeaMutation: api.unlink.hook,
  useHubDictateMutation: api.dictate.hook,
}));
vi.mock("@api/productHubFrontDoor", () => ({
  // Chunk 10f: the composer agent (the Hub setting), off unless a test turns it on.
  useGetHubComposerAgentQuery: () => ({ data: { on: false } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSendHubComposerMutation: () =>
    [
      (args: unknown) =>
        api.sent.push(args) && api.reply.current
          ? { unwrap: () => Promise.resolve(api.reply.current) }
          : {
              unwrap: () =>
                (api.capture.fn(args) as { unwrap: () => Promise<unknown> })
                  .unwrap()
                  .then(capture => ({ decisionId: "d-1", reading: "idea", capture })),
            },
      { isLoading: false },
    ] as const,
  useSwitchHubReadingMutation: api.switchReading.hook,
  useKeepHubReadingMutation: api.keep.hook,
  useUndoHubActionMutation: api.undo.hook,
  useUndoHubBugMutation: api.undoBug.hook,
}));
// The first reply reads the interview the capture started (chunk 06), and who knows this (07).
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: api.interview.current, isLoading: false }),
  useStartHubInterviewMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubQuestionMutation: api.answer.hook,
  useNotSureHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSkipHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useTakeBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useAcceptHubOpportunityMutation: api.accept.hook,
  useRefreshHubIdea: () => vi.fn(),
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: () => ({}),
  // Home's leader rows (revamp R3): no suggestion here, so no one-click leader button.
  useGetHubLeaderOptionsQuery: () => ({ data: { people: [] } }),
  useChooseHubLeaderMutation: () => [vi.fn()],
  useHubOpportunityActionMutation: () => [vi.fn()],
  useReviewHubPrdSectionMutation: () => [vi.fn()],
}));
// Home reads what waits on me (the waiting line, board F §1).
// 12-22: Home counts what waits only in Decisions too (the Hub agent's ideas and drafts).
vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouCountQuery: () => ({ data: { count: api.needsYouCount.current } }),
  useReadHubUpdatesMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubNeedsYouQuery: () => ({
    data: api.needsYou.current,
    isLoading: false,
    isError: api.needsYouFailed.current,
    refetch: api.refetchNeedsYou,
  }),
  useGetHubPassPeopleQuery: () => ({
    data: {
      people: [
        { userId: 7, name: "Priya", tags: ["Courses"], suggested: true, counts: "none" },
        { userId: 8, name: "Kriti", tags: [], suggested: false, counts: "none" },
      ],
    },
    isLoading: false,
  }),
  usePassHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSendBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHeldQuestionMutation: api.heldAnswer.hook,
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
// Chunk 05: My ideas reads "n of m locked" per idea with pieces.
vi.mock("@api/productHubPieces", () => ({
  useGetHubPieceSummariesQuery: () => ({ data: api.summaries }),
}));
// The shared mic: a button that "hears" fixed words, and records the transport it was given.
const mic = vi.hoisted(() => ({ transport: null as unknown }));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({
  DictationButton: ({
    onText,
    transport,
  }: {
    onText: (t: string) => void;
    transport?: unknown;
  }) => {
    mic.transport = transport;
    return (
      <button type="button" onClick={() => onText("quiz scores for funders")}>
        Dictate
      </button>
    );
  },
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { HubHome } = await import("../home/HubHome");
const { generatorApi } = await import("./generatorMock");
const { homeCopy, interviewCopy, shellCopy } = await import("../copy");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const idea = (over: Record<string, unknown> = {}) => ({
  id: "i-1",
  state: "not_started",
  title: "Quiz scores for funder reports",
  words: "Trainers keep asking how to get quiz scores out for funder reports",
  source: "typed",
  type: { id: "t-feature", key: "feature", name: "Feature" },
  area: "Courses › Assessments",
  readyForInterviewAt: null,
  createdAt: "2026-12-07T09:00:00Z",
  updatedAt: "2026-12-07T09:00:00Z",
  ...over,
});

const understood = {
  called: true,
  skipped: null,
  title: true,
  type: true,
  area: true,
};

// Home's own page; the left panel's list has its own suite (list.test.tsx).
const renderHome = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub"]}>
      <Routes>
        <Route path="/product-hub" element={<HubHome />} />
      </Routes>
    </MemoryRouter>,
  );

const box = () => screen.getByLabelText("Your idea, question or request") as HTMLTextAreaElement;

beforeEach(() => {
  vi.clearAllMocks();
  generatorApi.candidates.current = undefined;
  generatorApi.questions.current = [];
  generatorApi.proposals.current = undefined;
  api.needsYouFailed.current = false;
  api.needsYouCount.current = 0;
  window.localStorage.clear();
  window.sessionStorage.clear();
  api.ideas = [];
  api.listCalls = [];
  api.listFailed.current = false;
  api.summaries = [];
  api.interview.current = undefined;
  api.needsYou.current = undefined;
  api.reply.current = undefined;
  api.sent = [];
  api.keep.fn.mockReturnValue(resolved({ ok: true }));
  api.action.fn.mockReturnValue(resolved(idea({ state: "in_interview" })));
  api.answer.fn.mockReturnValue(resolved({}));
  api.heldAnswer.fn.mockReturnValue(resolved({}));
});

const interviewView = (over: Record<string, unknown> = {}) => ({
  ideaId: "i-1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Opportunity case", state: "open", checks: 7, met: 1 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: null,
  passed: [],
  stuck: [],
  history: [],
  research: [],
  ...over,
});

/** A conversation already under way (restored from this tab), so Home is the thread. */
const restoreThread = () =>
  window.sessionStorage.setItem(
    "product-hub-home-thread",
    JSON.stringify({
      userId: null,
      turns: [
        {
          words: "Earlier",
          source: "typed",
          result: { decisionId: "d-0", reading: "question", answer: null },
        },
      ],
    }),
  );

describe("Hub Home", () => {
  it("once under way, is a conversation: greeting, then the thread, then the composer", () => {
    api.ideas = [idea({ id: "i-2", title: "Being asked about", state: "in_interview" })];
    restoreThread();
    renderHome();
    const home = screen.getByTestId("product-hub-home");
    const greeting = within(home).getByRole("heading", { level: 1 });
    const thread = within(home).getByTestId("hub-thread");
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(greeting, thread)).toBe(true);
    expect(follows(thread, box())).toBe(true);
    // My ideas already lists your ideas, so Home doesn't repeat them; no attach it can't use.
    expect(within(home).queryByTestId("recent-ideas")).toBeNull();
    expect(within(home).queryByText("Being asked about")).toBeNull();
    expect(within(home).queryByRole("button", { name: /Attach/ })).toBeNull();
    expect(home.textContent).not.toMatch(/Coming soon/);
  });

  it("ignores a blank message", () => {
    renderHome();
    fireEvent.change(box(), { target: { value: "   " } });
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(api.capture.fn).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends what was typed, starts looking into it, and shows similar ideas with Undo", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea(),
        understood,
        similar: [
          {
            id: "n-9",
            state: "not_started",
            title: "Quarterly funder report is built by hand",
            ownerName: "Priya Shah",
            mine: false,
            createdAt: "2026-12-02T09:00:00Z",
            linked: false,
          },
        ],
      }),
    );
    renderHome();
    // 12-18: an Opportunity is its own button, never guessed from the words.
    fireEvent.change(box(), { target: { value: "  Trainers keep asking about quiz scores " } });
    fireEvent.click(screen.getByRole("button", { name: "New Opportunity" }));

    const card = await screen.findByTestId("understood-card");
    expect(api.capture.fn).toHaveBeenCalledWith({
      words: "Trainers keep asking about quiz scores",
      source: "typed",
      context: expect.any(Object),
      kind: "opportunity",
    });
    // Answering is the interview: no Start button; research starts with the send.
    await waitFor(() =>
      expect(api.action.fn).toHaveBeenCalledWith({ id: "i-1", action: "start-interview" }),
    );
    expect(within(card).getByTestId("idea-title").textContent).toBe(
      "Quiz scores for funder reports",
    );
    expect(
      within(card).getByText("Feature · Courses › Assessments · saved as your idea"),
    ).toBeTruthy();
    expect(within(card).queryByRole("button", { name: /Start the interview/ })).toBeNull();
    expect(within(card).getByText(/Priya Shah raised something like this on 2 Dec/)).toBeTruthy();
    expect(box().value).toBe("");

    // The type and area change from "Change".
    fireEvent.click(within(card).getByRole("button", { name: "Change" }));
    fireEvent.click(within(card).getByRole("menuitem", { name: "Type and area" }));
    expect((within(card).getByLabelText("Type") as HTMLSelectElement).value).toBe("t-feature");

    api.link.fn.mockReturnValue(resolved(undefined));
    api.unlink.fn.mockReturnValue(resolved(undefined));
    fireEvent.click(within(card).getByRole("button", { name: "Link it as evidence" }));
    await waitFor(() => expect(api.link.fn).toHaveBeenCalledWith({ id: "i-1", linkedId: "n-9" }));
    expect(await within(card).findByText("Linked as evidence.")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(api.unlink.fn).toHaveBeenCalledWith({ id: "i-1", linkedId: "n-9" }));
  });

  it("comes back researched: what was found, who knows, and one question answered inline", async () => {
    api.interview.current = interviewView({
      research: [
        {
          criterionKey: "why_now",
          check: "Why it matters now",
          text: "41 export attempts on the results page in November",
          sourceLabel: "analytics",
          sourceRef: null,
          outcome: "answered",
        },
      ],
      current: {
        id: "q1",
        text: "The last time a programme manager sent scores to a funder, what did they do?",
        why: "The case doesn't yet say what they need.",
        researchNote: null,
        format: "choice",
        options: [
          { label: "Screenshotted the results page", consequence: "A file would save that step" },
          { label: "Asked support for a spreadsheet" },
        ],
        checks: [{ key: "goal", label: "The goal before the solution" }],
        status: "asked",
        answer: null,
        createdAt: "2026-12-08T10:00:00Z",
        answeredAt: null,
      },
    });
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");

    expect(within(card).getByText(/41 export attempts/)).toBeTruthy();
    expect(within(card).getByText("Priya")).toBeTruthy();
    expect(within(card).queryByText("Kriti")).toBeNull();
    // Chunk 10q (board: Answer first · Home): the round is asked inside the reply.
    const question = within(card).getByTestId("product-hub-question");
    expect(within(question).getByText(/what did they do\?/)).toBeTruthy();
    expect(within(question).getByText(/Why I'm asking/)).toBeTruthy();
    for (const action of ["Pass to…", "Not sure", "Skip"])
      expect(within(question).getByRole("button", { name: action })).toBeTruthy();

    // Board A: the quick picks are option rows; pick one, then Confirm.
    fireEvent.click(
      within(question).getByRole("radio", { name: /Screenshotted the results page/ }),
    );
    fireEvent.click(within(question).getByRole("button", { name: /^Confirm/ }));
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith(
        expect.objectContaining({
          ideaId: "i-1",
          questionId: "q1",
          answer: "Screenshotted the results page",
        }),
      ),
    );
  });

  it("HP11: when everything is agreed, the thread says it goes to the product owner, and the composer stays a normal one", async () => {
    api.interview.current = interviewView({
      piece: { id: "p1", name: "Opportunity case", state: "locked", checks: 7, met: 7 },
      opportunityReady: true,
      canAcceptOpportunity: true,
    });
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const sending = await screen.findByTestId("owner-sending");
    expect(sending.textContent).toMatch(/Sending it to the product owner/);
    // Not replying to anything: Home's composer takes new ideas, questions and requests.
    expect(box().disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Make it an Opportunity" })).toBeNull();
  });

  it("says it is looking things up while the first pass runs", async () => {
    api.interview.current = interviewView({ working: true });
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByTestId("understood-card");
    // The chat under the reply says the Hub is working, and the composer waits for its question.
    // Revamp R9 (Chat board): the box says the words read as an idea, ends with the draft PRD,
    // and offers to take them back to chat.
    const live = screen.getByTestId("research-live");
    expect(live.textContent).toMatch(/This sounds like an idea\. Researching it first\./);
    expect(screen.getByTestId("research-then").textContent).toBe("Writing the draft PRD");
    expect(screen.getByRole("button", { name: "Not an idea, just chat" })).toBeTruthy();
    expect(
      (screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement).disabled,
    ).toBe(true);
    expect(screen.getByText(/You can reply once it asks the next question/)).toBeTruthy();
  });

  // Board F §1: no right column. What waits on me is one line above the composer, only when
  // something waits, with the panel badge's count; what moved goes to the toast and Decisions.
  it("has no right column: no Without you feed and no 'things only you can answer' card", () => {
    api.needsYouCount.current = 3;
    renderHome();
    expect(screen.queryByTestId("since-away")).toBeNull();
    expect(screen.queryByTestId("checks-rail")).toBeNull();
    expect(screen.queryByText(/Without you/)).toBeNull();
    expect(screen.queryByText(/only you can answer/)).toBeNull();
  });

  it("in a conversation, shows 'N waiting on you · Answer now' above the composer", () => {
    api.needsYouCount.current = 6;
    restoreThread();
    renderHome();
    const line = screen.getByTestId("hub-waiting-line");
    expect(line.getAttribute("href")).toBe("/product-hub/needs-you");
    expect(line.textContent).toBe("66 waiting on youAnswer now ›");
    // Above the composer.
    const box = screen.getByRole("textbox", { name: homeCopy.inputLabel });
    expect(line.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows no waiting line when nothing waits", () => {
    api.needsYouCount.current = 0;
    renderHome();
    expect(screen.queryByTestId("hub-waiting-line")).toBeNull();
    expect(screen.queryByText(/waiting on you/)).toBeNull();
  });

  it("dismisses a similar idea as not related without storing anything", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea(),
        understood,
        similar: [
          {
            id: "n-9",
            state: "not_started",
            title: "Close",
            ownerName: null,
            mine: true,
            createdAt: "2026-12-02T09:00:00Z",
            linked: false,
          },
        ],
      }),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Not related" }));
    expect(within(card).queryByTestId("similar-ideas")).toBeNull();
    expect(api.link.fn).not.toHaveBeenCalled();
  });

  it("says so plainly when nothing was understood, and asks for a type", async () => {
    api.capture.fn.mockReturnValue(
      resolved({
        idea: idea({ title: "Trainers keep asking about quiz…", type: null, area: null }),
        understood: { called: true, skipped: "failed", title: false, type: false, area: false },
        similar: [],
      }),
    );
    api.action.fn.mockReturnValue(
      resolved(idea({ state: "in_interview", title: "Trainers…", type: null, area: null })),
    );
    renderHome();
    fireEvent.change(box(), { target: { value: "Trainers keep asking about quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    expect(within(card).getByText(/I saved it, but couldn't read it just now/)).toBeTruthy();
    expect((within(card).getByLabelText("Type") as HTMLSelectElement).value).toBe("");
    expect(within(card).getByText("No area yet")).toBeTruthy();
    // 12-14: the title reads once (the link at the top), not again above the type.
    expect(within(card).getAllByTestId("idea-title")).toHaveLength(1);
    // Nothing was found: no empty "What I found" heading (audit #15).
    expect(screen.queryByText("What I found")).toBeNull();

    api.edit.fn.mockReturnValue(
      resolved(idea({ type: { id: "t-bug", key: "bug", name: "Bug" }, area: null })),
    );
    fireEvent.change(within(card).getByLabelText("Type"), { target: { value: "t-bug" } });
    await waitFor(() => expect(api.edit.fn).toHaveBeenCalledWith({ id: "i-1", typeId: "t-bug" }));
  });

  it("keeps the words in the box when sending fails", async () => {
    api.capture.fn.mockReturnValue(rejected({ status: 500 }));
    renderHome();
    fireEvent.change(box(), { target: { value: "keep me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Couldn't save that. Your words are still in the box. Try again.",
      ),
    );
    expect(box().value).toBe("keep me");
  });

  it("puts spoken words in the box, editable, and sends them as spoken", async () => {
    api.capture.fn.mockReturnValue(
      resolved({ idea: idea({ source: "spoken" }), understood, similar: [] }),
    );
    renderHome();
    // The Hub mic sends clips to the Hub's own route, not the Roadmap's.
    expect(typeof mic.transport).toBe("function");
    api.dictate.fn.mockReturnValue(resolved({ text: "hi", durationMs: 1 }));
    await (mic.transport as (f: FormData) => Promise<unknown>)(new FormData());
    expect(api.dictate.fn).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Dictate" }));
    expect(box().value).toBe("quiz scores for funders");
    expect(api.capture.fn).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(api.capture.fn).toHaveBeenCalledWith({
        words: "quiz scores for funders",
        source: "spoken",
        context: expect.any(Object),
        kind: "auto",
      }),
    );
  });

  it("refuses an empty title", async () => {
    api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
    renderHome();
    fireEvent.change(box(), { target: { value: "quiz scores" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const card = await screen.findByTestId("understood-card");
    fireEvent.click(within(card).getByRole("button", { name: "Change" }));
    fireEvent.click(within(card).getByRole("menuitem", { name: "Type and area" }));
    fireEvent.click(within(card).getByRole("button", { name: "Change title" }));
    fireEvent.change(within(card).getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(toast.error).toHaveBeenCalledWith("A title can't be empty.");
    expect(api.edit.fn).not.toHaveBeenCalled();
  });
  describe("the front door (chunk 10c)", () => {
    const send = async (words: string) => {
      fireEvent.change(box(), { target: { value: words } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    };
    const reply = (over: Record<string, unknown> = {}) => ({
      runId: "r-1",
      status: "finished",
      text: "Yes: OPP-0142 covers offline notes.",
      citations: [
        {
          kind: "opportunity",
          id: "OPP-0142",
          label: "OPP-0142 Offline notes",
          path: "/product-hub/roadmap/OPP-0142",
        },
        { kind: "idea", id: "x", label: "Elsewhere", path: "https://evil.example/x" },
      ],
      actions: [],
      ...over,
    });

    it("answers a question with its sources as Hub links, and offers Save as an idea", async () => {
      api.reply.current = { decisionId: "d-9", reading: "question", answer: reply() };
      api.switchReading.fn.mockReturnValue(
        resolved({
          decisionId: "d-9",
          reading: "idea",
          capture: { idea: idea({ state: "in_interview" }), understood, similar: [] },
        }),
      );
      renderHome();
      await send("do we already have something for offline notes?");
      const answer = await screen.findByTestId("hub-agent-reply");
      expect(within(answer).getByText(/OPP-0142 covers offline notes/)).toBeTruthy();
      const link = within(answer).getByRole("link", { name: "OPP-0142 Offline notes" });
      expect(link.getAttribute("href")).toBe("/product-hub/roadmap/OPP-0142");
      // A path outside the Hub is never linked.
      expect(within(answer).queryByText("Elsewhere")).toBeNull();
      expect(api.capture.fn).not.toHaveBeenCalled();

      fireEvent.click(within(answer).getByRole("button", { name: "Save as an idea" }));
      await waitFor(() =>
        expect(api.switchReading.fn).toHaveBeenCalledWith({
          decisionId: "d-9",
          to: "idea",
          words: "do we already have something for offline notes?",
          ideaId: undefined,
          source: "typed",
        }),
      );
    });

    it("reads an idea with one click to say it was a question", async () => {
      api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
      api.switchReading.fn.mockReturnValue(
        resolved({ decisionId: "d-1", reading: "question", answer: reply() }),
      );
      renderHome();
      await send("Trainers keep asking how to get quiz scores out");
      // Chunk 10q: in the reply's Change menu only.
      fireEvent.click(await screen.findByRole("button", { name: "Change" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: "This was a question" }));
      await waitFor(() =>
        expect(api.switchReading.fn).toHaveBeenCalledWith(
          expect.objectContaining({ decisionId: "d-1", to: "question", ideaId: "i-1" }),
        ),
      );
      expect(await screen.findByTestId("hub-agent-reply")).toBeTruthy();
    });

    it("takes the words back to chat from the research card (revamp R9)", async () => {
      api.interview.current = interviewView({ working: true });
      api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
      api.switchReading.fn.mockReturnValue(
        resolved({ decisionId: "d-1", reading: "question", answer: reply() }),
      );
      renderHome();
      await send("Trainers keep asking how to get quiz scores out");
      fireEvent.click(await screen.findByRole("button", { name: "Not an idea, just chat" }));
      await waitFor(() =>
        expect(api.switchReading.fn).toHaveBeenCalledWith(
          expect.objectContaining({ decisionId: "d-1", to: "question", ideaId: "i-1" }),
        ),
      );
      expect(await screen.findByTestId("hub-agent-reply")).toBeTruthy();
    });

    it("says what a request did and undoes it in one click", async () => {
      api.reply.current = {
        decisionId: "d-5",
        reading: "request",
        request: reply({
          text: "Done.",
          citations: [],
          actions: [
            {
              id: "a-1",
              action: "hub_close_idea",
              summary: "Closed “Dark mode”",
              undoable: true,
              undone: false,
            },
          ],
        }),
      };
      api.undo.fn.mockReturnValue(resolved({ undone: true }));
      renderHome();
      await send("close my dark mode idea");
      const answer = await screen.findByTestId("hub-agent-reply");
      expect(within(answer).queryByRole("button", { name: "Save as an idea" })).toBeNull();
      fireEvent.click(within(answer).getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(api.undo.fn).toHaveBeenCalledWith("a-1"));
      expect(await within(answer).findByText("Undone")).toBeTruthy();
    });

    it("keeps the last reading when the next message is sent", async () => {
      api.reply.current = { decisionId: "d-7", reading: "question", answer: reply() };
      renderHome();
      await send("what's waiting on me?");
      await screen.findByTestId("hub-agent-reply");
      await send("and for OPP-0142?");
      await waitFor(() => expect(api.keep.fn).toHaveBeenCalledWith("d-7"));
    });
  });

  describe("the interview stays a chat (chunk 10f)", () => {
    const waiting = () =>
      interviewView({
        current: {
          id: "q1",
          text: "Who specifically will benefit from this?",
          why: "The case doesn't yet say who.",
          researchNote: null,
          format: "open",
          options: [],
          checks: [{ key: "who", label: "Who it affects" }],
          status: "asked",
          answer: null,
          createdAt: "2026-12-08T10:00:00Z",
          answeredAt: null,
        },
      });
    const reply = () =>
      screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;

    const captureOne = async () => {
      api.interview.current = waiting();
      api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
      fireEvent.change(box(), { target: { value: "Integrate openrouter" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await screen.findByTestId("product-hub-question");
    };

    it("answers the waiting question from the composer instead of saving a new idea", async () => {
      renderHome();
      await captureOne();
      expect(api.capture.fn).toHaveBeenCalledTimes(1);
      expect(reply().placeholder).toBe("Reply to the Hub…");
      fireEvent.change(reply(), { target: { value: "Counsellors in Hindi and Tamil" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() =>
        expect(api.answer.fn).toHaveBeenCalledWith({
          ideaId: "i-1",
          questionId: "q1",
          answer: "Counsellors in Hindi and Tamil",
        }),
      );
      expect(api.capture.fn).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(reply().value).toBe(""));
    });

    // Board F §5: the hint under the reply box shows the first two times, then the placeholder
    // carries it. "Start a new idea instead" changes what Send does, so it is not a hint: it stays.
    it("shows the reply hint the first two times only, then says it in the placeholder", async () => {
      window.localStorage.setItem("product-hub-hint-home-reply:anon", "1");
      renderHome();
      await captureOne();
      expect(screen.getByText(homeCopy.replyHint)).toBeTruthy();
      expect(reply().placeholder).toBe(homeCopy.replyPlaceholder);
      fireEvent.change(reply(), { target: { value: "Counsellors in Hindi and Tamil" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() => expect(screen.queryByText(homeCopy.replyHint)).toBeNull());
      expect(window.localStorage.getItem("product-hub-hint-home-reply:anon")).toBe("2");
      expect(reply().placeholder).toBe(shellCopy.hints.replyPlaceholder);
      expect(screen.getByRole("button", { name: "Start a new idea instead" })).toBeTruthy();
      expect(screen.queryByText(interviewCopy.agentHint)).toBeNull();
    });

    it("Start a new idea instead sends what's typed as something new", async () => {
      renderHome();
      await captureOne();
      fireEvent.change(reply(), { target: { value: "Dark mode for the learner app" } });
      fireEvent.click(screen.getByRole("button", { name: "Start a new idea instead" }));
      await waitFor(() => expect(api.capture.fn).toHaveBeenCalledTimes(2));
      expect(api.capture.fn).toHaveBeenLastCalledWith({
        words: "Dark mode for the learner app",
        source: "typed",
        context: expect.any(Object),
        // 12-15: the button names the kind: a new idea is an Opportunity.
        kind: "opportunity",
      });
      expect(api.answer.fn).not.toHaveBeenCalled();
    });

    it("with an empty box, Start a new idea instead makes the next message new", async () => {
      renderHome();
      await captureOne();
      fireEvent.click(screen.getByRole("button", { name: "Start a new idea instead" }));
      expect(screen.getByText(/Your next message starts something new/)).toBeTruthy();
      fireEvent.change(box(), { target: { value: "Offline mode" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() => expect(api.capture.fn).toHaveBeenCalledTimes(2));
      expect(api.answer.fn).not.toHaveBeenCalled();
    });

    it("keeps the conversation after going to another page and back", async () => {
      const first = renderHome();
      await captureOne();
      first.unmount();
      renderHome();
      expect(screen.getByText("Integrate openrouter")).toBeTruthy();
      expect(screen.getByTestId("understood-card")).toBeTruthy();
      expect(screen.getByText("Who specifically will benefit from this?")).toBeTruthy();
      expect(reply().placeholder).toBe("Reply to the Hub…");
      // Chunk 10q: the idea's title is the way to its page.
      expect(screen.getByTestId("idea-title").closest("a")?.getAttribute("href")).toMatch(/i-1/);
      expect(screen.queryByText("Continue on the idea's page")).toBeNull();
    });

    it("goes on past the first question, in the same chat", async () => {
      renderHome();
      await captureOne();
      api.interview.current = waiting();
      (api.interview.current as { history: unknown[] }).history = [
        {
          id: "q0",
          text: "What's the main thing you want more providers for?",
          why: "",
          researchNote: null,
          format: "open",
          options: [],
          checks: [],
          status: "answered",
          answer: "Mainly cost",
          createdAt: "2026-12-08T09:00:00Z",
          answeredAt: "2026-12-08T09:01:00Z",
        },
      ];
      fireEvent.change(reply(), { target: { value: "x" } });
      expect(await screen.findByText("Mainly cost")).toBeTruthy();
      expect(screen.getByText("Who specifically will benefit from this?")).toBeTruthy();
    });
  });

  describe("something broken (chunk 10l)", () => {
    const send = async (words: string) => {
      fireEvent.change(box(), { target: { value: words } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
    };
    const bugReply = {
      decisionId: "d-b",
      reading: "broken",
      bug: { id: "opp-9", code: "OPP-0311", queued: true, path: "/product-hub/bugs/report/opp-9" },
    };

    it("sends the screen, browser, OS and time with every front-door message", async () => {
      api.reply.current = bugReply;
      renderHome();
      await send("the export button does nothing");
      await screen.findByTestId("hub-bug-reply");
      const sent = api.sent[0] as { context: Record<string, string> };
      expect(sent.context.screen).toBe(`${window.location.pathname}${window.location.search}`);
      expect(sent.context.clientTimestamp).toMatch(/^\d{4}-/);
    });

    it("says in one line that it reported a bug, with what it attached, and opens the bug", async () => {
      api.reply.current = bugReply;
      renderHome();
      await send("the export button does nothing");
      const reply = await screen.findByTestId("hub-bug-reply");
      expect(reply.textContent).toContain(
        "That sounds like something broken, so I reported it as a bug: OPP-0311. Bug Hunter is looking into it.",
      );
      expect(within(reply).getByTestId("hub-bug-context").textContent).toContain(
        `page ${window.location.pathname}`,
      );
      expect(within(reply).getByRole("link", { name: "Open the bug" }).getAttribute("href")).toBe(
        "/product-hub/bugs/report/opp-9",
      );
      // No screenshot: the bug-reports service takes words and context only.
      expect(within(reply).queryByText(/screenshot/i)).toBeNull();
      // Never an idea, and no interview.
      expect(api.capture.fn).not.toHaveBeenCalled();
      expect(api.action.fn).not.toHaveBeenCalled();
    });

    it("It's an idea, not a bug: keeps the words as an idea, starts no interview, and says the report stays", async () => {
      api.reply.current = bugReply;
      api.switchReading.fn.mockReturnValue(
        resolved({
          decisionId: "d-b",
          reading: "idea",
          capture: { idea: idea({ title: "Export with filters" }), understood, similar: [] },
          fromBug: { reportKept: true },
        }),
      );
      renderHome();
      await send("the export button does nothing");
      const reply = await screen.findByTestId("hub-bug-reply");
      fireEvent.click(within(reply).getByRole("button", { name: "It's an idea, not a bug" }));
      await waitFor(() =>
        expect(api.switchReading.fn).toHaveBeenCalledWith(
          expect.objectContaining({ decisionId: "d-b", to: "idea" }),
        ),
      );
      const note = await screen.findByTestId("hub-bug-note");
      expect(note.textContent).toContain("Saved as an idea: Export with filters.");
      expect(note.textContent).toContain("The bug report OPP-0311 stays with Bug Hunter");
      // The note is Not started: nobody is interviewed about it.
      expect(api.action.fn).not.toHaveBeenCalled();
    });

    it("Undo logs it, puts the words back in the box, and says the report stays", async () => {
      api.reply.current = bugReply;
      api.undoBug.fn.mockReturnValue(resolved({ decisionId: "d-b", reportKept: true }));
      renderHome();
      await send("the export button does nothing");
      const reply = await screen.findByTestId("hub-bug-reply");
      fireEvent.click(within(reply).getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(api.undoBug.fn).toHaveBeenCalledWith("d-b"));
      await waitFor(() => expect(box().value).toBe("the export button does nothing"));
      expect(screen.queryByTestId("hub-bug-reply")).toBeNull();
      expect(toast.success).toHaveBeenCalledWith(expect.stringContaining("stays with Bug Hunter"));
    });
  });

  // Board G (10 Dec): a fresh Home opens on what waits on you, as the shared cards.
  describe("what needs you, act-first (revamp R2)", () => {
    const held = (n: number, over: Record<string, unknown> = {}) => ({
      id: `q${n}`,
      ideaId: `i${n}`,
      ideaTitle: `Idea ${n}`,
      owner: { userId: 1, name: "Asha Rao" },
      question: {
        text: `Question ${n}?`,
        why: "The case doesn't say yet.",
        researchNote: null,
        format: "choice",
        options: [{ label: `Yes ${n}` }, { label: `No ${n}` }],
      },
      checks: [],
      from: { userId: 1, name: "Asha Rao", note: null },
      sentBack: false,
      chain: ["Asha Rao"],
      passes: 1,
      canPassOn: false,
      sendBackTo: null,
      whyYou: "You know this",
      counts: "all",
      credit: "Answered by you",
      // q1 is the oldest.
      heldSince: `2026-12-0${n}T09:00:00Z`,
      piece: null,
      otherPieces: [],
      related: [],
      ...over,
    });
    const waiting = (n: number) => {
      // Listed newest first, as ally-be might; Home orders them oldest first.
      api.needsYou.current = {
        items: Array.from({ length: n }, (_, i) => held(n - i)),
        secondsPerCard: 30,
        updates: [
          {
            id: "u-1",
            kind: "locked",
            ideaId: "i1",
            questionId: null,
            actorName: null,
            opportunityId: null,
            opportunityCode: null,
            text: "An update, never a card",
            unread: true,
            createdAt: "2026-12-09T09:00:00Z",
          },
        ],
        unread: 1,
      };
      api.needsYouCount.current = n;
    };
    const rowLines = () =>
      within(screen.getByTestId("home-needs"))
        .getAllByTestId("home-need")
        .map(r => r.textContent?.match(/Question \d\?/)?.[0]);

    it("opens act-first: how many things need you, the composer, then the list oldest first", () => {
      waiting(5);
      renderHome();
      const home = screen.getByTestId("product-hub-home");
      expect(screen.getByTestId("home-today").textContent).toBe("5 things need you today.");
      expect(rowLines()).toEqual([
        "Question 1?",
        "Question 2?",
        "Question 3?",
        "Question 4?",
        "Question 5?",
      ]);
      const list = screen.getByTestId("home-needs");
      expect(within(list).queryByRole("link", { name: /See all/ })).toBeNull();
      // Updates are not rows here, and the slim line isn't repeated while the list shows.
      expect(home.textContent).not.toContain("An update, never a card");
      expect(screen.queryByTestId("hub-waiting-line")).toBeNull();
      // The composer sits between the line and the list.
      expect(
        screen.getByTestId("home-today").compareDocumentPosition(box()) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(box().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    const savedNote = {
      id: "n-1",
      title: "Learners skip the debrief",
      body: "Learners skip the debrief",
      source: "person",
      input: "typed",
      authorName: null,
      createdAt: "2026-12-15T09:00:00Z",
      withdrawnAt: null,
    };

    it("12-18: one box, no kind tabs; the Hub reads a note, saved with one line and no chat", async () => {
      waiting(2);
      api.reply.current = { decisionId: "d-note", reading: "note", note: savedNote };
      renderHome();
      expect(screen.queryByRole("radiogroup", { name: "What are you sharing?" })).toBeNull();
      expect(box().placeholder).toBe("Write a note, ask the Hub, or say what's broken");
      // New Opportunity needs words in the box.
      expect(
        (screen.getByRole("button", { name: "New Opportunity" }) as HTMLButtonElement).disabled,
      ).toBe(true);

      fireEvent.change(box(), { target: { value: "Learners skip the debrief" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      const saved = await screen.findByTestId("note-saved");
      expect(saved.textContent).toContain("Saved");
      expect(api.sent).toContainEqual(
        expect.objectContaining({ words: "Learners skip the debrief", kind: "auto" }),
      );
      // The Hub read it, so it can be corrected; no chat, and the box is ready again.
      expect(within(saved).getByRole("button", { name: "This was a question" })).toBeTruthy();
      expect(screen.queryByTestId("understood-card")).toBeNull();
      expect(api.action.fn).not.toHaveBeenCalled();
      expect(box().value).toBe("");
    });

    it("12-18: not sure, the Hub does nothing and asks; a pick sends the same words as that kind", async () => {
      waiting(2);
      api.reply.current = {
        decisionId: "d-unsure",
        reading: "unsure",
        confidence: 0.45,
        choices: ["question", "note", "bug"],
      };
      renderHome();
      fireEvent.change(box(), { target: { value: "Learners skip the debrief" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      const chooser = await screen.findByTestId("kind-chooser");
      expect(
        within(chooser)
          .getAllByRole("button")
          .map(b => b.textContent),
      ).toEqual(["Ask the Hub", "Save as a note", "Report a bug"]);
      api.reply.current = { decisionId: "d-note", reading: "note", note: savedNote };
      fireEvent.click(within(chooser).getByRole("button", { name: "Save as a note" }));
      await screen.findByTestId("note-saved");
      expect(api.sent[api.sent.length - 1]).toMatchObject({
        words: "Learners skip the debrief",
        kind: "note",
      });
      expect(screen.queryByTestId("kind-chooser")).toBeNull();
      // A picked note was not read by the Hub: nothing to correct.
      expect(screen.queryByRole("button", { name: "This was a question" })).toBeNull();
    });

    it("answers a recommended answer in one click, sent after the undo window", async () => {
      vi.useFakeTimers();
      try {
        waiting(2);
        const items = (api.needsYou.current as { items: ReturnType<typeof held>[] }).items;
        items[1] = held(1, {
          question: {
            ...items[1].question,
            options: [{ label: "Yes 1", recommended: true }, { label: "No 1" }],
          },
        });
        renderHome();
        // The one-click row comes first.
        expect(rowLines()).toEqual(["Question 1?", "Question 2?"]);
        fireEvent.click(screen.getByRole("button", { name: "Yes 1 · Recommended" }));
        const line = screen.getByTestId("decision-answered");
        expect(within(line).getByRole("button", { name: "Undo" })).toBeTruthy();
        expect(api.heldAnswer.fn).not.toHaveBeenCalled();
        await act(async () => {
          vi.advanceTimersByTime(8000);
        });
        expect(api.heldAnswer.fn).toHaveBeenCalledWith({ questionId: "q1", answer: "Yes 1" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("pressing Enter starts the conversation: the list leaves, the slim line shows", async () => {
      waiting(5);
      api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
      renderHome();
      fireEvent.change(box(), { target: { value: "Trainers want quiz scores" } });
      fireEvent.keyDown(box(), { key: "Enter" });
      await waitFor(() => expect(screen.queryByTestId("home-needs")).toBeNull());
      expect(screen.getByTestId("hub-waiting-line").textContent).toBe(
        "55 waiting on youAnswer now ›",
      );
      expect(screen.queryByTestId("home-today")).toBeNull();
      await screen.findByTestId("understood-card");
    });

    it("counts what waits only in Decisions, one row per tag, as Decisions counts it (12-22)", () => {
      api.needsYou.current = { items: [], secondsPerCard: 30, updates: [], unread: 0 };
      generatorApi.candidates.current = {
        candidates: [{ id: "c1" }, { id: "c2" }],
        declineReasons: [],
      };
      const q = {
        draftId: "d1",
        draftTitle: "Telemetry",
        summary: "",
        proposedAnswers: [],
        why: null,
        since: "2026-12-18T10:52:00Z",
      };
      // Two questions on one draft are one card.
      generatorApi.questions.current = [
        { ...q, questionId: "q1", text: "One?" },
        { ...q, questionId: "q2", text: "Two?" },
      ];
      renderHome();
      expect(screen.getByTestId("home-today").textContent).toBe("3 things need you today.");
      const groups = screen.getAllByTestId("home-decision-group");
      expect(groups.map(g => g.textContent)).toEqual([
        "Opportunity draft1 Opportunity draft waits on youOpen",
        "Idea2 ideas from the Hub agentOpen",
      ]);
      expect(within(groups[1]).getByRole("link", { name: "Open" }).getAttribute("href")).toBe(
        "/product-hub/needs-you?tag=Idea",
      );
    });

    it("nothing waiting: says so, with the composer and no list", () => {
      api.needsYou.current = { items: [], secondsPerCard: 30, updates: [], unread: 0 };
      renderHome();
      expect(screen.getByTestId("home-today").textContent).toBe("Nothing needs you today.");
      expect(screen.queryByTestId("home-needs")).toBeNull();
      expect(screen.queryByTestId("hub-waiting-line")).toBeNull();
      expect(box()).toBeTruthy();
    });

    it("a restored conversation stays a conversation, with the slim line", () => {
      waiting(2);
      window.sessionStorage.setItem(
        "product-hub-home-thread",
        JSON.stringify({
          userId: null,
          turns: [
            {
              words: "Earlier",
              source: "typed",
              result: { decisionId: "d-0", reading: "question", answer: null },
            },
          ],
        }),
      );
      renderHome();
      expect(screen.queryByTestId("home-needs")).toBeNull();
      expect(screen.getByTestId("hub-waiting-line")).toBeTruthy();
    });

    it("Home in the panel brings the list back on a fresh Home", async () => {
      waiting(5);
      api.capture.fn.mockReturnValue(resolved({ idea: idea(), understood, similar: [] }));
      const NewIdea: React.FC = () => {
        const navigate = useNavigate();
        return (
          <button
            type="button"
            onClick={() => navigate("/product-hub", { state: { freshHome: Date.now() } })}
          >
            New idea
          </button>
        );
      };
      render(
        <MemoryRouter initialEntries={["/product-hub"]}>
          <NewIdea />
          <Routes>
            <Route path="/product-hub" element={<HubHome />} />
          </Routes>
        </MemoryRouter>,
      );
      fireEvent.change(box(), { target: { value: "Trainers want quiz scores" } });
      fireEvent.keyDown(box(), { key: "Enter" });
      await screen.findByTestId("understood-card");
      expect(screen.queryByTestId("home-needs")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "New idea" }));
      await waitFor(() => expect(screen.getByTestId("home-needs")).toBeTruthy());
      expect(rowLines()).toHaveLength(5);
      expect(screen.queryByTestId("hub-waiting-line")).toBeNull();
      expect(screen.queryByTestId("understood-card")).toBeNull();
    });
  });
});

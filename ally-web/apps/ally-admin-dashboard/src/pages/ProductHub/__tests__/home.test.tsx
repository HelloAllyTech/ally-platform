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
vi.mock("@api/productHubNotes", () => ({
  useGetHubNotesFeedInfiniteQuery: () => ({
    data: { pages: [{ items: [], people: [], next: null }] },
    isLoading: false,
    isError: false,
    hasNextPage: false,
    fetchNextPage: vi.fn(),
    isFetchingNextPage: false,
  }),
  useWithdrawHubNoteMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubPieces", () => ({
  useGetHubPieceSummariesQuery: () => ({ data: api.summaries }),
}));
// The shared mic: a button that "hears" fixed words, and records the transport it was given.
const mic = vi.hoisted(() => ({ transport: null as unknown }));
vi.mock("@pages/ProductHub/dictation/DictationButton", () => ({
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

  // 12-22 (owner): outside an interview the box only records a rough note for the shared feed.
  it("posts what is typed as a note, nothing else, and empties the box", async () => {
    api.reply.current = { decisionId: "d-1", reading: "note" };
    renderHome();
    fireEvent.change(box(), { target: { value: "customers keep asking for dark mode" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.sent).toHaveLength(1));
    expect(api.sent[0]).toMatchObject({
      words: "customers keep asking for dark mode",
      kind: "note",
    });
    await waitFor(() => expect(box().value).toBe(""));
    expect(screen.queryByTestId("new-opportunity")).toBeNull();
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

    // Board F §5: the hint under the reply box shows the first two times, then the placeholder
    // carries it. "Start a new idea instead" changes what Send does, so it is not a hint: it stays.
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
  });
});

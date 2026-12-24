import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    view: { current: undefined as unknown },
    polling: { current: 0 as number | undefined },
    skipUnfocused: { current: undefined as boolean | undefined },
    start: mutation(),
    answer: mutation(),
    notSure: mutation(),
    skip: mutation(),
    takeBack: mutation(),
    people: { current: [] as unknown[] },
    heldAnswer: mutation(),
    heldNotSure: mutation(),
    pass: mutation(),
    action: mutation(),
    pieces: { current: undefined as unknown },
    opportunity: { current: undefined as unknown },
  };
});
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: () => ({ data: api.opportunity.current }),
  useGetHubLeaderOptionsQuery: () => ({
    data: {
      people: [
        { userId: 5, name: "Shubham", suggested: true, why: "wrote the doc", current: false },
        { userId: 6, name: "Priya", suggested: false, why: null, current: false },
      ],
    },
    isLoading: false,
  }),
  useChooseHubLeaderMutation: () => [vi.fn(), { isLoading: false }],
}));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: (
    _id: string,
    opts: { pollingInterval?: number; skipPollingIfUnfocused?: boolean },
  ) => {
    api.polling.current = opts?.pollingInterval;
    api.skipUnfocused.current = opts?.skipPollingIfUnfocused;
    return { data: api.view.current, isLoading: false };
  },
  useStartHubInterviewMutation: api.start.hook,
  useAnswerHubQuestionMutation: api.answer.hook,
  useNotSureHubQuestionMutation: api.notSure.hook,
  useSkipHubQuestionMutation: api.skip.hook,
  useTakeBackHubQuestionMutation: api.takeBack.hook,
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: api.heldAnswer.hook,
  useNotSureHeldQuestionMutation: api.heldNotSure.hook,
  usePassHubQuestionMutation: api.pass.hook,
  useSendBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubPassPeopleQuery: () => ({
    data: { people: api.people.current },
    isLoading: false,
  }),
}));
vi.mock("@api/productHubIdeas", () => ({
  useHubIdeaActionMutation: api.action.hook,
  useHubDictateMutation: () => [vi.fn(), { isLoading: false }],
  useStartHubIdeaFromChatMutation: () => [vi.fn(), { isLoading: false }],
  useLinkHubIdeaMutation: () => [vi.fn(), { isLoading: false }],
}));
// Chunk 10f: sendFromComposer also reaches the front door when no question waits.
const agent = vi.hoisted(() => ({
  on: false,
  turn: vi.fn(),
  undo: vi.fn(),
  turns: [] as unknown[],
}));
vi.mock("@api/productHubFrontDoor", () => ({
  useSendHubComposerMutation: () => [vi.fn(), { isLoading: false }],
  // Chunk 10f: the composer agent (the Hub setting).
  useGetHubComposerAgentQuery: () => ({ data: { on: agent.on } }),
  useSendHubComposerTurnMutation: () => [agent.turn, { isLoading: false }],
  useGetHubComposerTurnsQuery: (_id: string, o?: { skip?: boolean }) => ({
    data: o?.skip ? undefined : { turns: agent.turns },
  }),
  useUndoHubComposerActionMutation: () => [agent.undo, { isLoading: false }],
}));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({ DictationButton: () => null }));
vi.mock("@api/productHubPieces", () => ({
  useGetHubIdeaPiecesQuery: () => ({ data: api.pieces.current }),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
// Who is reading the page (the signed-in user's id; null when nobody is signed in).
const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Gopi", initials: "G", userId: signedIn.userId }),
}));

const { IdeaInterview, InterviewComposer } = await import("../home/IdeaInterview");
const { CaseProgress, CaseSoFar } = await import("../home/CaseSoFar");

const ok = () => ({ unwrap: () => Promise.resolve({}) });

const card = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  text: "When did a counsellor last lose time on notes?",
  why: "The case doesn't yet say who this affects.",
  researchNote: null,
  format: "open",
  options: [],
  checks: [{ key: "who_it_affects", label: "Who it affects" }],
  status: "asked",
  answer: null,
  createdAt: "2026-12-08T00:00:00Z",
  answeredAt: null,
  ...over,
});

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Opportunity case", state: "open", checks: 8, met: 2 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: card(),
  history: [],
  research: [],
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  agent.on = false;
  agent.turns = [];
  signedIn.userId = null;
  api.people.current = [
    { userId: 7, name: "Priya", tags: ["Clinical"], suggested: true, counts: "none" },
  ];
  for (const m of [
    api.start,
    api.answer,
    api.notSure,
    api.skip,
    api.heldAnswer,
    api.heldNotSure,
    api.pass,
    api.takeBack,
    api.action,
  ])
    m.fn.mockReturnValue(ok());
});

describe("IdeaInterview", () => {
  it("asks nothing until started, and says in the chat that a reply starts it (no buttons)", () => {
    api.view.current = view({ waitingFor: "start", ideaState: "not_started", current: null });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.queryByTestId("product-hub-question")).toBeNull();
    expect(screen.getByTestId("idea-not-started").textContent).toMatch(
      /Nobody has looked into this yet/,
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("reads as one conversation: the idea, what was looked up, then each question in order", () => {
    api.view.current = view({
      research: [
        {
          criterionKey: "why_now",
          check: "Why it matters now",
          text: "41 export attempts in November",
          sourceLabel: "analytics",
          sourceRef: null,
          outcome: "answered",
        },
        {
          criterionKey: "pain",
          check: "The pain",
          text: "a guess",
          sourceLabel: "wiki",
          sourceRef: null,
          outcome: "partly",
        },
      ],
      history: [
        card({
          id: "q5",
          text: "Second asked",
          status: "skipped",
          createdAt: "2026-12-08T02:00:00Z",
        }),
        card({
          id: "q4",
          text: "First asked",
          status: "answered",
          answer: "Programme managers",
          createdAt: "2026-12-08T01:00:00Z",
        }),
      ],
    });
    const idea = {
      id: "i1",
      words: "Trainers screenshot the results page",
      createdAt: "2026-12-08T00:00:00Z",
    } as never;
    render(<IdeaInterview ideaId="i1" idea={idea} />);
    const text = screen.getByTestId("product-hub-interview").textContent ?? "";
    const order = [
      "Trainers screenshot",
      "41 export attempts",
      "First asked",
      "Programme managers",
      "Second asked",
      "Skipped",
      "When did a counsellor",
    ].map(t => text.indexOf(t));
    expect(order.every(i => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).not.toMatch(/a guess/);
  });

  it("shows the question as the latest message, with why, and the composer answers it", async () => {
    api.view.current = view();
    render(
      <MemoryRouter>
        <IdeaInterview ideaId="i1" />
        <InterviewComposer ideaId="i1" />
      </MemoryRouter>,
    );
    const question = screen.getByTestId("product-hub-question");
    expect(within(question).getByText(/When did a counsellor/)).toBeTruthy();
    expect(within(question).getByText(/doesn't yet say who/)).toBeTruthy();
    expect(within(question).getByText("who it affects")).toBeTruthy();
    // Board A: the shared card has its own "Something else" box; the composer still answers too.
    expect(within(question).getByLabelText("In your own words")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Something else…" })).toBeNull();
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.placeholder).toBe("Reply in your own words…");
    // The card's own Send and the composer's: the composer's is the last.
    const send = screen.getAllByRole("button", { name: "Send" }).at(-1) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(box, { target: { value: " Last week " } });
    fireEvent.click(send);
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Last week",
      }),
    );
    await waitFor(() => expect(box.value).toBe(""));
  });

  it("keeps the words in the composer when the answer fails", async () => {
    api.view.current = view();
    api.answer.fn.mockReturnValue({ unwrap: () => Promise.reject({ data: { message: "Nope" } }) });
    render(<InterviewComposer ideaId="i1" />);
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Last week" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Nope"));
    expect(box.value).toBe("Last week");
  });

  it.each([
    [{ working: true, current: null }, /looking into it/],
    [
      {
        current: null,
        passed: [
          {
            ...card({ id: "q9", status: "passed" }),
            holder: { userId: 7, name: "Priya" },
            heldSince: null,
            sentBack: false,
          },
        ],
      },
      /the open question is with Priya/,
    ],
    [
      { piece: { id: "p1", name: "Opportunity case", state: "locked", checks: 8, met: 8 } },
      /this part is complete/,
    ],
  ])("turns the composer off with a reason when nothing waits (%#)", (over, reason) => {
    api.view.current = view(over);
    render(<InterviewComposer ideaId="i1" />);
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText(reason)).toBeTruthy();
  });

  describe("the composer agent (chunk 10f, Hub setting on)", () => {
    const turn = (over: Record<string, unknown> = {}) => ({
      id: "t1",
      ideaId: "i1",
      words: "Trainers. Also, we need dark mode.",
      mode: "agent",
      reply: "Saved your answer, and started 'Dark mode' as its own idea.",
      actions: [
        {
          kind: "answer",
          status: "done",
          ideaId: null,
          title: null,
          undoable: false,
          undone: false,
        },
        {
          kind: "new_idea",
          status: "done",
          ideaId: "i2",
          title: "Dark mode",
          undoable: true,
          undone: false,
        },
      ],
      createdAt: "2026-12-09T10:00:00Z",
      ...over,
    });

    it("sends every message to the agent, and keeps the box open with nothing waiting", async () => {
      agent.on = true;
      agent.turn.mockReturnValue(ok({ turn: turn(), captures: [] }));
      api.view.current = view({ working: true, current: null });
      render(<InterviewComposer ideaId="i1" />);
      const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
      expect(box.disabled).toBe(false);
      expect(screen.getByText(/Nothing is waiting on you/)).toBeTruthy();
      fireEvent.change(box, { target: { value: "no, it's for supervisors" } });
      fireEvent.click(screen.getByRole("button", { name: "Send" }));
      await waitFor(() =>
        expect(agent.turn).toHaveBeenCalledWith({
          words: "no, it's for supervisors",
          source: "typed",
          ideaId: "i1",
          questionId: undefined,
        }),
      );
      expect(api.answer.fn).not.toHaveBeenCalled();
      await waitFor(() => expect(box.value).toBe(""));
    });

    it("shows the one line it said, a link to the idea it started, and a quiet Undo", async () => {
      agent.on = true;
      agent.turns = [turn()];
      agent.undo.mockReturnValue(ok({ turn: turn() }));
      api.view.current = view();
      render(
        <MemoryRouter>
          <IdeaInterview ideaId="i1" />
        </MemoryRouter>,
      );
      const line = screen.getByTestId("product-hub-agent-reply");
      expect(within(line).getByText(/started 'Dark mode' as its own idea/)).toBeTruthy();
      expect(within(line).getByRole("link", { name: "Open 'Dark mode'" })).toBeTruthy();
      fireEvent.click(within(line).getByRole("button", { name: "Undo" }));
      await waitFor(() => expect(agent.undo).toHaveBeenCalledWith({ turnId: "t1", index: 1 }));
    });

    it("a plain answer adds no line: the answer shows under its question", () => {
      agent.on = true;
      agent.turns = [
        turn({
          reply: "",
          actions: [
            {
              kind: "answer",
              status: "done",
              ideaId: null,
              title: null,
              undoable: false,
              undone: false,
            },
          ],
        }),
      ];
      api.view.current = view();
      render(
        <MemoryRouter>
          <IdeaInterview ideaId="i1" />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("product-hub-agent-reply")).toBeNull();
    });

    it("with the setting off, nothing from the agent shows and the rule applies", () => {
      agent.turns = [turn()];
      api.view.current = view({ working: true, current: null });
      render(
        <MemoryRouter>
          <IdeaInterview ideaId="i1" />
          <InterviewComposer ideaId="i1" />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("product-hub-agent-reply")).toBeNull();
      expect(
        (screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement).disabled,
      ).toBe(true);
    });
  });

  it("says who it waits for, in the chat, when the open question is passed", () => {
    api.view.current = view({
      current: null,
      passed: [
        {
          ...card({ id: "q9", status: "passed" }),
          holder: { userId: 7, name: "Priya" },
          heldSince: null,
          sentBack: false,
        },
      ],
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText(/Waiting for Priya to answer/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
  });

  it("a quick pick inside the message is a whole answer", async () => {
    api.view.current = view({
      current: card({
        format: "pick_one",
        options: [{ label: "Daily", consequence: "Then it's a habit" }],
      }),
    });
    render(<IdeaInterview ideaId="i1" />);
    const question = screen.getByTestId("product-hub-question");
    expect(within(question).getByText("Then it's a habit")).toBeTruthy();
    // Board A: the quick pick is an option row; the only one is picked as the best guess.
    fireEvent.click(within(question).getByRole("radio", { name: /Daily/ }));
    fireEvent.click(within(question).getByRole("button", { name: "Confirm 1 answer" }));
    await waitFor(() =>
      expect(api.answer.fn).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Daily",
        via: "option",
      }),
    );
  });

  it("shows what research found on a confirm card", () => {
    api.view.current = view({ current: card({ researchNote: "Only counsellors use notes." }) });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText("Only counsellors use notes.")).toBeTruthy();
  });

  it("Not sure sends what's in the box as its note; Skip sends nothing else", async () => {
    api.view.current = view();
    render(<IdeaInterview ideaId="i1" />);
    fireEvent.change(screen.getByLabelText("In your own words"), {
      target: { value: "Ask the clinic" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    await waitFor(() =>
      expect(api.notSure.fn).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        note: "Ask the clinic",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() =>
      expect(api.skip.fn).toHaveBeenCalledWith({ ideaId: "i1", questionId: "q1" }),
    );
  });

  it("says it is working and polls while a pass runs", () => {
    api.view.current = view({ working: true, current: null });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByTestId("research-live").textContent).toMatch(/Researching your idea/);
    expect(api.polling.current).toBe(1500);
    // Prod E2E 12-11: a tab loaded in the background never polled again; the fast poll keeps going.
    expect(api.skipUnfocused.current).toBe(false);
  });

  // Audit 12-10 #1: a pass finishing may start the next piece's a moment later. The page keeps
  // looking (and says so) instead of "No question right now" and a Start again that fails.
  it("keeps looking for a while after a pass finishes, then says what it found", () => {
    vi.useFakeTimers();
    try {
      api.view.current = view({ working: true, current: null });
      const { rerender } = render(<IdeaInterview ideaId="i1" />);
      api.view.current = view({
        working: false,
        current: null,
        lastRun: { pass: "deep", status: "finished", error: null, outcome: null, finishedAt: null },
      });
      rerender(<IdeaInterview ideaId="i1" />);
      expect(screen.getByTestId("research-live").textContent).toMatch(/Researching your idea/);
      expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
      expect(api.polling.current).toBe(4000);
      act(() => {
        vi.advanceTimersByTime(15_000);
      });
      expect(screen.getByRole("button", { name: "Start again" })).toBeTruthy();
      expect(api.polling.current).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  // #2: a card out with a teammate: their answer starts a pass in the background.
  it("checks back now and then while what's left waits on someone else", () => {
    api.view.current = view({
      current: null,
      passed: [
        {
          ...card({ id: "q9", status: "passed" }),
          holder: { userId: 7, name: "Priya" },
          heldSince: null,
          sentBack: false,
        },
      ],
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(api.polling.current).toBe(45_000);
    // The slow watch still pauses in a hidden tab (it reads again on focus).
    expect(api.skipUnfocused.current).toBe(true);
  });

  it("offers Start again after a failed pass", async () => {
    api.view.current = view({
      current: null,
      lastRun: { pass: "deep", status: "failed", error: "x", outcome: null, finishedAt: null },
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByText(/stopped before/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start again" }));
    await waitFor(() => expect(api.start.fn).toHaveBeenCalledWith("i1"));
  });

  it("gives a failed pass a reason from its recorded error (audit #15)", () => {
    api.view.current = view({
      current: null,
      lastRun: {
        pass: "deep",
        status: "failed",
        error: "request to ally-ai failed: getaddrinfo ENOTFOUND",
        outcome: null,
        finishedAt: null,
      },
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByTestId("stop-reason").textContent).toMatch(/research service didn't answer/);
  });

  it("never asks for a type an idea already has (audit #5)", () => {
    const idea = (type: unknown) =>
      ({ id: "i1", title: "Quarterly report", type, area: null, state: "in_interview" }) as never;
    api.view.current = view({ waitingFor: "type", current: null, ideaState: "in_interview" });
    // No type: a reply works it out (chunk 10f).
    const { unmount } = render(<IdeaInterview ideaId="i1" idea={idea(null)} />);
    expect(screen.getByTestId("idea-not-started").textContent).toMatch(/what kind of idea/);
    unmount();
    // A type but no pieces: say what's actually missing.
    render(
      <IdeaInterview
        ideaId="i1"
        idea={idea({ id: "t1", key: "improvement", name: "Improvement" })}
      />,
    );
    const line = screen.getByTestId("idea-not-started").textContent;
    expect(line).toMatch(/set as Improvement, but its pieces aren't set up yet/);
    expect(line).not.toMatch(/what kind of idea/);
  });

  it("asks nothing once the case is locked", () => {
    api.view.current = view({
      piece: { id: "p1", name: "Opportunity case", state: "locked", checks: 8, met: 8 },
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.queryByTestId("product-hub-question")).toBeNull();
    expect(screen.getByText(/is complete/)).toBeTruthy();
  });

  describe("passing (chunk 07)", () => {
    it("offers Pass to… on the card, up front when it was asked before", async () => {
      api.view.current = view({ current: { ...card(), passFirst: true } });
      render(<IdeaInterview ideaId="i1" />);
      expect(screen.getByText(/asked before/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Pass to…" }));
      const pass = screen.getByTestId("product-hub-pass");
      // The suggested person is Recommended and already picked.
      expect(within(pass).getByRole("radio", { name: /Priya/ }).getAttribute("aria-checked")).toBe(
        "true",
      );
      fireEvent.click(within(pass).getByRole("button", { name: /^Pass to Priya/ }));
      await waitFor(() =>
        expect(api.pass.fn).toHaveBeenCalledWith(
          expect.objectContaining({ questionId: "q1", toUserId: 7 }),
        ),
      );
    });

    it("lists cards out with someone, and lets the owner answer one sent back", async () => {
      api.view.current = view({
        current: null,
        passed: [
          {
            ...card({ id: "q2", text: "Out question", status: "passed" }),
            holder: { userId: 7, name: "Priya" },
            heldSince: new Date().toISOString(),
            sentBack: false,
          },
          {
            ...card({ id: "q3", text: "Back question", status: "passed" }),
            holder: { userId: 1, name: "Me" },
            heldSince: null,
            sentBack: true,
          },
        ],
      });
      render(<IdeaInterview ideaId="i1" />);
      expect(screen.getByTestId("product-hub-passed").textContent).toMatch(
        /Out question.*Passed to Priya · waiting just now/,
      );
      const back = screen.getByTestId("product-hub-sent-back");
      expect(back.textContent).toMatch(/Back question/);
      fireEvent.change(within(back).getByRole("textbox"), {
        target: { value: "About 20 minutes" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Answer it" }));
      await waitFor(() =>
        expect(api.heldAnswer.fn).toHaveBeenCalledWith({
          questionId: "q3",
          answer: "About 20 minutes",
        }),
      );
    });

    it("shows checks asked twice with a way to pass each, and who answered earlier cards", () => {
      api.view.current = view({
        current: null,
        stuck: [{ key: "cost", label: "Cost", questionId: "q9", text: "What would it cost?" }],
        history: [
          card({
            id: "q4",
            status: "answered",
            answer: "Weekly",
            answeredBy: { userId: 7, name: "Priya" },
          }),
        ],
      });
      render(<IdeaInterview ideaId="i1" />);
      expect(screen.getByTestId("product-hub-stuck").textContent).toMatch(/What would it cost/);
      expect(screen.getByRole("button", { name: "Pass to…" })).toBeTruthy();
      expect(screen.getByText("Priya answered")).toBeTruthy();
      expect(screen.getByText("Weekly")).toBeTruthy();
    });

    describe("Ask me again (chunk 10m; was Answer it myself)", () => {
      const stuckView = () =>
        view({
          current: null,
          stuck: [
            {
              key: "two_sources",
              label: "Backed by evidence, or a plan to gather it",
              questionId: "q9",
              text: "Where else have you seen this?",
            },
          ],
        });

      it("takes a stuck check back next to Pass to…, and says its question comes in the chat", async () => {
        api.view.current = stuckView();
        render(<IdeaInterview ideaId="i1" />);
        const stuck = screen.getByTestId("product-hub-stuck");
        expect(stuck.textContent).toMatch(/Have it ask you again/);
        expect(within(stuck).getByRole("button", { name: "Pass to…" })).toBeTruthy();
        fireEvent.click(within(stuck).getByRole("button", { name: "Ask me again" }));
        await waitFor(() =>
          expect(api.takeBack.fn).toHaveBeenCalledWith({
            ideaId: "i1",
            questionId: "q9",
            criterionKey: "two_sources",
          }),
        );
        await waitFor(() =>
          expect(toast.success).toHaveBeenCalledWith(
            "It's back with you. Its next question will come up in the chat.",
          ),
        );
      });

      it("offers it in Pass to… when nobody else can see the Hub", async () => {
        api.people.current = [];
        api.view.current = stuckView();
        render(<IdeaInterview ideaId="i1" />);
        fireEvent.click(screen.getByRole("button", { name: "Pass to…" }));
        const panel = screen.getByTestId("product-hub-pass");
        expect(panel.textContent).toMatch(/Nobody else can see the Product Hub yet/);
        fireEvent.click(within(panel).getByRole("button", { name: "Ask me again" }));
        await waitFor(() =>
          expect(api.takeBack.fn).toHaveBeenCalledWith({
            ideaId: "i1",
            questionId: "q9",
            criterionKey: "two_sources",
          }),
        );
      });

      it("each stuck check is the shared card: what it settles, its question, Ask me again · Pass to…", () => {
        api.view.current = view({
          current: null,
          stuck: [
            { key: "cost", label: "Cost", questionId: "q8", text: "What would it cost?" },
            {
              key: "two_sources",
              label: "Backed by evidence, or a plan to gather it",
              questionId: "q9",
              text: "Where else have you seen this?",
            },
          ],
        });
        render(<IdeaInterview ideaId="i1" />);
        const stuck = screen.getByTestId("product-hub-stuck");
        // Owner, 12-11: it waits on the owner, not on "someone who knows".
        expect(
          within(stuck).getByRole("heading", { name: "Still open after two tries" }),
        ).toBeTruthy();
        expect(stuck.textContent).not.toMatch(/Waiting on someone who knows/);
        const rows = within(stuck).getAllByTestId("product-hub-stuck-row");
        expect(rows).toHaveLength(2);
        expect(rows[0].textContent).toMatch(/Asked twice · settles Cost/);
        expect(rows[0].textContent).toMatch(/What would it cost\?/);
        rows.forEach(row => {
          expect(within(row).getByTestId("decision-kind").textContent).toBe("Question");
          expect(within(row).getByRole("button", { name: "Ask me again" })).toBeTruthy();
          expect(within(row).getByRole("button", { name: "Pass to…" })).toBeTruthy();
        });
      });

      it("keeps Pass to… as it was when someone else can take it", () => {
        api.view.current = stuckView();
        render(<IdeaInterview ideaId="i1" />);
        fireEvent.click(screen.getByRole("button", { name: "Pass to…" }));
        const panel = screen.getByTestId("product-hub-pass");
        expect(within(panel).getByText("Priya")).toBeTruthy();
        expect(within(panel).queryByRole("button", { name: "Ask me again" })).toBeNull();
      });

      it("says why when the check can't be taken back", async () => {
        api.takeBack.fn.mockReturnValue({
          unwrap: () =>
            Promise.reject({
              data: {
                message: "That check isn't waiting on anyone now. Refresh to see the latest.",
              },
            }),
        });
        api.view.current = stuckView();
        render(<IdeaInterview ideaId="i1" />);
        fireEvent.click(screen.getByRole("button", { name: "Ask me again" }));
        await waitFor(() =>
          expect(toast.error).toHaveBeenCalledWith(
            "That check isn't waiting on anyone now. Refresh to see the latest.",
          ),
        );
      });
    });
  });
});

describe("The case so far", () => {
  const crit = (key: string, label: string, verdict: string, evidence: unknown[] = []) => ({
    key,
    label,
    check: "",
    required: true,
    evidenceRule: "answer",
    answeredBy: "idea_owner",
    verdict,
    shortfall: verdict === "partly_met" ? "Says who, not how many" : null,
    youAnswer: true,
    evidence,
  });

  it('says it is loading, never "not started", while the interview loads (audit #16)', () => {
    const { unmount } = render(<CaseSoFar ideaId="i1" data={undefined} loading />);
    expect(screen.getByTestId("case-so-far-empty").textContent).toMatch(/Loading its checks/);
    expect(screen.getByTestId("case-so-far-empty").textContent).not.toMatch(
      /once the interview starts/,
    );
    unmount();
    render(<CaseSoFar ideaId="i1" data={undefined} />);
    expect(screen.getByTestId("case-so-far-empty").textContent).toMatch(
      /once the interview starts/,
    );
  });

  it("shows the quiet progress line: n of m settled, and about how many more", () => {
    render(<CaseProgress data={view() as never} />);
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Problem & evidence: 2 of 8 settled · about 6 more questions",
    );
  });

  it("marks each check settled, partly, asking now, with someone, or open", () => {
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        {
          id: "p1",
          state: "open",
          criteria: [
            crit("pain", "The pain", "met", [
              {
                kind: "answer",
                grade: "met",
                quote: "They screenshot the results page every month",
                recordedBy: "person",
                recordedByName: null,
                counts: true,
                withdrawn: null,
              },
            ]),
            crit("who_it_affects", "Who it affects", "missing"),
            crit("size", "How many", "partly_met"),
            crit("cost", "Cost", "missing"),
            crit("scope", "Out of scope", "missing"),
          ],
        },
      ],
    };
    api.view.current = view({
      passed: [
        {
          ...card({ id: "q2", checks: [{ key: "cost", label: "Cost" }], status: "passed" }),
          holder: { userId: 7, name: "Priya" },
          heldSince: null,
          sentBack: false,
        },
      ],
    });
    render(<CaseSoFar ideaId="i1" data={api.view.current as never} />);
    const panel = screen.getByTestId("case-so-far");
    expect(within(panel).getByText(/all 5 are settled/)).toBeTruthy();
    const rows = within(panel)
      .getAllByRole("listitem")
      .map(li => li.textContent);
    expect(rows).toEqual([
      "✓The pain“They screenshot the results page every month” · you",
      "●Who it affectsAsking now",
      "◐How manySays who, not how many",
      "○CostWith Priya",
      "○Out of scope",
    ]);
  });
});

describe("Strategy fit and the PRD (chunk 09)", () => {
  const pieces = [
    {
      id: "p1",
      key: "opportunity_case",
      name: "Opportunity case",
      state: "locked",
      checks: 8,
      met: 8,
      status: "locked",
    },
    {
      id: "p2",
      key: "strategy_fit",
      name: "Strategy fit",
      state: "open",
      checks: 2,
      met: 0,
      status: "now",
    },
    { id: "p3", key: "prd", name: "PRD", state: "open", checks: 5, met: 0, status: "next" },
  ];
  const conflict = (over: Record<string, unknown> = {}) => ({
    id: "c1",
    piece: "Strategy fit",
    check: "Checked against what Ally won't do",
    criterionKey: "wont_do_check",
    statement: "We will not build tools for helpline call routing this year.",
    section: "Won't do",
    reason: "The idea routes calls.",
    status: "open",
    strategyOwner: "Gopi",
    answer: null,
    createdAt: "2026-12-08T02:00:00Z",
    answeredAt: null,
    ...over,
  });
  const strategyView = (over: Record<string, unknown> = {}) =>
    view({
      piece: {
        id: "p2",
        key: "strategy_fit",
        name: "Strategy fit",
        state: "open",
        checks: 2,
        met: 0,
      },
      pieces,
      conflicts: [],
      current: card({
        id: "q9",
        piece: "Strategy fit",
        text: "Which bet does this serve?",
        checks: [{ key: "names_bet", label: "Names a strategy bet" }],
        createdAt: "2026-12-08T03:00:00Z",
      }),
      history: [
        card({
          status: "answered",
          answer: "Counsellors in Pune",
          piece: "Opportunity case",
          createdAt: "2026-12-08T01:00:00Z",
        }),
      ],
      ...over,
    });

  it("names the piece on the progress line, and the piece that comes next", () => {
    render(<CaseProgress data={strategyView() as never} />);
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Strategy fit: 0 of 2 settled · about 2 more questions, then PRD",
    );
  });

  it("keeps one conversation, with a divider where it moves to the next piece", () => {
    api.view.current = strategyView();
    render(<IdeaInterview ideaId="i1" />);
    const dividers = screen.getAllByRole("separator").map(d => d.textContent);
    expect(dividers).toEqual(["Strategy fit"]);
    expect(screen.getByText("Which bet does this serve?")).toBeTruthy();
  });

  it("shows a conflict as a line to the strategy owner, never an argument", () => {
    api.view.current = strategyView({ conflicts: [conflict()], current: null });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByTestId("product-hub-conflict").textContent).toMatch(
      /^Asked Gopi whether this goes against “We will not build tools for helpline call routing this year\.” · waiting/,
    );
    // Nothing is asked of the owner meanwhile, and there is nothing to start again.
    expect(screen.getByText(/Waiting for Gopi\. Nothing is needed from you/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start again" })).toBeNull();
  });

  describe("when it waits on the reader themself", () => {
    const decision = (over: Record<string, unknown> = {}) => ({
      id: "b1",
      piece: "Strategy fit",
      check: "Names a strategy bet",
      criterionKey: "names_bet",
      status: "open",
      decider: "Gopi",
      deciderUserId: 5,
      decidedBy: null,
      reason: "worth it for funders",
      note: null,
      createdAt: "2026-12-08T03:00:00Z",
      decidedAt: null,
      ...over,
    });
    const showBoth = () =>
      render(
        <MemoryRouter>
          <IdeaInterview ideaId="i1" />
          <InterviewComposer ideaId="i1" />
        </MemoryRouter>,
      );

    it("sends the reader to Needs you for their own decision, never 'nothing is needed from you'", () => {
      signedIn.userId = 5;
      api.view.current = strategyView({ current: null, betDecisions: [decision()] });
      showBoth();
      const line = screen.getByTestId("waits-on-you");
      expect(line.textContent).toBe("This waits on your decision in Needs you.");
      expect(within(line).getByRole("link", { name: "Needs you" }).getAttribute("href")).toBe(
        "/product-hub/needs-you",
      );
      expect(screen.queryByText(/Nothing is needed from you/)).toBeNull();
      expect(screen.queryByText(/waiting for Gopi/i)).toBeNull();
      expect(
        screen.getByText("Nothing to answer here: your decision waits in Needs you."),
      ).toBeTruthy();
    });

    it("names a decision on another piece when the page is on the PRD, never 'No question right now'", () => {
      // 12-11 e2e: Strategy fit waited on the product owner while the page showed the PRD.
      signedIn.userId = 7;
      api.view.current = strategyView({
        current: null,
        piece: { id: "p3", key: "prd", name: "PRD", state: "open", checks: 5, met: 4 },
        betDecisions: [decision()],
      });
      showBoth();
      expect(
        screen.getByText(
          "Strategy fit is waiting for Gopi. Start again to work on what's still open here meanwhile.",
        ),
      ).toBeTruthy();
      expect(screen.queryByText(/No question right now/)).toBeNull();
      // The PRD's own open checks can still be worked on while Strategy fit waits.
      expect(screen.getByRole("button", { name: "Start again" })).toBeTruthy();
    });

    it("sends the reader to Strategy for their own conflict", () => {
      signedIn.userId = 5;
      api.view.current = strategyView({
        current: null,
        conflicts: [conflict({ strategyOwnerUserId: 5 })],
      });
      showBoth();
      const line = screen.getByTestId("waits-on-you");
      expect(line.textContent).toBe("This waits on your answer in Strategy.");
      expect(within(line).getByRole("link", { name: "Strategy" }).getAttribute("href")).toBe(
        "/product-hub/strategy",
      );
      expect(screen.queryByText(/Nothing is needed from you/)).toBeNull();
      expect(
        screen.getByText("Nothing to answer here: your answer waits in Strategy."),
      ).toBeTruthy();
    });

    it("keeps naming someone else as before", () => {
      signedIn.userId = 5;
      api.view.current = strategyView({
        current: null,
        betDecisions: [decision({ decider: "Sandeep", deciderUserId: 1 })],
      });
      showBoth();
      expect(screen.queryByTestId("waits-on-you")).toBeNull();
      expect(
        screen.getByText("Waiting for Sandeep. Nothing is needed from you until they answer."),
      ).toBeTruthy();
      expect(screen.getByText("Nothing to answer: waiting for Sandeep.")).toBeTruthy();
    });
  });

  it("shows the strategy owner's decision when it comes back", () => {
    api.view.current = strategyView({
      conflicts: [conflict({ status: "answered", answer: "Make an exception for this idea" })],
    });
    render(<IdeaInterview ideaId="i1" />);
    expect(screen.getByTestId("product-hub-conflict").textContent).toMatch(
      /Gopi decided: Make an exception for this idea/,
    );
  });

  it("titles the side panel by the piece and marks a held check as with the strategy owner", () => {
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        {
          id: "p2",
          state: "open",
          criteria: [
            {
              key: "names_bet",
              label: "Names a strategy bet",
              check: "",
              required: true,
              evidenceRule: "answer_and_source",
              answeredBy: "idea_owner",
              verdict: "missing",
              shortfall: null,
              youAnswer: true,
              evidence: [],
            },
            {
              key: "wont_do_check",
              label: "Checked against what Ally won't do",
              check: "",
              required: true,
              evidenceRule: "source",
              answeredBy: "expertise",
              verdict: "missing",
              shortfall: null,
              youAnswer: false,
              evidence: [],
            },
          ],
        },
      ],
    };
    const data = strategyView({ conflicts: [conflict()] });
    render(<CaseSoFar ideaId="i1" data={data as never} />);
    const panel = screen.getByTestId("case-so-far");
    expect(within(panel).getByRole("heading").textContent).toBe("Strategy fit so far");
    expect(
      within(panel)
        .getAllByRole("listitem")
        .map(li => li.textContent),
    ).toEqual(["●Names a strategy betAsking now", "○Checked against what Ally won't doWith Gopi"]);
    expect(panel.textContent).toMatch(/Once this locks, PRD is next\./);
  });

  it("an older ally-be without pieces reads as before", () => {
    render(<CaseProgress data={view() as never} />);
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Problem & evidence: 2 of 8 settled · about 6 more questions",
    );
  });
});

describe("the end of the thread", () => {
  const piece = (id: string, name: string, state: string, needed = true) => ({
    id,
    key: id,
    name,
    state,
    needed,
    checks: 4,
    met: state === "locked" ? 4 : 1,
    status: state === "locked" ? "locked" : "next",
  });
  const leader = (over: Record<string, unknown> = {}) => ({
    leader: {
      current: null,
      chosenBy: null,
      chosenAt: null,
      decider: { userId: 1, name: "Asha Rao", reason: "idea_owner" },
      canChoose: true,
      asBackup: false,
      ...over,
    },
  });
  const opportunityView = () =>
    view({
      ideaState: "opportunity",
      current: null,
      piece: { id: "p1", name: "Problem & evidence", state: "locked", checks: 4, met: 4 },
      pieces: [
        piece("p1", "Problem & evidence", "locked"),
        piece("p3", "Requirements & scope", "open", false),
      ],
    });
  const show = () =>
    render(
      <MemoryRouter>
        <IdeaInterview ideaId="i1" opportunityCode="OPP-0995" />
      </MemoryRouter>,
    );

  it("says what is next when one section locks and another is still to come", () => {
    api.view.current = view({
      current: null,
      piece: { id: "p2", name: "Strategy fit", state: "locked", checks: 4, met: 4 },
      pieces: [
        piece("p1", "Problem & evidence", "locked"),
        piece("p2", "Strategy fit", "locked"),
        piece("p3", "Requirements & scope", "open"),
      ],
    });
    show();
    expect(screen.getByText("Strategy fit is complete. Next: Requirements & scope")).toBeTruthy();
    expect(screen.queryByTestId("idea-opportunity-closing")).toBeNull();
  });

  it("ends with the Opportunity: who chooses its leader, and one way through", () => {
    api.view.current = opportunityView();
    api.opportunity.current = leader();
    show();
    const card = screen.getByTestId("idea-opportunity-closing");
    expect(within(card).getAllByText("OPP-0995")[0]).toBeTruthy();
    expect(within(card).getByText("Next: you choose its leader.")).toBeTruthy();
    expect(within(card).getByRole("link", { name: "Open OPP-0995" }).getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-0995",
    );
    // The plain green line is gone.
    expect(screen.queryByText(/is complete/)).toBeNull();
    // Audit row 9: the chooser picks the leader right here, the suggested one Recommended.
    const pick = within(card).getByTestId("closing-leader-card");
    expect(
      within(pick)
        .getByRole("radio", { name: /Shubham/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(within(pick).getByRole("button", { name: "Make Shubham the leader" })).toBeTruthy();
  });

  it("names who chooses when it isn't me, and who leads once chosen", () => {
    api.view.current = opportunityView();
    api.opportunity.current = leader({
      canChoose: false,
      decider: { userId: 2, name: "Dev Shah", reason: "product_owner" },
    });
    const { unmount } = show();
    expect(screen.getByText("Next: Dev Shah chooses its leader.")).toBeTruthy();
    unmount();
    api.opportunity.current = leader({ current: { userId: 4, name: "Meera Iyer" } });
    show();
    expect(screen.getByText("Led by Meera Iyer.")).toBeTruthy();
  });

  it("keeps the interview going for a section someone added to the Opportunity", () => {
    api.view.current = view({
      ideaState: "opportunity",
      piece: { id: "p3", name: "Requirements & scope", state: "open", checks: 4, met: 1 },
      pieces: [
        piece("p1", "Problem & evidence", "locked"),
        piece("p3", "Requirements & scope", "open"),
      ],
    });
    show();
    expect(screen.queryByTestId("idea-opportunity-closing")).toBeNull();
    expect(screen.getByText("When did a counsellor last lose time on notes?")).toBeTruthy();
  });
});

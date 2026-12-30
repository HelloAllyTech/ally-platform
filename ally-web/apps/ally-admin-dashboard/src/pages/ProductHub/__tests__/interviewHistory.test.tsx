import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubComposerTurn } from "@api/productHubFrontDoor";
import type { HubChecksRail, HubQuestionCard } from "@api/productHubInterview";

// Board J (12-11): the interview's history you can follow, and a question asked mid-round.
const api = vi.hoisted(() => ({
  view: { current: undefined as unknown },
  turns: { current: [] as unknown[] },
  agentOn: { current: true },
}));

vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("@api/productHubIdeas", () => ({
  useStartHubIdeaFromChatMutation: () => [vi.fn(), { isLoading: false }],
  useHubIdeaActionMutation: () => [vi.fn(), { isLoading: false }],
  useLinkHubIdeaMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: api.view.current, isLoading: false }),
  useStartHubInterviewMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubRoundMutation: () => [vi.fn(), { isLoading: false }],
  useNotQuiteHubCheckMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSkipHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useTakeBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useRefreshHubIdea: () => vi.fn(),
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubRoadmap", () => ({ useGetHubOpportunityQuery: () => ({}) }));
vi.mock("@api/productHubFrontDoor", () => ({
  useGetHubComposerAgentQuery: () => ({ data: { on: api.agentOn.current } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: { turns: api.turns.current } }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSendHubComposerMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@pages/ProductHub/report-bug/bugReportContext", () => ({
  collectBugReportContext: () => ({}),
}));
vi.mock("../needs-you/PassPanels", () => ({ PassPanel: () => null }));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Asha", initials: "AS", userId: 1 }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { IdeaInterview } = await import("../home/IdeaInterview");
const { outcomeOf, roundNote, roundsOf } = await import("../home/InterviewHistory");

const card = (over: Partial<HubQuestionCard> = {}): HubQuestionCard => ({
  id: "q",
  text: "What is it for?",
  why: "",
  researchNote: null,
  format: "pick_one",
  options: [
    { label: "Spot idle courses early", recommended: true, sources: ["Your idea"] },
    { label: "Show drop-offs" },
  ],
  checks: [{ key: "goal", label: "goal" }],
  status: "answered",
  answer: "Spot idle courses early",
  answerVia: "option",
  createdAt: "2026-12-11T10:00:00Z",
  answeredAt: "2026-12-11T10:05:00Z",
  runId: "r2",
  ...over,
});

const round1 = [
  card({ id: "a1", runId: "r1", createdAt: "2026-12-11T09:00:00Z", text: "Old one?" }),
];
const round2 = [
  card({
    id: "b1",
    checks: [{ key: "why", label: "why it matters" }],
    format: "confirm",
    options: [],
    researchNote: "Spot idle or struggling courses early",
    answer: "Spot idle or struggling courses early",
    answerVia: "confirm",
  }),
  card({ id: "b2", answer: "Show drop-offs", answerVia: "option" }),
  card({
    id: "b3",
    checks: [{ key: "scope", label: "scope" }],
    answer: "Supervisors in the Hindi pilot",
    answerVia: "own_words",
  }),
  card({
    id: "b4",
    checks: [{ key: "measure", label: "how we'd know it worked" }],
    status: "not_sure",
    answer: null,
    answerVia: null,
  }),
  card({
    id: "b5",
    checks: [{ key: "not_for", label: "who it's not for" }],
    status: "skipped",
    answer: null,
    answerVia: null,
  }),
];
const passed = {
  ...card({
    id: "b6",
    status: "passed",
    answer: null,
    answerVia: null,
    checks: [{ key: "who", label: "who it affects" }],
  }),
  holder: { userId: 7, name: "Ankita Lalwani" },
  heldSince: null,
  sentBack: false,
};
const asking = [
  card({
    id: "c1",
    runId: "r3",
    status: "asked",
    answer: null,
    answerVia: null,
    createdAt: "2026-12-11T11:00:00Z",
    text: "Which supervisors need this first?",
  }),
  card({
    id: "c2",
    runId: "r3",
    status: "asked",
    answer: null,
    answerVia: null,
    createdAt: "2026-12-11T11:00:00Z",
    text: "How often do they look?",
  }),
];
const rail: HubChecksRail = {
  settled: 9,
  total: 12,
  toConfirm: 0,
  needYou: 3,
  rows: [
    { key: "why", status: "settled" },
    { key: "goal", status: "settled" },
    { key: "scope", status: "partly" },
  ].map(r => ({
    pieceId: "p1",
    piece: "Opportunity case",
    label: r.key,
    also: null,
    quote: null,
    chips: [],
    canReopen: false,
    ...r,
  })) as HubChecksRail["rows"],
};

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Opportunity case", state: "open", checks: 12, met: 9 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: asking[0],
  batch: asking,
  passed: [passed],
  stuck: [],
  history: [...round1, ...round2],
  research: [],
  checks: rail,
  ...over,
});

const turn = (id: string, at: string, over: Partial<HubComposerTurn> = {}): HubComposerTurn => ({
  id,
  ideaId: "i1",
  words: `Question ${id}?`,
  mode: "agent",
  reply: `Reply ${id}.`,
  actions: [],
  createdAt: at,
  ...over,
});

const renderChat = (props: Partial<React.ComponentProps<typeof IdeaInterview>> = {}) =>
  render(
    <MemoryRouter>
      <IdeaInterview ideaId="i1" {...props} />
    </MemoryRouter>,
  );

beforeEach(() => {
  api.turns.current = [];
  api.agentOn.current = true;
  api.view.current = view();
});

describe("history rows (board J §1–2)", () => {
  it("reads each outcome from what is stored", () => {
    expect(outcomeOf(round2[0])).toEqual({
      kind: "agreed",
      proposal: "Spot idle or struggling courses early",
    });
    expect(outcomeOf(round2[1])).toEqual({
      kind: "changed",
      proposal: "Spot idle courses early",
      chosen: "Show drop-offs",
    });
    expect(outcomeOf(round2[2])).toEqual({ kind: "own", words: "Supervisors in the Hindi pilot" });
    expect(outcomeOf(round2[3]).kind).toBe("notSure");
    expect(outcomeOf(round2[4]).kind).toBe("skipped");
    // An older answer with no way to tell what was proposed keeps today's look.
    expect(outcomeOf(card({ options: [], answerVia: null, answer: "Free words" })).kind).toBe(
      "legacy",
    );
  });

  it("a sent round replays its cards as asked, frozen with the answer picked, then the reply (12-15)", () => {
    renderChat();
    const r2 = screen.getByRole("region", { name: "Round 2" });
    // A long round shows its last three until opened.
    expect(within(r2).getAllByTestId("frozen-question")).toHaveLength(2);
    fireEvent.click(within(r2).getByRole("button", { name: "Show 3 earlier questions" }));
    expect(
      within(r2)
        .getAllByTestId("frozen-answer")
        .map(a => a.dataset.outcome),
    ).toEqual(["agreed", "changed", "own", "notSure", "skipped"]);
    expect(within(r2).getByTestId("history-row-passed").textContent).toMatch(/With Ankita Lalwani/);
    // The same card as when it was asked, with nothing to press: no box, no Confirm, options off.
    for (const card of within(r2).getAllByTestId("frozen-card")) {
      expect(within(card).queryByRole("textbox")).toBeNull();
      const options = within(card).queryAllByRole(/radio|checkbox/);
      expect(within(card).queryAllByRole("button")).toHaveLength(0);
      for (const o of options) expect((o as HTMLButtonElement).disabled).toBe(true);
    }
    // A changed pick shows the option chosen, still picked on the card.
    const changed = within(r2)
      .getAllByTestId("frozen-question")
      .find(q => within(q).getByTestId("frozen-answer").dataset.outcome === "changed")!;
    expect(within(changed).getByTestId("frozen-answer").textContent).toMatch(
      /Chose Show drop-offs/,
    );
    expect(
      within(changed)
        .getByRole("radio", { name: /Show drop-offs/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    // A grouped card shows once, inside its round's replay, not again as a loose bubble.
    expect(screen.getAllByText("Old one?")).toHaveLength(1);
    expect(
      within(screen.getByRole("region", { name: "Round 1" })).getByText("Old one?"),
    ).toBeTruthy();
  });

  it("every sent round replays; the latest ends with the Hub's line; the asked round stays open", () => {
    renderChat();
    const r1 = screen.getByRole("region", { name: "Round 1" });
    expect(within(r1).getByText("Round 1 · 1 answered")).toBeTruthy();
    expect(within(r1).getAllByTestId("frozen-question")).toHaveLength(1);
    expect(within(r1).queryByTestId("history-hub-line")).toBeNull();
    const r2 = screen.getByRole("region", { name: "Round 2" });
    expect(within(r2).getByTestId("history-hub-line").textContent).toBe(
      "HubNoted. Goal and scope updated; 2 checks settled, 3 to go.",
    );
    expect(screen.queryByRole("button", { name: "See" })).toBeNull();
    expect(screen.getByTestId("round-asking").textContent).toBe("Round 3 · asking now");
    expect(screen.getByTestId("round-all")).toBeTruthy();
  });

  it("the Hub line is built from counts only", () => {
    const { sent } = roundsOf([...round1, ...round2], [passed], asking);
    expect(sent.map(r => r.n)).toEqual([1, 2]);
    expect(roundNote(sent[0], rail)).toBe("Noted. 1 check settled, 3 to go.");
    expect(roundNote(sent[0], { ...rail, settled: 12 })).toBe(
      "Noted. 1 check settled, none to go.",
    );
    expect(roundNote(sent[1], { ...rail, rows: [] })).toBe(
      "Noted. Goal and scope updated; 3 to go.",
    );
    expect(roundNote(sent[0], undefined)).toBeNull();
  });

  it("cards without a round (an older ally-be) keep today's bubbles", () => {
    api.view.current = view({
      history: [card({ runId: undefined, text: "Old question?", answer: "Old answer" })],
      passed: [],
      batch: asking.map(a => ({ ...a, runId: undefined })),
    });
    renderChat();
    expect(screen.getByText("Old question?")).toBeTruthy();
    expect(screen.getByText("Old answer")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Round/ })).toBeNull();
  });
});

describe("asked something mid-interview (board J §5)", () => {
  it("the reply goes under the round, above the composer, with Continue", () => {
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z")];
    renderChat();
    const chat = screen.getByTestId("product-hub-interview");
    const aside = screen.getByTestId("asked-mid-round");
    const round = screen.getByTestId("round-all");
    // After the round in the chat, not above it.
    expect(round.compareDocumentPosition(aside) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chat.lastElementChild?.previousElementSibling).toBe(aside);
    expect(within(aside).getByText("Question t1?")).toBeTruthy();
    expect(within(aside).getByText("Reply t1.")).toBeTruthy();
    const go = within(aside).getByTestId("continue-interview");
    expect(go.textContent).toBe(
      "Continue · 2 answers waitingContinue the interview · 2 answers waiting ↑",
    );
  });

  it("Continue focuses the round's first card not ready, else Send, and folds the reply", () => {
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z")];
    renderChat();
    fireEvent.click(screen.getByTestId("continue-interview"));
    // Both cards start on their best guess, so Send round is next.
    expect(document.activeElement?.textContent).toBe("Send 2 answers");
    expect(screen.queryByTestId("asked-mid-round")).toBeNull();
    const line = screen.getByTestId("asked-line");
    expect(line.textContent).toMatch(/You asked: Question t1\?See reply/);
    fireEvent.click(within(line).getByRole("button", { name: "See reply" }));
    expect(within(line).getByText("Reply t1.")).toBeTruthy();
  });

  it("Continue focuses the first card still to answer", () => {
    api.view.current = view({
      batch: [
        asking[0],
        { ...asking[1], options: [], format: "open", noOptionsReason: "Only you know." },
      ],
    });
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z")];
    renderChat();
    fireEvent.click(screen.getByTestId("continue-interview"));
    const cards = screen.getAllByTestId("question-card");
    expect(cards[1].contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.tagName).toBe("TEXTAREA");
  });

  it("another question keeps both replies with one button; an answer takes the button away", () => {
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z"), turn("t2", "2026-12-11T11:06:00Z")];
    const { rerender } = renderChat();
    const aside = screen.getByTestId("asked-mid-round");
    expect(within(aside).getByText("Reply t1.")).toBeTruthy();
    expect(within(aside).getByText("Reply t2.")).toBeTruthy();
    expect(within(aside).getAllByTestId("continue-interview")).toHaveLength(1);
    expect(
      aside.lastElementChild?.querySelector('[data-testid="continue-interview"]'),
    ).not.toBeNull();
    api.turns.current = [
      ...api.turns.current,
      turn("t3", "2026-12-11T11:07:00Z", {
        reply: "",
        actions: [
          {
            kind: "answer",
            status: "done",
            ideaId: "i1",
            title: null,
            undoable: false,
            undone: false,
          },
        ],
      }),
    ];
    rerender(
      <MemoryRouter>
        <IdeaInterview ideaId="i1" />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("continue-interview")).toBeNull();
    expect(screen.getAllByTestId("asked-line")).toHaveLength(2);
  });

  it("a question asked before the round was asked stays where it was", () => {
    api.turns.current = [turn("t0", "2026-12-11T10:30:00Z")];
    renderChat();
    expect(screen.queryByTestId("asked-mid-round")).toBeNull();
    expect(screen.getByText("Reply t0.")).toBeTruthy();
  });

  it("on Home, the reply offers “Continue on <idea> ›”, which opens the idea at its round", () => {
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z")];
    renderChat({ underFirstReply: true, ideaTitle: "Supervisors can't see the Hindi track" });
    const link = screen.getByTestId("continue-on-idea");
    expect(link.textContent).toBe("Continue on Supervisors can't see the Hindi track ›");
    expect(link.getAttribute("href")).toMatch(/\/ideas\/i1#round$/);
    expect(screen.getByText("Round 3 of this idea waits on you · 2 answers")).toBeTruthy();
    expect(screen.queryByTestId("continue-interview")).toBeNull();
  });

  it("the idea page opened from Home at #round goes to the round", async () => {
    window.location.hash = "#round";
    try {
      renderChat();
      await waitFor(() => expect(document.activeElement?.textContent).toBe("Send 2 answers"));
    } finally {
      window.location.hash = "";
    }
  });

  it("with the Hub not reading messages, nothing changes", () => {
    api.agentOn.current = false;
    api.turns.current = [turn("t1", "2026-12-11T11:05:00Z")];
    renderChat();
    expect(screen.queryByTestId("asked-mid-round")).toBeNull();
  });
});

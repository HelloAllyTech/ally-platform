import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Chunk 10f: the idea page's interview is one chat with a composer fixed at the bottom.
const api = vi.hoisted(() => ({
  view: { current: undefined as unknown },
  answer: vi.fn(),
  idea: { current: {} as Record<string, unknown> },
  opportunity: { current: null as unknown },
  startFromChat: vi.fn(),
  action: vi.fn(),
  agentOn: { current: false },
  refresh: vi.fn(),
  accept: vi.fn(),
  sendComposer: vi.fn(),
}));

import { ownerApi } from "./ownerDecisionsMock";

vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  isHubConflict: (e: unknown) => (e as { status?: number } | undefined)?.status === 409,
}));
vi.mock("@api/productHubIdeas", () => ({
  // Audit #24: the idea page links only ideas in my own list.
  useGetHubIdeasQuery: () => ({ data: [] }),
  useGetHubIdeaQuery: () => ({
    data: {
      idea: {
        id: "i1",
        state: "in_interview",
        title: "More model provider options needed",
        words: "More model provider options will help us cut costs.",
        source: "typed",
        type: { id: "t", key: "improvement", name: "Improvement" },
        area: null,
        createdAt: "2026-12-09T10:00:00Z",
        updatedAt: "2026-12-09T10:00:00Z",
        ...api.idea.current,
      },
      links: [],
      similar: [],
      opportunity: api.opportunity.current,
    },
    isLoading: false,
  }),
  useStartHubIdeaFromChatMutation: () => [api.startFromChat, { isLoading: false }],
  useHubIdeaActionMutation: () => [api.action, { isLoading: false }],
  useLinkHubIdeaMutation: () => [vi.fn(), { isLoading: false }],
  useDeleteHubIdeaMutation: () => [vi.fn(), { isLoading: false }],
  useHubDictateMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: api.view.current, isLoading: false }),
  useStartHubInterviewMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubQuestionMutation: () => [api.answer, { isLoading: false }],
  useNotSureHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSkipHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useTakeBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useRefreshHubIdea: () => api.refresh,
  useAcceptHubOpportunityMutation: () => [api.accept, { isLoading: false }],
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubOpportunityQuery: () => ({}),
  useGetHubPrdDocumentQuery: () => ({}),
  useReviewHubPrdSectionMutation: () => [vi.fn(), { isLoading: false }],
}));
// Revamp R9: an Opportunity's chat, reopened (empty here: how it was decided stays shown).
vi.mock("@api/productHubOpportunityChat", () => ({
  useGetHubOpportunityChatQuery: () => ({ data: { code: "OPP", canEdit: true, turns: [] } }),
  hubChatAnswered: () => ({ type: "noop" }),
  useSayHubOpportunityChatMutation: () => [vi.fn(), { isLoading: false }],
}));
// Chunk 10f: sendFromComposer also reaches the front door when no question waits.
vi.mock("@api/productHubFrontDoor", () => ({
  // Chunk 10f: the composer agent (the Hub setting), off unless a test turns it on.
  useGetHubComposerAgentQuery: () => ({ data: { on: api.agentOn.current } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
  useSendHubComposerMutation: () => [api.sendComposer, { isLoading: false }],
  useUndoHubActionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@pages/Roadmap/components/bugReportContext", () => ({
  collectBugReportContext: () => ({}),
}));
vi.mock("@pages/Roadmap/components/DictationButton", () => ({ DictationButton: () => null }));
vi.mock("../ActivityLog", () => ({ IdeaActivity: () => null }));
vi.mock("../needs-you/PassPanels", () => ({ PassPanel: () => null }));
vi.mock("../home/IdeaPieces", () => ({ IdeaPieces: () => null }));
vi.mock("../home/CaseSoFar", () => ({
  CaseProgress: () => null,
  CaseSoFar: () => <aside>Problem &amp; evidence so far</aside>,
}));
vi.mock("../home/IdeaParts", () => ({
  IdeaFacts: () => null,
  IdeaLink: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  IdeaStatusChip: () => <span>In interview</span>,
  SimilarIdeas: () => null,
  useStartIdea: () => ({ start: vi.fn(), starting: false }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { IdeaPage } = await import("../home/IdeaPage");
const { forgetAcceptedOpportunities } = await import("../home/IdeaInterview");

const question = {
  id: "q1",
  text: "Can you name the types of counsellors who'd notice it?",
  why: "",
  researchNote: null,
  format: "pick_one",
  options: [{ label: "Trainers building roleplays" }],
  checks: [{ key: "who", label: "Names the user group it affects" }],
  status: "asked",
  answer: null,
  createdAt: "2026-12-09T10:02:00Z",
  answeredAt: null,
};

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: { id: "p1", name: "Problem & evidence", state: "open", checks: 8, met: 1 },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: question,
  passed: [],
  stuck: [],
  history: [
    {
      ...question,
      id: "q0",
      text: "What's the main thing you want more providers for?",
      options: [],
      status: "answered",
      answer: "Mainly cost, and Indic-language quality.",
      createdAt: "2026-12-09T10:01:00Z",
    },
  ],
  research: [],
  ...over,
});

/** A draft PRD with no version yet. */
const prdDoc = (status: "empty" | "writing") => ({
  status,
  writing: false,
  failed: null,
  version: null,
  versions: [],
  latest: null,
  canEdit: true,
  beingUpdated: [],
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
      <Routes>
        <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  forgetAcceptedOpportunities();
  api.idea.current = {};
  api.opportunity.current = null;
  api.agentOn.current = false;
  ownerApi.draft.current = undefined;
  api.startFromChat.mockReturnValue({
    unwrap: () => Promise.resolve({ idea: {}, pickedType: null }),
  });
  api.action.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  api.answer.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("the idea page's interview is one chat (chunk 10f)", () => {
  it("has no PRD pane until the PRD has something to show, then keeps it and what was typed", () => {
    api.view.current = view();
    ownerApi.draft.current = prdDoc("empty");
    const page = renderPage();
    expect(screen.queryByTestId("idea-draft-pane")).toBeNull();
    expect(screen.getByTestId("idea-prd-coming")).toBeTruthy();
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    box.focus();
    fireEvent.change(box, { target: { value: "Counsellors in" } });

    const again = () =>
      page.rerender(
        <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
          <Routes>
            <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
          </Routes>
        </MemoryRouter>,
      );
    ownerApi.draft.current = prdDoc("writing");
    again();
    expect(screen.getByTestId("idea-draft-pane")).toBeTruthy();
    expect(screen.queryByTestId("idea-prd-coming")).toBeNull();
    // The very same box, still focused, with the words in it.
    expect(screen.getByLabelText("Your reply to the Hub's question")).toBe(box);
    expect(document.activeElement).toBe(box);
    expect(box.value).toBe("Counsellors in");

    ownerApi.draft.current = prdDoc("empty");
    again();
    expect(screen.getByTestId("idea-draft-pane")).toBeTruthy();
  });

  it("shows the waiting question as the latest message, and answers it from the bottom composer", async () => {
    api.view.current = view();
    ownerApi.draft.current = prdDoc("writing");
    renderPage();
    const chat = screen.getByTestId("product-hub-interview");
    // The words sent, the earlier exchange, then the question last in the same thread.
    expect(within(chat).getByText(/help us cut costs/)).toBeTruthy();
    expect(within(chat).getByText("Mainly cost, and Indic-language quality.")).toBeTruthy();
    const messages = within(chat).getByTestId("product-hub-question");
    expect(chat.lastElementChild?.previousElementSibling).toBe(messages);
    expect(
      within(messages).getByRole("radio", { name: /Trainers building roleplays/ }),
    ).toBeTruthy();
    // Board A: the card's only text box is its own "Something else"; the composer is outside
    // the chat, at the bottom.
    expect(within(chat).getAllByRole("textbox")).toHaveLength(1);
    const composer = screen.getByTestId("idea-composer");
    // HP11: the draft PRD sits beside the chat (the case-so-far column is gone), and the chat
    // starts by saying so rather than narrating what was looked up.
    expect(screen.getByTestId("idea-draft-pane")).toBeTruthy();
    expect(screen.queryByText("Problem & evidence so far")).toBeNull();
    expect(within(chat).getByText(/A few things only you can settle/)).toBeTruthy();
    // The conversation scrolls inside itself (a positioned box, so nothing in it escapes to the
    // admin page's scroll); the composer is pinned under it, outside the scroller (12-10).
    const scroll = screen.getByTestId("idea-scroll");
    expect(scroll.className).toMatch(/(^| )relative( |$)/);
    expect(scroll.className).toMatch(/(^| )overflow-y-auto( |$)/);
    expect(scroll.contains(composer)).toBe(false);
    expect(scroll.nextElementSibling).toBe(composer);

    const box = within(composer).getByLabelText("Your reply to the Hub's question");
    fireEvent.change(box, { target: { value: "Counsellors in Hindi and Tamil" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Counsellors in Hindi and Tamil",
      }),
    );
  });

  it("with no question waiting, says why in the chat and turns the composer off", () => {
    api.view.current = view({ current: null, working: true });
    renderPage();
    expect(screen.getByTestId("research-live").textContent).toMatch(/Researching your idea/);
    // HP11: beside the draft, one line and a timer, not a list of what it checked.
    expect(screen.getByTestId("research-live").getAttribute("data-compact")).toBe("true");
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.disabled).toBe(true);
    expect(screen.getByText(/You can reply once it asks the next question/)).toBeTruthy();
    expect(screen.queryByTestId("product-hub-question")).toBeNull();
  });

  it("opens with the header: the full title, what it is, and Details closed", () => {
    api.view.current = view();
    renderPage();
    expect(screen.getByTestId("idea-title").className).not.toMatch(/truncate/);
    // Hub-fixes 12-10: the header says where the note really is.
    expect(screen.getByTestId("idea-meta").textContent).toBe("Idea · Improvement · in interview");
    expect(screen.getByRole("button", { name: /Details/ }).getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(screen.queryByTestId("idea-details")).toBeNull();
  });

  it("a typed reply does what a choice button does: answers the waiting question", async () => {
    api.view.current = view();
    renderPage();
    const box = screen.getByLabelText("Your reply to the Hub's question");
    fireEvent.change(box, { target: { value: "Trainers building roleplays" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(api.answer).toHaveBeenCalledWith({
        ideaId: "i1",
        questionId: "q1",
        answer: "Trainers building roleplays",
      }),
    );
  });
});

describe("every idea opens as its chat, in every state (chunk 10f)", () => {
  it("not started (an old Roadmap import): the words, one Hub message, and a reply starts it", async () => {
    api.idea.current = {
      state: "not_started",
      type: { id: "t", key: "feature", name: "Feature" },
      area: "learner engagement",
      fromOldRoadmap: { code: "OPP-0823" },
    };
    api.view.current = view({
      ideaState: "not_started",
      waitingFor: "start",
      current: null,
      history: [],
    });
    renderPage();
    const chat = screen.getByTestId("product-hub-interview");
    expect(within(chat).getByText(/help us cut costs/)).toBeTruthy();
    expect(within(chat).getByText(/From the old Roadmap · OPP-0823/)).toBeTruthy();
    const hub = within(chat).getByTestId("idea-not-started");
    expect(hub.textContent).toMatch(/came over from the old Roadmap and nobody has looked/);
    expect(hub.textContent).toMatch(/I'd treat it as a Feature for learner engagement/);
    expect(hub.textContent).toMatch(/just say “go”/);
    // No buttons to start it, and no "Pick a type" block.
    expect(screen.queryByRole("button", { name: /Look into it/ })).toBeNull();
    expect(screen.queryByText(/Pick a type/)).toBeNull();
    expect(screen.getByTestId("idea-meta").textContent).toBe(
      "Idea · Feature · from the old Roadmap",
    );
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.placeholder).toBe("Reply to start…");
    expect(box.disabled).toBe(false);
    fireEvent.change(box, { target: { value: "go" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(api.startFromChat).toHaveBeenCalledWith({ id: "i1", words: "go" }));
    expect(api.answer).not.toHaveBeenCalled();
  });

  it("not started with no type: says it will work the type out, and names it once started", async () => {
    api.idea.current = { state: "not_started", type: null };
    api.view.current = view({
      ideaState: "not_started",
      waitingFor: "start",
      current: null,
      history: [],
    });
    api.startFromChat.mockReturnValue({
      unwrap: () => Promise.resolve({ idea: {}, pickedType: "Feature" }),
    });
    const { rerender } = renderPage();
    expect(screen.getByTestId("idea-not-started").textContent).toMatch(
      /work out what kind of idea it is/,
    );
    const box = screen.getByLabelText("Your reply to the Hub's question");
    fireEvent.change(box, { target: { value: "Mostly KHPT trainers" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(api.startFromChat).toHaveBeenCalled());
    api.view.current = view({ working: true, current: null, history: [] });
    rerender(
      <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
        <Routes>
          <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByText(/I've treated it as a Feature/)).toBeTruthy());
  });

  it("waiting on someone: the state is a message, and the composer asks for changes to the draft (HP11)", () => {
    api.agentOn.current = true;
    api.view.current = view({
      current: null,
      passed: [
        {
          ...question,
          id: "q9",
          status: "passed",
          holder: { userId: 7, name: "Priya" },
          heldSince: null,
          sentBack: false,
        },
      ],
    });
    renderPage();
    expect(screen.getByText(/Waiting for Priya to answer/)).toBeTruthy();
    const box = screen.getByLabelText("Your reply to the Hub's question") as HTMLTextAreaElement;
    expect(box.disabled).toBe(false);
    expect(box.placeholder).toBe("Ask for a change in your own words");
  });

  it("closed: the chat is read-only, with the closing line and Reopen", async () => {
    api.idea.current = { state: "closed", updatedAt: "2026-12-09T10:00:00Z" };
    api.view.current = view({
      ideaState: "closed",
      waitingFor: "start",
      current: null,
    });
    renderPage();
    expect(screen.getByTestId("product-hub-interview")).toBeTruthy();
    expect(screen.getByText("You closed this.")).toBeTruthy();
    expect(screen.queryByLabelText("Your reply to the Hub's question")).toBeNull();
    const bar = screen.getByTestId("idea-closed-bar");
    expect(bar.textContent).toMatch(/Closed on 9 Dec\. The chat is read-only\./);
    expect(screen.getByTestId("idea-meta").textContent).toBe("Idea · Improvement · closed");
    fireEvent.click(within(bar).getByRole("button", { name: "Reopen" }));
    await waitFor(() => expect(api.action).toHaveBeenCalledWith({ id: "i1", action: "reopen" }));
  });

  it("closed on the old Roadmap: read-only, and no Reopen", () => {
    api.idea.current = { state: "closed", fromOldRoadmap: { code: "OPP-0100" } };
    api.view.current = view({ ideaState: "closed", waitingFor: "start", current: null });
    renderPage();
    expect(screen.getByTestId("idea-closed-bar").textContent).toMatch(/Closed on the old Roadmap/);
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
  });

  it("already an Opportunity: opens its Opportunity's page, where its chat and PRD are one (12-15)", () => {
    api.idea.current = { state: "opportunity" };
    api.opportunity.current = { code: "OPP-0996" };
    api.view.current = view({
      ideaState: "opportunity",
      current: null,
      piece: { id: "p1", name: "Problem & evidence", state: "locked", checks: 8, met: 8 },
      pieces: [],
    });
    render(
      <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
        <Routes>
          <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
          <Route path="/product-hub/roadmap/:code" element={<p>opportunity page</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("opportunity page")).toBeTruthy();
    expect(screen.queryByTestId("product-hub-interview")).toBeNull();
  });
});

// Owner, 12-10 (prod): "Start again" locked the last piece and made OPP-0999, but the chat stopped
// at "Requirements & scope is complete" until a reload. The page now keeps the status line while
// the pass runs, waits for the Opportunity in plain words, and ends with it once it's read.
describe("the last piece locks and the idea becomes an Opportunity", () => {
  const lockedView = (over: Record<string, unknown> = {}) =>
    view({
      current: null,
      piece: { id: "p3", name: "Requirements & scope", state: "locked", checks: 5, met: 5 },
      pieces: [
        {
          id: "p1",
          key: "a",
          name: "Problem & evidence",
          state: "locked",
          checks: 4,
          met: 4,
          needed: true,
          status: "locked",
        },
        {
          id: "p3",
          key: "c",
          name: "Requirements & scope",
          state: "locked",
          checks: 5,
          met: 5,
          needed: true,
          status: "locked",
        },
      ],
      ...over,
    });

  it("keeps the status line while the pass is still running, even once the piece shows locked", () => {
    api.view.current = lockedView({ working: true });
    renderPage();
    expect(screen.getByTestId("research-live").textContent).toMatch(/Researching your idea/);
    expect(screen.queryByText(/is complete/)).toBeNull();
  });

  it("says it is making it an Opportunity, re-reads the idea, then ends with it once read", () => {
    api.idea.current = { state: "opportunity" };
    api.view.current = lockedView({ ideaState: "opportunity" });
    const { rerender } = renderPage();
    expect(screen.getByTestId("idea-becoming").textContent).toMatch(/Making it an Opportunity…$/);
    expect(
      screen.getByText("Requirements & scope is complete: every required check has evidence."),
    ).toBeTruthy();
    expect(
      screen.getByText("Nothing to answer: this idea is becoming an Opportunity."),
    ).toBeTruthy();
    return waitFor(() => expect(api.refresh).toHaveBeenCalled()).then(() => {
      // The re-read brings the Opportunity: no reload.
      api.opportunity.current = { code: "OPP-0999" };
      rerender(
        <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
          <Routes>
            <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
          </Routes>
        </MemoryRouter>,
      );
      expect(screen.queryByTestId("idea-becoming")).toBeNull();
      const card = screen.getByTestId("idea-opportunity-closing");
      expect(within(card).getByText("OPP-0999")).toBeTruthy();
      expect(within(card).getByRole("link", { name: "Open OPP-0999" }).getAttribute("href")).toBe(
        "/product-hub/roadmap/OPP-0999",
      );
      expect(screen.getByTestId("idea-meta").textContent).toBe(
        "Idea · Improvement · became OPP-0999",
      );
      expect(
        screen.getByPlaceholderText("Ask about this Opportunity, or tell the Hub what changed"),
      ).toBeTruthy();
    });
  });

  it("every needed piece locked but no Opportunity after a few tries: says so plainly", () => {
    vi.useFakeTimers();
    try {
      api.view.current = lockedView();
      renderPage();
      expect(screen.getByTestId("idea-becoming")).toBeTruthy();
      for (let i = 0; i < 5; i++)
        act(() => {
          vi.advanceTimersByTime(4000);
        });
      expect(api.refresh).toHaveBeenCalledTimes(4);
      expect(screen.queryByTestId("idea-becoming")).toBeNull();
      expect(screen.getByTestId("idea-becoming-failed").textContent).toBe(
        "Couldn't open the Opportunity yet. Reload in a moment.",
      );
    } finally {
      vi.useRealTimers();
    }
  });
});

// Chunk 10s: every needed piece is agreed; the idea's owner makes it an Opportunity in the chat.
describe("every section settled: it goes to the product owner, who decides (HP11)", () => {
  const readyView = (over: Record<string, unknown> = {}) =>
    view({
      current: null,
      piece: { id: "p1", name: "Problem & evidence", state: "locked", checks: 4, met: 4 },
      pieces: [
        {
          id: "p1",
          key: "a",
          name: "Problem & evidence",
          state: "locked",
          checks: 4,
          met: 4,
          needed: true,
          status: "locked",
        },
      ],
      opportunityReady: true,
      canAcceptOpportunity: true,
      ...over,
    });
  const round = (over: Record<string, unknown> = {}) => ({
    id: "d1",
    round: 1,
    status: "waiting",
    submittedAt: "2026-12-15T10:00:00Z",
    decidedAt: null,
    decidedBy: null,
    assignee: null,
    assigneeUser: null,
    feedback: null,
    code: null,
    ...over,
  });
  const decision = (
    latest: Record<string, unknown> | null,
    more: Record<string, unknown> = {},
  ) => ({
    ideaId: "i1",
    latest,
    rounds: latest ? [latest] : [],
    canSendAgain: false,
    owners: [{ userId: 1, name: "Sandeep" }],
    ...more,
  });

  beforeEach(() => {
    ownerApi.decision.current = null;
  });

  it("says it is sending, then that it went to the product owner; no Accept for the creator", () => {
    api.view.current = readyView();
    const { rerender } = renderPage();
    expect(screen.getByTestId("owner-sending").textContent).toMatch(
      /Sending it to the product owner/,
    );
    expect(screen.queryByRole("button", { name: "Make it an Opportunity" })).toBeNull();
    ownerApi.decision.current = decision(round());
    rerender(
      <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
        <Routes>
          <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const sent = screen.getByTestId("owner-sent");
    expect(sent.textContent).toMatch(/It's gone to the product owner/);
    expect(sent.textContent).toMatch(/Sandeep will accept it and assign it/);
    expect(sent.textContent).toMatch(/keep refining/);
  });

  it("someone else reads that it is with the product owner", () => {
    api.view.current = readyView({ canAcceptOpportunity: false });
    renderPage();
    expect(screen.getByTestId("idea-ready-waiting").textContent).toBe(
      "Everything this idea needs is agreed. It's with the product owner.",
    );
  });

  it("while it waits, the composer asks for a change to the draft in words", async () => {
    api.view.current = readyView();
    ownerApi.decision.current = decision(round());
    ownerApi.ask.mockReturnValue({ unwrap: () => Promise.resolve({ id: "c1" }) });
    renderPage();
    const box = within(screen.getByTestId("idea-composer")).getByRole(
      "textbox",
    ) as HTMLTextAreaElement;
    expect(box.disabled).toBe(false);
    expect(box.placeholder).toBe("Keep refining while it waits");
    fireEvent.change(box, { target: { value: "Drop requirement 3" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() =>
      expect(ownerApi.ask).toHaveBeenCalledWith({ ideaId: "i1", body: "Drop requirement 3" }),
    );
    expect(api.sendComposer).not.toHaveBeenCalled();
  });

  it("shows each change asked for and the Hub's reply", () => {
    api.view.current = readyView();
    ownerApi.decision.current = decision(round());
    ownerApi.changes.current = {
      changes: [
        {
          id: "c1",
          body: "Drop requirement 3",
          by: { userId: 3, name: "You" },
          mine: true,
          at: "2026-12-15T10:05:00Z",
          status: "applied",
          reply: "Removed it.",
          heading: "Requirements",
        },
      ],
    };
    renderPage();
    expect(screen.getByText("Drop requirement 3")).toBeTruthy();
    expect(screen.getByTestId("draft-change-applied").textContent).toBe(
      "Updated Requirements. Removed it.",
    );
    ownerApi.changes.current = { changes: [] };
  });

  it("sent back: shows the feedback, and once settled again the creator sends it again", async () => {
    api.view.current = readyView();
    const rejected = round({
      status: "rejected",
      decidedBy: { userId: 1, name: "Sandeep" },
      feedback: "Search alone would fix most of this.",
    });
    ownerApi.decision.current = decision(rejected, { canSendAgain: true });
    renderPage();
    const back = screen.getByTestId("owner-rejected");
    expect(back.textContent).toMatch(/Sandeep didn't take this on/);
    expect(back.textContent).toMatch(/Search alone would fix most of this/);
    fireEvent.click(screen.getByRole("button", { name: "Send it again" }));
    await waitFor(() => expect(ownerApi.sendAgain).toHaveBeenCalledWith("i1"));
  });

  it("sent back and closed: Reopen and refine", async () => {
    api.idea.current = { state: "closed" };
    api.view.current = readyView({ ideaState: "closed" });
    ownerApi.decision.current = decision(
      round({
        status: "rejected",
        decidedBy: { userId: 1, name: "Sandeep" },
        feedback: "Narrow it.",
      }),
    );
    renderPage();
    expect(screen.getByTestId("owner-rejected-next").textContent).toMatch(/It's Closed/);
    // The owner sent it back: the chat doesn't also say the creator closed it.
    expect(screen.queryByText("You closed this.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen and refine" }));
    await waitFor(() => expect(api.action).toHaveBeenCalledWith({ id: "i1", action: "reopen" }));
  });

  it("accepted: Opportunity created, with its link and who builds it", () => {
    api.view.current = readyView();
    ownerApi.decision.current = decision(
      round({
        status: "accepted",
        decidedBy: { userId: 1, name: "Sandeep" },
        assignee: "person",
        assigneeUser: { userId: 9, name: "Shubham" },
        code: "OPP-1042",
      }),
    );
    renderPage();
    const done = screen.getByTestId("owner-accepted");
    expect(done.textContent).toMatch(/Opportunity created:\s*OPP-1042/);
    expect(done.textContent).toMatch(/Sandeep accepted it and assigned it to Shubham/);
    expect(screen.getByTestId("owner-accepted-link").getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-1042",
    );
  });
});

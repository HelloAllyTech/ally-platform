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
  api.startFromChat.mockReturnValue({
    unwrap: () => Promise.resolve({ idea: {}, pickedType: null }),
  });
  api.action.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  api.answer.mockReturnValue({ unwrap: () => Promise.resolve({}) });
});

describe("the idea page's interview is one chat (chunk 10f)", () => {
  it("shows the waiting question as the latest message, and answers it from the bottom composer", async () => {
    api.view.current = view();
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
    expect(screen.getByText("Problem & evidence so far")).toBeTruthy();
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

  it("waiting on someone, with the agent on: the state is a message and the composer stays open", () => {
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
    expect(box.placeholder).toBe("Add anything, or correct an answer…");
    expect(
      screen.getByText("Nothing is waiting on you. Anything you type is still read and used."),
    ).toBeTruthy();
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

  it("became an Opportunity: the chat ends with it, and the composer gives way to a line", () => {
    api.idea.current = { state: "opportunity" };
    api.opportunity.current = { code: "OPP-0996" };
    api.view.current = view({
      ideaState: "opportunity",
      current: null,
      piece: { id: "p1", name: "Problem & evidence", state: "locked", checks: 8, met: 8 },
      pieces: [],
    });
    renderPage();
    expect(screen.getByTestId("product-hub-interview")).toBeTruthy();
    expect(screen.getByTestId("idea-meta").textContent).toBe(
      "Idea · Improvement · became OPP-0996",
    );
    expect(screen.queryByLabelText("Your reply to the Hub's question")).toBeNull();
    // Revamp R9: the chat is open again, to ask about it or tell the Hub what changed.
    expect(
      screen.getByPlaceholderText("Ask about this Opportunity, or tell the Hub what changed"),
    ).toBeTruthy();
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
describe("the owner accepts making it an Opportunity (chunk 10s)", () => {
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
  const rerenderPage = (rerender: (ui: React.ReactElement) => void) =>
    rerender(
      <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
        <Routes>
          <Route path="/product-hub/ideas/:id" element={<IdeaPage />} />
        </Routes>
      </MemoryRouter>,
    );

  it("ends the chat with the question, one Accept and what happens; never the old wait", () => {
    api.view.current = readyView();
    renderPage();
    const ready = screen.getByTestId("idea-ready");
    expect(
      within(ready).getByText(
        "Every section is settled. Read the draft, then make it an Opportunity.",
      ),
    ).toBeTruthy();
    expect(within(ready).getByRole("button", { name: "Make it an Opportunity" })).toBeTruthy();
    expect(within(ready).getByText(/goes on the Roadmap with an OPP code/)).toBeTruthy();
    expect(screen.queryByTestId("idea-becoming")).toBeNull();
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it("accepting makes it an Opportunity and ends with the Opportunity card", async () => {
    api.view.current = readyView();
    api.accept.mockReturnValue({
      unwrap: () => Promise.resolve({ code: "OPP-0777", created: true, ownerChoosesLeader: true }),
    });
    const { rerender } = renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Make it an Opportunity" }));
    expect(api.accept).toHaveBeenCalledWith("i1");
    const card = await screen.findByTestId("idea-opportunity-closing");
    expect(within(card).getByText("OPP-0777")).toBeTruthy();
    // The re-read shows it as an Opportunity before the idea's own read has its code: still the card.
    api.view.current = readyView({ ideaState: "opportunity", opportunityReady: false });
    rerenderPage(rerender);
    expect(screen.getByTestId("idea-opportunity-closing")).toBeTruthy();
    expect(screen.queryByTestId("idea-becoming")).toBeNull();
  });

  it("someone else reads that it waits for the owner, with no Accept", () => {
    api.view.current = readyView({ canAcceptOpportunity: false });
    renderPage();
    expect(screen.getByTestId("idea-ready-waiting").textContent).toBe(
      "Everything this idea needs is agreed. Waiting for its owner to make it an Opportunity.",
    );
    expect(screen.queryByRole("button", { name: "Make it an Opportunity" })).toBeNull();
  });

  it("a piece changed meanwhile (409): re-reads and says so", async () => {
    const { toast } = await import("sonner");
    api.view.current = readyView();
    api.accept.mockReturnValue({ unwrap: () => Promise.reject({ status: 409 }) });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Make it an Opportunity" }));
    await waitFor(() => expect(api.refresh).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/changed since you looked/));
    expect(screen.queryByTestId("idea-opportunity-closing")).toBeNull();
  });

  it("any other failure says it plainly and keeps Accept", async () => {
    const { toast } = await import("sonner");
    api.view.current = readyView();
    api.accept.mockReturnValue({ unwrap: () => Promise.reject({ status: 500 }) });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Make it an Opportunity" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That didn't go through. Try again."),
    );
    expect(api.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Make it an Opportunity" })).toBeTruthy();
  });

  it("the owner can keep talking instead: the composer stays open and says what the message became", async () => {
    api.view.current = readyView();
    api.sendComposer.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          decisionId: "d1",
          reading: "idea",
          capture: { idea: { id: "i2", title: "Export to CSV" }, understood: {}, similar: [] },
        }),
    });
    renderPage();
    const composer = screen.getByTestId("idea-composer");
    expect(
      within(composer).getByText("Nothing to answer. Accept above, or keep talking here."),
    ).toBeTruthy();
    const box = within(composer).getByRole("textbox");
    expect((box as HTMLTextAreaElement).disabled).toBe(false);
    fireEvent.change(box, { target: { value: "Also, an export to CSV" } });
    fireEvent.keyDown(box, { key: "Enter" });
    await waitFor(() => expect(api.sendComposer).toHaveBeenCalled());
    const said = await screen.findByTestId("front-door-outcome");
    expect(said.textContent).toBe("Saved as a new idea: Export to CSV");
    expect(within(said).getByRole("link").getAttribute("href")).toBe("/product-hub/ideas/i2");
    // Nothing accepted.
    expect(api.accept).not.toHaveBeenCalled();
  });
});

describe("an idea in interview opens as its chat; its draft opens beside it (12-14)", () => {
  const drafted = (over: Record<string, unknown> = {}) =>
    view({
      current: null,
      pieces: [{ id: "p1", key: "opportunity_case", name: "Problem & evidence", state: "open" }],
      checks: {
        rows: [
          {
            pieceId: "p1",
            piece: "Problem & evidence",
            key: "pain_or_gain",
            label: "Names a real pain or a real gain",
            also: null,
            status: "settled",
            quote: "Trainers chase people one by one.",
            chips: ["Your words, 11 Dec"],
            canReopen: true,
          },
          {
            pieceId: "p1",
            piece: "Problem & evidence",
            key: "clear_why",
            label: "Clear about why it matters",
            also: null,
            status: "settled",
            quote: "Trainers chase people one by one.",
            chips: ["Your words, 11 Dec"],
            canReopen: true,
          },
        ],
        settled: 2,
        total: 2,
        toConfirm: 0,
        needYou: 0,
      },
      batch: [],
      opportunityReady: true,
      canAcceptOpportunity: true,
      ...over,
    });

  it("opens the chat; when ready, the chat's one card opens the draft beside it", () => {
    api.view.current = drafted();
    renderPage();
    expect(screen.getByTestId("product-hub-interview")).toBeTruthy();
    expect(screen.queryByTestId("idea-draft-panel")).toBeNull();
    expect(screen.getByTestId("idea-open-draft").textContent).toMatch(/Opportunity draft/);
    // 12-14: one ready moment, in the chat; no second card above the composer.
    const ready = screen.getByTestId("idea-ready");
    expect(screen.getAllByRole("button", { name: "Make it an Opportunity" })).toHaveLength(1);
    fireEvent.click(within(ready).getByRole("link", { name: "Review the draft" }));
    const panel = screen.getByTestId("idea-draft-panel");
    // The chat stays beside it.
    expect(screen.getByTestId("product-hub-interview")).toBeTruthy();
    // The same sentence settled two checks: printed once, under both plain headings.
    const lines = within(panel).getAllByTestId("idea-draft-line");
    expect(lines).toHaveLength(1);
    expect(lines[0].textContent).toMatch(/^The problem · Why it mattersTrainers chase/);
    expect(panel.textContent).not.toMatch(/Names a real pain/);
    const make = within(panel).getByTestId("idea-draft-make") as HTMLButtonElement;
    expect(make.disabled).toBe(false);
    fireEvent.click(within(panel).getByRole("button", { name: "Close the draft" }));
    expect(screen.queryByTestId("idea-draft-panel")).toBeNull();
  });

  it("not ready yet: the panel says what is still needed and Make waits", () => {
    api.view.current = drafted({
      opportunityReady: false,
      checks: {
        ...drafted().checks,
        rows: [
          ...(drafted().checks as { rows: unknown[] }).rows,
          {
            pieceId: "p1",
            piece: "Problem & evidence",
            key: "success_signal",
            label: "Says how we would know it worked",
            also: null,
            status: "open",
            quote: null,
            chips: [],
            canReopen: false,
          },
        ],
        settled: 2,
        total: 3,
      },
    });
    renderPage();
    expect(screen.queryByTestId("idea-ready")).toBeNull();
    expect(screen.getByTestId("idea-open-draft").textContent).toMatch(/2 of 3/);
    fireEvent.click(screen.getByTestId("idea-open-draft"));
    const panel = screen.getByTestId("idea-draft-panel");
    expect(within(panel).getByTestId("idea-draft-open").textContent).toBe(
      "Still needed: How would we know it worked?",
    );
    expect((within(panel).getByTestId("idea-draft-make") as HTMLButtonElement).disabled).toBe(true);
  });
});

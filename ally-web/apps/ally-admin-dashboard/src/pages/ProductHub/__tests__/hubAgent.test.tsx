import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { generatorApi } from "./generatorMock";
import { TodayShort } from "../needs-you/TodayShort";
import { ownerApi } from "./ownerDecisionsMock";
import { pickOption } from "@src/test-utils/dsPick";

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
const needs = vi.hoisted(() => ({ day: null as unknown }));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({ data: { questionDay: needs.day } }),
}));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../bugs/useHubBugs", () => ({
  useHubBugs: () => ({ allowed: false }),
  useBugsWaitingCount: () => 0,
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "Me", initials: "M", userId: 3 }),
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
  useGetHubPeopleOptionsQuery: () => ({ data: [{ userId: 7, name: "Shubham" }] }),
  useGetHubSettingsAuditQuery: () => ({ data: audit.current }),
  useUpdateHubGeneralMutation: () => [saveGeneral, { isLoading: false }],
  useUpdateHubModelsMutation: () => [vi.fn(), { isLoading: false }],
}));
const audit = vi.hoisted(() => ({ current: [] as unknown[] }));
const saveGeneral = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { useDecisionRows } = await import("../needs-you/decisionRows");
const { GeneratedDraftPage } = await import("../needs-you/GeneratedDraftPage");
const { NeedsHead } = await import("../needs-you/NeedsHead");
const { HubAgentSettings } = await import("../settings/HubAgentSettings");
const { HubAgentRunPage, HubAgentRuns, lastRunAt } = await import("../settings/AgentRuns");

const empty = { items: [], secondsPerCard: 30, updates: [], unread: 0 };

// The design-system controls carry no ids: a control is found by its role and visible label.
const BOXES: Record<string, [string, string | RegExp]> = {
  "hub-agent-enabled": ["switch", /^The agent is/],
  "hub-agent-dailyNotes": ["checkbox", /^On other days, also run/],
  "hub-agent-cards": ["checkbox", /^Ask product owners to pick/],
  "hub-research-web-search": ["checkbox", "Search the web during interviews"],
  "hub-composer-agent": ["checkbox", /^Work out what each message is/],
  "hub-agent-queueMax": ["spinbutton", "Waiting on a decision, at most"],
  "hub-agent-weight-notes": ["spinbutton", "Notes people write"],
  "hub-agent-bucketLane": ["spinbutton", "Fits the strategy (%)"],
};
const box = (id: string) => {
  const [role, name] = BOXES[id];
  return screen.queryByRole(role, { name }) as HTMLInputElement;
};
const block = (name: "many" | "when" | "reads" | "fine") =>
  fireEvent.click(within(screen.getByTestId(`hub-block-${name}`)).getAllByRole("button")[0]);
const saveButton = () => screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

const draft = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  runId: "r1",
  title: "Shorter first-run setup",
  summary: "Setup is slow. People say so.",
  state: "asking",
  exploration: false,
  prd: { summary: "S", problem: "P", users: "U" },
  claims: [{ section: "problem", text: "P", signalRefs: ["s1", "s2"] }],
  signalMix: { notes: 1, web: 1 },
  code: null,
  opportunityId: null,
  createdAt: "2026-12-14T03:30:00Z",
  withOwnerAt: null,
  decidedAt: null,
  waitingDecisionId: null,
  signals: [
    {
      ref: "s1",
      source: "notes",
      sourceRef: "note:n1",
      noteId: "n1",
      seenAt: null,
      quote: null,
      note: { body: "setup took forever", authorName: "Ajey" },
    },
    {
      ref: "s2",
      source: "web",
      sourceRef: "web:javascript:alert(1)",
      noteId: null,
      seenAt: null,
      quote: "x",
      note: null,
    },
  ],
  questions: [
    {
      id: "q1",
      text: "Which step loses people?",
      proposedAnswers: ["Voices", "Profile"],
      status: "asked",
      answer: null,
      askedAt: "2026-12-14T03:30:00Z",
      waitingOn: [{ userId: 3, name: "Me" }],
      recipients: [{ userId: 3, name: "Me", why: "author" }],
      mine: true,
    },
  ],
  ...over,
});

const settings = (over: Record<string, unknown> = {}) =>
  ({
    canEdit: true,
    general: { composerAgent: true, researchWebSearch: true },
    hubAgent: {
      enabled: false,
      weekday: 1,
      hourIst: 9,
      maxDrafts: 5,
      queueMax: 5,
      monthlyUsd: 30,
      evidenceMinSignals: 2,
      evidenceMinPersonNotes: 1,
      explorationOneIn: 5,
      questionDays: 7,
      sources: {
        notes: true,
        pm_agent: true,
        bug_hunter: true,
        ux_signals: true,
        issue_reports: true,
        web: true,
      },
      runCapUsd: 7.5,
      ...over,
    },
  }) as never;

beforeEach(() => {
  vi.clearAllMocks();
  generatorApi.questions.current = [];
  generatorApi.draft.current = undefined;
  generatorApi.runs.current = undefined;
  generatorApi.run.current = undefined;
  generatorApi.today.current = undefined;
  ownerApi.mine.current = { owner: [], assigned: [] };
  ownerApi.detail.current = undefined;
});

// Decisions shows one card at a time now; this lists every row the hook builds so the kinds,
// titles and links can still be checked together.
const RowsProbe = () => {
  const { rows } = useDecisionRows(empty as never);
  return (
    <ul>
      {rows.map(r => (
        <li key={r.id} data-testid="hub-decision-row" data-kind={r.kind}>
          <span>{r.title}</span>
          <span>{r.meta}</span>
          <a href={r.to}>{r.action}</a>
        </li>
      ))}
    </ul>
  );
};

describe("Hub agent (chunk 13g)", () => {
  it("says why a card is here, keeps it while the order moves, and Not now goes on (12-28)", async () => {
    generatorApi.questions.current = [];
    ownerApi.notNow.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    const row = (n: number, over = {}) => ({
      id: `o${n}`,
      origin: "agent",
      ideaId: null,
      generatedDraftId: `d${n}`,
      title: `Idea ${n}`,
      summary: "s",
      round: 1,
      since: "2026-12-15T03:30:00Z",
      from: null,
      earlierFeedback: null,
      ...over,
    });
    const why = {
      people: 1,
      sources: 0,
      newNotes: 2,
      lane: "Trusted feedback",
      like: { title: "Old one", accepted: false },
    };
    const [one, two, three] = [row(1, { why }), row(2), row(3)];
    ownerApi.mine.current = { owner: [one, two, three], assigned: [] };
    const HeadProbe = () => {
      const { rows, markSeen } = useDecisionRows(empty as never);
      return <NeedsHead rows={rows} inline={[]} markSeen={markSeen} />;
    };
    const page = () => (
      <MemoryRouter>
        <HeadProbe />
      </MemoryRouter>
    );
    const { rerender } = render(page());
    const title = () => screen.getByTestId("hub-decision-title").textContent;
    expect(screen.getByTestId("needs-head-position").textContent).toBe(
      "Card 1 of 3 waiting on you, strongest first",
    );
    const said = screen.getByTestId("hub-decision-why").textContent;
    expect(said).toMatch(/One person raised it, and nothing else points to it yet\./);
    expect(said).toMatch(/2 new notes about it/);
    expect(said).toMatch(/It fits our strategy: “Trusted feedback”/);
    expect(said).toMatch(/It's like “Old one”, which was turned down\./);

    // Something was learned and the order moved: the card I am reading stays.
    ownerApi.mine.current = { owner: [three, one, two], assigned: [] };
    rerender(page());
    expect(title()).toBe("Idea 1");
    expect(screen.getByTestId("needs-head-position").textContent).toMatch(/^Card 2 of 3/);

    ownerApi.mine.current = { owner: [three, two, { ...one, notNow: true }], assigned: [] };
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(title()).toBe("Idea 2"));
    expect(ownerApi.notNow).toHaveBeenCalledWith({ id: "o1", on: true });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(title()).toBe("Idea 1");
    expect(screen.queryByRole("button", { name: "Not now" })).toBeNull();
    expect(screen.getByText(/Put off earlier/)).toBeTruthy();
  });

  it("a PRD from the agent reads on its own card: what it is about and what deciding does (12-22)", () => {
    generatorApi.questions.current = [];
    ownerApi.mine.current = {
      owner: [
        {
          id: "o9",
          origin: "agent",
          ideaId: null,
          generatedDraftId: "d9",
          title: "Debrief scores by email",
          summary: "Supervisors can't see debrief scores outside the app.",
          round: 1,
          since: "2026-12-15T03:30:00Z",
          from: null,
          earlierFeedback: null,
        },
      ],
      assigned: [],
    };
    const HeadProbe = () => {
      const { rows, markSeen } = useDecisionRows(empty as never);
      return (
        <>
          <NeedsHead rows={rows} inline={[]} markSeen={markSeen} />
          <span data-testid="where">{useLocation().pathname}</span>
        </>
      );
    };
    render(
      <MemoryRouter>
        <HeadProbe />
      </MemoryRouter>,
    );
    const card = screen.getByTestId("hub-decision-row");
    expect(within(card).getByTestId("hub-decision-context").textContent).toMatch(
      /debrief scores outside the app/,
    );
    // 12-24: the label says what it is; it is decided right here, and Context opens the draft.
    expect(screen.getByTestId("hub-decision-tag").textContent).toBe("PRD from the Hub agent");
    fireEvent.click(within(card).getByRole("button", { name: "Accept" }));
    expect(screen.getByTestId("hub-generated-accept")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(card).getByRole("button", { name: "Reject" }));
    expect(screen.getByTestId("hub-reject-dialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(card).getByRole("button", { name: "Context" }));
    expect(screen.getByTestId("where").textContent).toBe("/product-hub/needs-you/drafts/d9");
  });

  it("a PRD's questions are one card, the PRD beside them, the section mine fills marked (12-22)", () => {
    const row = {
      draftId: "d1",
      draftTitle: "Shorter first-run setup",
      summary: "Setup is slow. People say so.",
      proposedAnswers: ["Voices", "Profile"],
      why: "author" as const,
      since: "2026-12-18T10:52:00Z",
    };
    generatorApi.questions.current = [
      { ...row, questionId: "q1", text: "Which step loses people?" },
      { ...row, questionId: "q2", text: "Who sets up first?" },
    ];
    generatorApi.draft.current = draft({
      questions: [
        { ...draft().questions[0], criterionKey: "problem" },
        {
          ...draft().questions[0],
          id: "q3",
          text: "Is it the same on phones?",
          mine: false,
          waitingOn: [{ userId: 8, name: "Asha" }],
          recipients: [{ userId: 8, name: "Asha", why: "expertise" }],
        },
      ],
    });
    ownerApi.mine.current = { owner: [], assigned: [] };
    const HeadProbe = () => {
      const { rows, markSeen } = useDecisionRows(empty as never);
      return <NeedsHead rows={rows} inline={[]} markSeen={markSeen} />;
    };
    render(
      <MemoryRouter>
        <HeadProbe />
      </MemoryRouter>,
    );
    // Two questions on one draft: one card, not two.
    expect(screen.getByTestId("needs-head-position").textContent).toContain("Card 1 of 1");
    expect(screen.getByTestId("hub-decision-tag").textContent).toBe("Question from the Hub agent");
    const card = screen.getByTestId("hub-draft-card");
    expect(within(card).getByTestId("hub-decision-context").textContent).toMatch(/Setup is slow/);
    expect(within(card).getByTestId("hub-draft-question")).toBeTruthy();
    expect(within(card).getByText("Which step loses people?")).toBeTruthy();
    expect(within(card).getByTestId("hub-draft-card-other").textContent).toMatch(/With Asha/);
    const lit = within(card)
      .getAllByTestId("hub-draft-card-section")
      .filter(x => x.dataset.filling);
    expect(lit).toHaveLength(1);
    expect(lit[0].textContent).toMatch(/Your question fills this/);
  });

  it("opens on the tag Home's row links to (12-22)", () => {
    const row = (id: string, kind: string, title: string) => ({
      id,
      kind,
      title,
      meta: "",
      at: null,
      to: "/x",
      action: "Open",
    });
    render(
      <MemoryRouter initialEntries={["/d?tag=Bug"]}>
        <NeedsHead
          rows={
            [
              row("a", "edit", "Edit one"),
              row("b", "bug", "Bug one"),
              row("c", "bug", "Bug two"),
            ] as never
          }
          inline={[]}
          markSeen={() => undefined}
        />
      </MemoryRouter>,
    );
    // Every card stays in the queue; it only starts further in.
    expect(screen.getByTestId("needs-head-position").textContent).toContain("Card 2 of 3");
    expect(screen.getByText("Bug one")).toBeTruthy();
  });

  it("Previous and Next move the count; the tag is a label, not a filter (12-24)", () => {
    const row = (id: string, kind: string, title: string) => ({
      id,
      kind,
      title,
      meta: "",
      at: null,
      to: "/x",
      action: "Open",
    });
    render(
      <MemoryRouter>
        <NeedsHead
          rows={
            [
              row("a", "bug", "Bug one"),
              row("b", "edit", "Edit one"),
              row("c", "bug", "Bug two"),
            ] as never
          }
          inline={[]}
          markSeen={() => undefined}
        />
      </MemoryRouter>,
    );
    const position = () => screen.getByTestId("needs-head-position").textContent;
    expect(position()).toContain("Card 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(position()).toContain("Card 2 of 3");
    expect(screen.getByText("Edit one")).toBeTruthy();
    expect(screen.getByTestId("hub-decision-tag").textContent).toBe("Edit to review");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(position()).toContain("Card 1 of 3");
    expect(screen.getAllByRole("button").map(b => b.textContent)).toEqual(["Previous", "Next"]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Bug two")).toBeTruthy();
    // Next after the last goes back to the first.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Bug one")).toBeTruthy();
  });

  it("Decisions lists a question on a PRD from the agent and a PRD from the agent, each opening the PRD", () => {
    generatorApi.questions.current = [
      {
        draftId: "d1",
        draftTitle: "Shorter first-run setup",
        summary: "",
        questionId: "q1",
        text: "Which step loses people?",
        proposedAnswers: [],
        why: "author",
        since: "2026-12-14T03:30:00Z",
      },
    ];
    ownerApi.mine.current = {
      owner: [
        {
          id: "o1",
          origin: "agent",
          ideaId: null,
          generatedDraftId: "d2",
          title: "Debrief scores by email",
          summary: "Supervisors can't see debrief scores outside the app.",
          round: 1,
          since: "2026-12-15T03:30:00Z",
          from: null,
          earlierFeedback: null,
        },
      ],
      assigned: [],
    };
    render(
      <MemoryRouter>
        <RowsProbe />
      </MemoryRouter>,
    );
    const rows = screen.getAllByTestId("hub-decision-row");
    const byKind = Object.fromEntries(rows.map(r => [r.dataset.kind, r]));
    expect(within(byKind.generated).getByText(/From the Hub agent/)).toBeTruthy();
    expect(
      within(byKind.generated).getByRole("link", { name: "Decide" }).getAttribute("href"),
    ).toBe("/product-hub/needs-you/drafts/d2");
    expect(
      within(byKind.draftQuestion).getByRole("link", { name: "Answer" }).getAttribute("href"),
    ).toBe("/product-hub/needs-you/drafts/d1");
  });

  it("a PRD from the agent is marked as the Hub agent's, and a question waiting on me is answered with a proposed answer", async () => {
    generatorApi.draft.current = draft();
    generatorApi.answer.mockReturnValue({
      unwrap: () => Promise.resolve({ status: "answered", sentToOwners: false }),
    });
    render(
      <MemoryRouter initialEntries={["/d/d1"]}>
        <Routes>
          <Route path="/d/:id" element={<GeneratedDraftPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId("hub-agent-written").length).toBeGreaterThan(0);
    expect(screen.getByText("You're asked because this PRD quotes your note.")).toBeTruthy();
    // The problem section cites two sources; the others none yet.
    // 12-24: they show on pointing at the button, and stay open once it is clicked.
    const sources = screen.getByRole("button", { name: /^2 sources for / });
    expect(screen.queryByTestId("hub-section-sources")).toBeNull();
    fireEvent.click(sources);
    expect(screen.getByTestId("hub-section-sources").querySelectorAll("dt")).toHaveLength(2);
    // A web source that isn't http(s) is never a link.
    expect(screen.queryByRole("link", { name: /alert/ })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByTestId("hub-section-sources")).toBeNull();
    fireEvent.click(screen.getByLabelText("Profile"));
    fireEvent.click(screen.getByRole("button", { name: "Send answer" }));
    await waitFor(() =>
      expect(generatorApi.answer).toHaveBeenCalledWith({
        draftId: "d1",
        questionId: "q1",
        chosen: 1,
      }),
    );
    // Not waiting on the owners: no Accept or Reject.
    expect(screen.queryByTestId("hub-generated-decide")).toBeNull();
  });

  it("12-18 (section 12): a PRD that answers the PRD case reads by criterion, with sources beside each claim or No source yet", () => {
    generatorApi.draft.current = draft({
      case: {
        typeName: "Feature",
        criteria: [
          { key: "who_it_affects", label: "Says who it affects", required: true },
          { key: "pain_or_gain", label: "Names the pain", required: true },
          { key: "scope_boundary", label: "Says where it stops", required: true },
        ],
      },
      prd: { who_it_affects: "New counsellors", pain_or_gain: "Setup is slow" },
      notMet: [{ key: "pain_or_gain", why: "It doesn't say what slow costs them." }],
      claims: [
        { section: "who_it_affects", text: "New counsellors stall", signalRefs: ["s1", "s2"] },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/d/d1"]}>
        <Routes>
          <Route path="/d/:id" element={<GeneratedDraftPage />} />
        </Routes>
      </MemoryRouter>,
    );
    const rows = screen.getAllByTestId("hub-case-criterion");
    // The agent's own check shows on the answer it found wanting, and only there.
    expect(screen.getAllByTestId("hub-case-not-met")).toHaveLength(1);
    expect(within(rows[1]).getByTestId("hub-case-not-met").textContent).toBe(
      "The agent's own check: not met yet. It doesn't say what slow costs them.",
    );
    expect(rows.map(r => r.querySelector("h3")?.textContent)).toEqual([
      "Says who it affects",
      "Names the pain",
      "Says where it stops",
    ]);
    // The claim carries its two sources beside it; the next answer has none yet.
    expect(within(rows[0]).getByText("New counsellors stall")).toBeTruthy();
    expect(within(rows[0]).getAllByTestId("hub-case-source")).toHaveLength(2);
    expect(within(rows[0]).getByText("Note · Ajey")).toBeTruthy();
    expect(within(rows[1]).getByTestId("hub-case-no-source")).toBeTruthy();
    expect(within(rows[2]).getByText("Not answered yet")).toBeTruthy();
    // One line says who proposed it, and the type.
    expect(screen.getByTestId("hub-case-proposed").textContent).toMatch(
      /^Proposed by the Hub agent, .* · Feature · not yet accepted$/,
    );
    // The sources sit beside their claims, so the separate list is not shown.
    expect(screen.queryAllByTestId("hub-draft-signal")).toHaveLength(0);
  });

  it("12-23: the product owner reads who can do what, what exists and what is left out before deciding", () => {
    generatorApi.draft.current = draft({
      state: "with_owner",
      waitingDecisionId: "o1",
      questions: [],
      case: { typeName: "Feature", criteria: [{ key: "who", label: "Who", required: true }] },
      prd: { who: "Counsellors" },
      miniPrd: {
        userStories: ["A counsellor can keep notes with no network."],
        existing: [],
        notIncluded: ["Supervisor reports."],
      },
    });
    ownerApi.detail.current = { canDecide: true };
    const page = (
      <MemoryRouter initialEntries={["/d/d1"]}>
        <Routes>
          <Route path="/d/:id" element={<GeneratedDraftPage />} />
        </Routes>
      </MemoryRouter>
    );
    const { unmount } = render(page);
    const stories = screen.getByTestId("hub-mini-prd-stories");
    expect(stories.textContent).toContain("A counsellor can keep notes with no network.");
    // Before the case answers, and on the same page as Accept and Reject.
    expect(
      stories.compareDocumentPosition(screen.getByTestId("hub-case-criterion")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByTestId("hub-generated-decide")).toBeTruthy();
    // Nothing found is not the same as nothing there.
    expect(screen.getByTestId("hub-mini-prd-existing").textContent).toMatch(
      /That doesn't mean there is nothing/,
    );
    expect(screen.getByTestId("hub-mini-prd-not-included").textContent).toContain(
      "Supervisor reports.",
    );
    unmount();
    // A draft written before this has none of the three.
    generatorApi.draft.current = draft({ questions: [] });
    render(page);
    expect(screen.queryByTestId("hub-mini-prd-stories")).toBeNull();
  });

  it("while it waits on the product owners, an owner accepts it for a person", async () => {
    generatorApi.draft.current = draft({
      state: "with_owner",
      waitingDecisionId: "o1",
      questions: [],
    });
    ownerApi.detail.current = { canDecide: true };
    ownerApi.accept.mockReturnValue({
      unwrap: () => Promise.resolve({ code: "OPP-0099", opportunityId: "x", assignee: "person" }),
    });
    render(
      <MemoryRouter initialEntries={["/d/d1"]}>
        <Routes>
          <Route path="/d/:id" element={<GeneratedDraftPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Accept…" }));
    const dialog = screen.getByTestId("hub-generated-accept");
    await pickOption(within(dialog).getByRole("combobox"), "Shubham");
    fireEvent.click(screen.getByRole("button", { name: "Accept and assign" }));
    await waitFor(() =>
      expect(ownerApi.accept).toHaveBeenCalledWith({
        id: "o1",
        assignee: "person",
        assigneeUserId: 7,
      }),
    );
  });

  const openAgent = (over: Record<string, unknown> = {}) =>
    render(
      <MemoryRouter>
        <HubAgentSettings settings={settings(over)} />
      </MemoryRouter>,
    );
  const noRuns = {
    runs: [],
    monthSpentUsd: 0,
    monthlyUsd: 30,
    openDrafts: 0,
    queueMax: 5,
    running: false,
  };

  it("Settings › Agent holds one budget for every agent, and says where the money went (12-30)", async () => {
    generatorApi.runs.current = {
      ...noRuns,
      monthSpentUsd: 32,
      agents: { hub: 20, pm: 10, strategy: 2 },
    };
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({ sharedMonthlyUsd: 0 });
    block("when");
    const money = within(screen.getByTestId("hub-agent-money"));
    expect(money.getByLabelText(/This agent alone/)).toBeTruthy();
    expect(money.getByText("0: each agent keeps its own limit.")).toBeTruthy();
    expect(
      money.getByText("This month so far: PRDs and chats $20.00, Strategy $2.00, PM Agent $10.00."),
    ).toBeTruthy();
    fireEvent.change(money.getByLabelText(/All agents together/), { target: { value: "200" } });
    // One total replaces the agent's own limit.
    expect(money.queryByLabelText(/This agent alone/)).toBeNull();
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ sharedMonthlyUsd: 200 }));
  });

  it("Settings › Agent takes over the PM Agent's work with one switch (12-30)", async () => {
    generatorApi.runs.current = noRuns;
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({ runsPmJobs: false });
    block("reads");
    expect(screen.getByLabelText("AI costs")).toBeTruthy();
    expect(screen.getByLabelText("Unused code")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Do the PM Agent's work too"));
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ runsPmJobs: true }));
  });

  it("Settings › Agent says whether it is on; switching it on saves with the page", async () => {
    generatorApi.runs.current = noRuns;
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent();
    expect(screen.getByText("The agent is off")).toBeTruthy();
    expect(screen.getByText("It hasn't run yet. $0.00 of $30 spent this month.")).toBeTruthy();
    fireEvent.click(box("hub-agent-enabled"));
    expect(generatorApi.save).not.toHaveBeenCalled();
    expect(screen.getByText("The agent: off now, on after")).toBeTruthy();
    // A run uses what is saved, so edits come first.
    expect((screen.getByTestId("hub-agent-run-now") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ enabled: true }));
  });

  it("each closed block says what is set (12-25)", () => {
    openAgent({ minPerDay: 5, maxPerDay: 20 });
    expect(screen.getByText("5 to 20 a day")).toBeTruthy();
    expect(screen.getByText("Every day at 09:00, up to $30 a month")).toBeTruthy();
    expect(screen.getByText("18 of 18 sources")).toBeTruthy();
    expect(screen.getByText("Models on their defaults")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("offers to put back the runs for new notes only while they are off", () => {
    const { unmount } = openAgent({ dailyNotes: true, minPerDay: 5 });
    block("when");
    expect(screen.getByText(/^Other days it runs for new notes/)).toBeTruthy();
    expect(box("hub-agent-dailyNotes")).toBeNull();
    unmount();
    openAgent({ dailyNotes: false });
    block("when");
    expect(box("hub-agent-dailyNotes")).not.toBeChecked();
  });

  it("sets a least and a most a day, and stops a least over the most (12-25)", async () => {
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({ minPerDay: 5, maxPerDay: 20 });
    block("many");
    fireEvent.change(screen.getByLabelText("At least"), { target: { value: "21" } });
    expect(screen.getByText("PRDs a day, at least: choose from 0 to 20.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("At least"), { target: { value: "15" } });
    fireEvent.change(screen.getByLabelText("At most"), { target: { value: "10" } });
    expect(screen.getByText("PRDs a day: the least can't be more than the most.")).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("At least"), { target: { value: "5" } });
    expect(screen.getByText("PRDs a day, at most: 20 now, 10 after")).toBeTruthy();
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ maxPerDay: 10 }));
  });

  it("product owners picking from cards first turns off the agent's own pick (12-25)", async () => {
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({ candidateCards: true, autoDraft: true });
    block("many");
    expect(box("hub-agent-cards")).not.toBeChecked();
    expect(screen.queryByLabelText(/^Days its questions wait/)).toBeNull();
    fireEvent.click(box("hub-agent-cards"));
    expect(
      screen.getByText("Ask product owners to pick from short cards first: off now, on after"),
    ).toBeTruthy();
    expect(screen.getByLabelText(/^Days its questions wait/)).toBeTruthy();
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ autoDraft: false }));
  });

  it("says how many questions wait for another day, and nothing when none do (12-30)", () => {
    generatorApi.today.current = { sent: 5, min: 5, max: 20, short: null, leftOut: [] };
    needs.day = { limit: 10, asked: 10, waiting: 0 };
    const { rerender } = render(<TodayShort />);
    expect(screen.queryByTestId("hub-questions-wait")).toBeNull();
    needs.day = { limit: 10, asked: 10, waiting: 3 };
    rerender(<TodayShort key="b" />);
    expect(screen.getByTestId("hub-questions-wait").textContent).toBe(
      "3 more questions wait for another day. You get at most 10 a day, the most useful first.",
    );
    needs.day = null;
  });

  it("the questions a day are set in Settings (12-30)", async () => {
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({ questionsPerDay: 10 });
    block("many");
    fireEvent.change(screen.getByLabelText(/^Questions a day, at most/), {
      target: { value: "6" },
    });
    fireEvent.click(saveButton());
    await waitFor(() => expect(generatorApi.save).toHaveBeenCalledWith({ questionsPerDay: 6 }));
  });

  it("a day short of its least says how many and why, and other days say nothing (12-25)", () => {
    const today = { sent: 2, min: 5, max: 20, short: null, leftOut: [] };
    generatorApi.today.current = today;
    const { rerender } = render(<TodayShort />);
    expect(screen.queryByTestId("hub-today-short")).toBeNull();
    generatorApi.today.current = {
      ...today,
      short: "evidence",
      leftOut: [
        { kind: "shipped", count: 12 },
        { kind: "strategy_question", count: 4 },
      ],
    };
    rerender(<TodayShort key="b" />);
    expect(screen.getByTestId("hub-today-short").textContent).toBe(
      "The agent proposed 2 PRDs today, fewer than the 5 it aims for. What else it found: 12 already shipped, 4 for Strategy to answer.",
    );
    generatorApi.today.current = {
      ...today,
      short: "evidence",
      leftOut: [],
      asking: 2,
      stopped: 1,
    };
    rerender(<TodayShort key="asked" />);
    expect(screen.getByTestId("hub-today-short").textContent).toMatch(
      /aims for\. 2 ideas wait for someone's answer\. 1 idea stopped after an answer\.$/,
    );
    generatorApi.today.current = { ...today, sent: 0, short: "waiting_full" };
    rerender(<TodayShort key="c" />);
    expect(screen.getByTestId("hub-today-short").textContent).toBe(
      "The agent proposed no PRDs today, fewer than the 5 it aims for. As many as allowed are already waiting for a decision.",
    );
  });

  it("holds Home's switches, and sends each change where it belongs", async () => {
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    saveGeneral.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent();
    block("many");
    block("when");
    expect(box("hub-research-web-search")).toBeChecked();
    expect(box("hub-composer-agent")).toBeChecked();
    fireEvent.click(box("hub-research-web-search"));
    fireEvent.change(box("hub-agent-queueMax"), { target: { value: "9" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveGeneral).toHaveBeenCalledWith({ researchWebSearch: false }));
    expect(generatorApi.save).toHaveBeenCalledWith({ queueMax: 9 });
  });

  it("a mix that isn't 100 stops the save; source weights and subject moves stay", async () => {
    generatorApi.save.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    openAgent({
      candidatesPerRun: 15,
      bucketLane: 60,
      bucketEmerging: 30,
      bucketWildcard: 10,
      sourceWeights: { notes: 2 },
      themeBuckets: { "first-run": "lane", billing: "out" },
    });
    block("fine");
    expect(box("hub-agent-weight-notes").value).toBe("2");
    fireEvent.change(box("hub-agent-bucketLane"), { target: { value: "50" } });
    expect(screen.getByText(/adds up to 90/)).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.change(box("hub-agent-bucketLane"), { target: { value: "60" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Undo" })[0]);
    expect(screen.getByText("First run: Counts as our strategy now, not moved after")).toBeTruthy();
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(generatorApi.save).toHaveBeenCalledWith({ themeBuckets: { billing: "out" } }),
    );
  });

  it("History says who changed what, in the page's own words (12-25)", () => {
    audit.current = [
      {
        id: "e1",
        area: "general",
        action: "hub_agent",
        detail: {
          before: { maxPerDay: 20, sources: { web: true }, hourIst: 9 },
          after: { maxPerDay: 10, sources: { web: false }, hourIst: 7 },
        },
        actor: { userId: 1, name: "Asha" },
        at: "2026-12-24T06:00:00Z",
      },
    ];
    openAgent();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const panel = within(screen.getByRole("dialog"));
    expect(panel.getByText("PRDs a day, at most: 20 to 10")).toBeTruthy();
    expect(panel.getByText("The web: on to off")).toBeTruthy();
    expect(panel.getByText("At (India time): 09:00 to 07:00")).toBeTruthy();
    expect(panel.getByText(/^Asha, /)).toBeTruthy();
  });

  it("says when it last ran in India time", () => {
    const now = new Date("2026-12-25T06:00:00Z");
    expect(lastRunAt("2026-12-25T03:30:00Z", now)).toBe("today at 09:00");
    // 01:00 in India, still the 24th in UTC.
    expect(lastRunAt("2026-12-24T19:30:00Z", now)).toBe("today at 01:00");
    expect(lastRunAt("2026-12-24T03:30:00Z", now)).toBe("yesterday at 09:00");
    expect(lastRunAt("2026-12-21T03:30:00Z", now)).toBe("on 21 Dec at 09:00");
  });

  it("runs read in plain words on their own page, and Run now starts one", async () => {
    generatorApi.runs.current = {
      ...noRuns,
      runs: [
        {
          id: "r1",
          trigger: "schedule",
          requestedBy: null,
          status: "skipped",
          stopReason: "queue_full",
          capUsd: 0,
          spendUsd: null,
          maxDrafts: 0,
          inputCounts: {},
          startedAt: "2026-12-14T03:30:00Z",
          finishedAt: "2026-12-14T03:30:00Z",
          written: 0,
        },
      ],
      openDrafts: 5,
    };
    generatorApi.runNow.mockReturnValue({ unwrap: () => Promise.resolve({ status: "running" }) });
    const view = openAgent({ enabled: true });
    expect(screen.getByRole("link", { name: "All runs" })).toHaveAttribute(
      "href",
      "/product-hub/settings/agent/runs",
    );
    fireEvent.click(screen.getByTestId("hub-agent-run-now"));
    await waitFor(() => expect(generatorApi.runNow).toHaveBeenCalled());
    expect(await screen.findByText(/^Started\./)).toBeTruthy();
    view.unmount();
    render(
      <MemoryRouter>
        <HubAgentRuns />
      </MemoryRouter>,
    );
    expect(screen.getByText("Skipped: the PRDs waiting are at the limit")).toBeTruthy();
    expect(screen.queryByText(/queue_full/)).toBeNull();
    expect(screen.getByText(/5 of 5 waiting on a decision/)).toBeTruthy();
  });

  it("a run's report lists PRDs written and not written", () => {
    generatorApi.run.current = {
      id: "r1",
      trigger: "manual",
      requestedBy: { userId: 3, name: "Me" },
      status: "finished",
      stopReason: "drafts_written",
      capUsd: 7.5,
      spendUsd: 1.2,
      maxDrafts: 5,
      inputCounts: { notes: 12, opportunities: 30 },
      startedAt: "2026-12-14T03:30:00Z",
      finishedAt: "2026-12-14T03:40:00Z",
      report: {
        dropped: [
          {
            themeKey: "bulk",
            reason: "below the evidence bar (1 signals, 1 from people's notes; needs 2 and 1)",
            by: "gate",
          },
          { themeKey: "x", reason: "a note signal whose sourceRef is not its note", by: "gate" },
        ],
        watching: [],
      },
      drafts: [
        {
          id: "d1",
          themeKey: "setup",
          title: "Shorter first-run setup",
          summary: "",
          state: "asking",
          dropReason: null,
          signalMix: { notes: 2, web: 1 },
          exploration: false,
          code: null,
        },
      ],
    };
    render(
      <MemoryRouter initialEntries={["/r/r1"]}>
        <Routes>
          <Route path="/r/:id" element={<HubAgentRunPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getAllByTestId("hub-agent-run-draft")).toHaveLength(1);
    expect(screen.getByText("1 PRD written")).toBeTruthy();
    expect(screen.getByText("2 notes, 1 web page")).toBeTruthy();
    // The Hub's own checks read in plain words, never their internal detail.
    expect(screen.getByText("Too little evidence")).toBeTruthy();
    expect(screen.getByText("It didn't pass the Hub's checks on its sources")).toBeTruthy();
    expect(screen.queryByText(/sourceRef/)).toBeNull();
  });

  it("a PRD accepted from the Hub agent's PRD reads as its written PRD, with no interview", async () => {
    const { showsAsDocument } = await import("../roadmap/PrdDocument");
    const o = (generatedDraftId: string | null) => ({ code: "OPP-1", generatedDraftId }) as never;
    expect(showsAsDocument(o("d1"), false)).toBe(true);
    // Toggle off: an Opportunity no draft became stays as it was.
    expect(showsAsDocument(o(null), false)).toBe(false);
    expect(showsAsDocument(o(null), true)).toBe(true);
  });
});

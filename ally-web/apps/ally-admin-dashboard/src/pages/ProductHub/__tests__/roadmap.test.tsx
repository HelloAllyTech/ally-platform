import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

/** Chunk 08: the Roadmap feed, its preview, an Opportunity's page and a document. */
const api = vi.hoisted(() => ({
  roadmap: { current: undefined as unknown },
  roadmapError: { current: false },
  opportunity: { current: undefined as unknown },
  opportunityError: { current: undefined as undefined | { status: unknown } },
  refetchOpportunity: vi.fn(),
  doc: { current: undefined as unknown },
  prd: { current: undefined as unknown },
  prdSkipped: { current: [] as boolean[] },
  add: vi.fn(),
  options: { current: undefined as unknown },
  optionsSkipped: { current: [] as boolean[] },
  act: vi.fn(),
  order: vi.fn(),
  choose: vi.fn(),
  me: { current: null as number | null },
  interview: { current: undefined as unknown },
  prdDoc: { current: undefined as unknown },
  prdDocArgs: { current: [] as unknown[] },
  writePrd: vi.fn(),
  editPrd: vi.fn(),
  reviewPrd: vi.fn(),
}));
// The PRD row reads the idea's interview to say which section is being interviewed (12-10).
// 12-15: a Hub-born Opportunity's page has its chat beside the PRD; its own suite covers the chat.
vi.mock("../home/OpportunityChat", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/OpportunityChat")>()),
  OpportunityChat: () => <div data-testid="workspace-chat-mock" />,
  OpportunityChatComposer: () => null,
}));
vi.mock("../home/IdeaInterview", async importOriginal => ({
  ...(await importOriginal<typeof import("../home/IdeaInterview")>()),
  IdeaInterview: () => null,
}));
vi.mock("@api/productHubIdeas", async importOriginal => ({
  ...(await importOriginal<typeof import("@api/productHubIdeas")>()),
  useGetHubIdeaQuery: () => ({ data: undefined }),
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: (_id: string, o?: { skip?: boolean }) => ({
    data: o?.skip ? undefined : api.interview.current,
    isLoading: false,
  }),
}));
// Chunk 10c: the top-bar search and the activity log read the front door.
vi.mock("@api/productHubFrontDoor", () => ({
  useSearchHubQuery: () => ({
    data: { query: "", results: [] },
    isFetching: false,
    isError: false,
  }),
  useGetHubIdeaActivityQuery: () => ({ data: { items: [] }, isLoading: false, isError: false }),
  useGetHubOpportunityActivityQuery: () => ({
    data: { items: [] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "?", userId: api.me.current }),
  initialsOf: (n: string) => n.slice(0, 2).toUpperCase(),
}));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubRoadmapQuery: () => ({
    data: api.roadmap.current,
    isLoading: false,
    isError: api.roadmapError.current,
    refetch: vi.fn(),
  }),
  useGetHubOpportunityQuery: () => ({
    // RTK keeps `data` from the last code; the page must read `currentData` (audit #2).
    data: api.opportunity.current ?? opportunity(),
    currentData: api.opportunityError.current ? undefined : api.opportunity.current,
    isLoading: false,
    isFetching: false,
    isError: !!api.opportunityError.current,
    error: api.opportunityError.current,
    refetch: api.refetchOpportunity,
  }),
  useGetHubOpportunityDocumentQuery: () => ({
    data: api.doc.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubOpportunityPrdQuery: (_code: string, o: { skip?: boolean }) => {
    api.prdSkipped.current.push(!!o?.skip);
    return {
      data: o?.skip ? undefined : api.prd.current,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useAddHubSectionMutation: () => [api.add, { isLoading: false }],
  // Chunk 10p: the PRD as a written document.
  useGetHubPrdDocumentQuery: (args: unknown) => {
    api.prdDocArgs.current.push(args);
    return {
      data: api.prdDoc.current,
      isLoading: api.prdDoc.current === undefined,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useWriteHubPrdDocumentMutation: () => [api.writePrd, { isLoading: false }],
  useEditHubPrdSectionMutation: () => [api.editPrd, { isLoading: false }],
  useReviewHubPrdSectionMutation: () => [api.reviewPrd, { isLoading: false }],
  useGetHubLeaderOptionsQuery: (_code: string, o: { skip?: boolean }) => {
    api.optionsSkipped.current.push(!!o?.skip);
    return { data: o?.skip ? undefined : api.options.current, isLoading: false };
  },
  useChooseHubLeaderMutation: () => [api.choose, { isLoading: false }],
  // Chunk 10d's lifecycle hooks; covered in parity.test.tsx.
  useGetHubGoalsQuery: () => ({ data: { goals: [] } }),
  usePatchHubOpportunityMutation: () => [vi.fn(), { isLoading: false }],
  useHubOpportunityActionMutation: () => [api.act, { isLoading: false }],
  useOrderHubOpportunityMutation: () => [api.order, { isLoading: false }],
  useGetHubPeopleQuery: () => ({ data: { people: [] } }),
  useGetHubCommentsQuery: () => ({ data: { comments: [] } }),
  usePostHubCommentMutation: () => [vi.fn(), { isLoading: false }],
  // 12-15: Send to Builder; covered in parity.test.tsx.
  useGetHubBuilderOptionsQuery: () => ({
    data: { repos: [], proposed: [], mayBuild: true, linked: null },
    isLoading: false,
  }),
  useSendHubToBuilderMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("../../../api/roadmapV2", () => ({
  useGetRoadmapItemQuery: () => ({ data: undefined, isError: false }),
  usePatchRoadmapItemMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("react-redux", async orig => ({
  ...(await orig<typeof import("react-redux")>()),
  useDispatch: () => vi.fn(),
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { RoadmapBoard } = await import("../roadmap/RoadmapBoard");
const { OpportunityOrder } = await import("../roadmap/OpportunityOrder");
const { OpportunityPage } = await import("../roadmap/OpportunityPage");
const { DocumentPage } = await import("../roadmap/DocumentPage");

const row = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0142",
  title: "Faster session notes",
  type: "Feature",
  area: "Scribe",
  status: "needs_leader",
  leader: null,
  pieces: { locked: 3, needed: 3 },
  becameAt: "2026-12-07T10:00:00Z",
  updatedAt: "2026-12-07T10:00:00Z",
  ...over,
});

const section = (over: Record<string, unknown> = {}) => ({
  pieceKey: "opportunity_case",
  ideaPieceId: "ip-case",
  label: "Problem & evidence",
  needed: true,
  requirement: "required",
  addable: false,
  state: "locked",
  lockedAt: "2026-12-07T10:00:00Z",
  met: 2,
  total: 2,
  addLabel: null,
  canAdd: false,
  ...over,
});

const prdDoc = () => ({
  code: "OPP-0142",
  title: "Faster session notes",
  sections: [
    {
      code: "OPP-0142",
      title: "Faster session notes",
      pieceKey: "opportunity_case",
      pieceName: "Opportunity case",
      label: "Problem & evidence",
      state: "locked",
      lockedAt: "2026-12-07T10:00:00Z",
      criteriaVersion: 2,
      met: 1,
      total: 1,
      sections: [
        {
          key: "who",
          label: "Names who it affects",
          check: "A named group.",
          required: true,
          verdict: "met",
          evidence: [
            {
              kind: "answer",
              grade: "met",
              text: "Counsellors writing notes after each session.",
              sourceLabel: null,
              sourceRef: null,
              by: "Ravi Kumar",
              at: "2026-12-06T10:00:00Z",
              counts: true,
            },
          ],
        },
      ],
    },
  ],
  fileName: "OPP-0142-prd.md",
  markdown: "# OPP-0142 · Faster session notes\n\n## PRD\n\n### Problem & evidence",
});

/** Chunk 10p: the PRD as a written document, version 2 of 2. */
const writtenPrd = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0142",
  ideaId: "i1",
  status: "ready",
  writing: false,
  failed: null,
  versions: [
    {
      version: 2,
      writtenAt: "2026-12-10T10:00:00Z",
      label: "all sections locked",
      author: { kind: "hub", name: null },
      changeSummary: null,
    },
    {
      version: 1,
      writtenAt: "2026-12-09T10:00:00Z",
      label: "Problem & evidence locked",
      author: { kind: "hub", name: null },
      changeSummary: null,
    },
  ],
  latest: 2,
  canEdit: true,
  version: {
    version: 2,
    writtenAt: "2026-12-10T10:00:00Z",
    label: "all sections locked",
    content: {
      summary: {
        text: "Counsellors spend twenty minutes on notes after each session.",
        sources: ["a1"],
      },
      problem: {
        who: { text: "Counsellors who write notes after a session.", sources: ["a1"] },
        pain: { text: "Notes take over 20 minutes.", sources: ["an1"] },
        whyNow: null,
      },
      goal: {
        text: { text: "Notes in under five minutes.", sources: ["a1"] },
        decision: {
          name: "Asha",
          bet: "NGOs bear running costs",
          at: "2026-12-09T10:00:00Z",
          sources: ["d1"],
        },
        wontDo: null,
      },
      scope: {
        in: [{ text: "Drafting notes from the transcript.", sources: ["a1"] }],
        out: [{ text: "Billing.", sources: ["a1"] }],
      },
      userStory: null,
      acceptance: [{ text: "A draft appears after the session.", sources: ["a1"] }],
      success: {
        target: { text: "Median time on notes drops by half.", sources: ["a1"] },
        baseline: {
          label: "minutes per note, last 30 days",
          bars: [
            { label: "English", value: 12 },
            { label: "Hindi", value: 24 },
          ],
          sources: ["an1"],
        },
      },
      evidence: {
        header: "Two sources",
        items: [{ text: "Notes take 21 minutes on average.", sources: ["an1"] }],
      },
      openQuestions: [{ text: "Tamil has no data yet.", sources: ["a1"] }],
    },
    evidenceToGather: [] as string[],
    checks: 9,
    pieces: 2,
    sectionSources: {
      summary: ["a1"],
      problem: ["a1", "an1"],
      goal: ["a1", "d1"],
      scope: ["a1"],
      userStory: [],
      acceptance: ["a1"],
      success: ["a1", "an1"],
      evidence: ["an1"],
      openQuestions: ["a1"],
    },
    sources: {
      a1: { label: "Your answer, 9 Dec", href: null, kind: "answer" },
      an1: {
        label: "Analytics · Notes time, 30 days",
        href: "/analytics?page=scribe",
        kind: "analytics",
      },
      d1: { label: "Asha's decision, 9 Dec", href: null, kind: "decision" },
    },
    sectionMarkdown: {
      summary: "Counsellors spend twenty minutes on notes after each session.",
      problem: "**Who is affected.** Counsellors who write notes after a session.",
      goal: "Notes in under five minutes.",
      scope: "**In scope**\n\n- Drafting notes from the transcript.",
      userStory: "",
      acceptance: "1. A draft appears after the session.",
      success: "> Median time on notes drops by half.",
      evidence: "1. Notes take 21 minutes on average.",
      openQuestions: "- Tamil has no data yet.",
    },
    edits: {} as Record<string, unknown>,
    proposals: {} as Record<string, unknown>,
  },
  beingUpdated: [] as string[],
  sections: [
    ["summary", "Summary"],
    ["problem", "Problem"],
    ["goal", "Goal and strategy fit"],
    ["scope", "Scope"],
    ["userStory", "User story"],
    ["acceptance", "Acceptance criteria"],
    ["success", "How we'll know it worked"],
    ["evidence", "Evidence"],
    ["openQuestions", "Open questions"],
  ].map(([key, heading]) => ({
    key,
    heading,
    waitingOn: key === "userStory" ? { label: "Requirements & scope", added: true } : null,
  })),
  pieces: [],
  fileName: "OPP-0142-prd.md",
  markdown: "# OPP-0142 · Faster session notes\n\nVersion 2",
  ...over,
});

const opportunity = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0142",
  ideaId: "i1",
  title: "Faster session notes",
  type: "Feature",
  area: "Scribe",
  status: "needs_leader",
  becameAt: "2026-12-07T10:00:00Z",
  lockedAt: "2026-12-07T10:00:00Z",
  case: "Counsellors spend twenty minutes on notes after each session.",
  evidence: [
    { key: "sources", value: 4, label: "sources behind the case" },
    { key: "similar_ideas", value: 2, label: "similar ideas" },
    { key: "people_raised", value: 3, label: "people raised it" },
  ],
  shapedBy: {
    people: [
      { userId: 1, name: "Asha Rao", raisedIt: true },
      { userId: 9, name: "Ravi Kumar", raisedIt: false },
    ],
    answers: 7,
    days: 5,
  },
  leader: {
    current: null,
    chosenBy: null,
    chosenAt: null,
    decider: { userId: 1, name: "Asha Rao", reason: "idea_owner" },
    canChoose: true,
    asBackup: false,
  },
  documents: [
    {
      pieceKey: "opportunity_case",
      name: "Opportunity case",
      state: "locked",
      lockedAt: "2026-12-07T10:00:00Z",
      met: 2,
      total: 2,
    },
    {
      pieceKey: "engineering",
      name: "Engineering doc",
      state: "locked",
      lockedAt: "2026-12-07T10:00:00Z",
      met: 3,
      total: 3,
    },
  ],
  prd: {
    title: "PRD",
    sections: [
      section({ pieceKey: "opportunity_case", label: "Problem & evidence", met: 2, total: 2 }),
      section({
        pieceKey: "prd",
        ideaPieceId: "ip-prd",
        label: "Requirements & scope",
        needed: false,
        requirement: "optional",
        addable: true,
        state: "open",
        lockedAt: null,
        met: 0,
        total: 4,
        addLabel: "Add requirements & scope",
        canAdd: true,
      }),
    ],
  },
  decisions: [
    {
      name: "Ravi Kumar",
      question: "How long do notes take?",
      answer: "Over 20 minutes",
      piece: "Opportunity case",
      at: "2026-12-06T10:00:00Z",
    },
  ],
  answersCount: 7,
  log: [{ kind: "generated", actor: null, detail: {}, at: "2026-12-07T10:00:00Z" }],
  ...over,
});

const openChecks = () =>
  fireEvent.click(screen.getByRole("button", { name: /How it was decided/ }));
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/roadmap" element={<RoadmapBoard />} />
        <Route path="/product-hub/roadmap/:code" element={<OpportunityPage />} />
        <Route path="/product-hub/roadmap/:code/prd" element={<DocumentPage />} />
        <Route path="/product-hub/roadmap/:code/documents/:pieceKey" element={<DocumentPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  api.interview.current = undefined;
  api.roadmap.current = undefined;
  api.roadmapError.current = false;
  api.opportunity.current = opportunity();
  api.opportunityError.current = undefined;
  api.refetchOpportunity.mockReset();
  api.doc.current = undefined;
  api.prd.current = prdDoc();
  api.prdSkipped.current = [];
  api.prdDoc.current = writtenPrd();
  api.prdDocArgs.current = [];
  api.writePrd.mockReset();
  api.editPrd.mockReset();
  api.reviewPrd.mockReset();
  api.add.mockReset();
  api.options.current = {
    people: [
      {
        userId: 9,
        name: "Ravi Kumar",
        suggested: true,
        why: "answered 1 question",
        current: false,
      },
      { userId: 4, name: "Meera Iyer", suggested: false, why: null, current: false },
    ],
  };
  api.optionsSkipped.current = [];
  api.choose.mockReset();
  api.me.current = null;
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("Roadmap feed", () => {
  it("says there are no Opportunities yet", () => {
    api.roadmap.current = { items: [], counts: { all: 0, needsLeader: 0, revisiting: 0 } };
    renderAt("/product-hub/roadmap");
    expect(screen.getByTestId("hub-roadmap-empty").textContent).toMatch(/No Opportunities yet/);
  });

  const board = () => {
    api.me.current = 9;
    api.roadmap.current = {
      items: [
        row({ leader: { userId: 9, name: "Ravi Kumar" } }),
        row({ code: "OPP-0141", title: "Export reports", stage: "building" }),
        row({ code: "OPP-0140", title: "Old one", stage: "archived" }),
        ...[1, 2, 3].map(n => row({ code: `OPP-010${n}`, title: `More ${n}` })),
      ],
      counts: { all: 6, needsLeader: 5, revisiting: 0 },
    };
  };

  it("on a phone names the columns as tabs with their counts, and a tab goes to its column (12-15)", () => {
    board();
    renderAt("/product-hub/roadmap");
    const strip = screen.getByTestId("hub-board-phone-tabs");
    expect(strip.className).toMatch(/md:hidden/);
    const tabs = within(strip).getAllByRole("tab");
    expect(tabs.map(t => t.textContent)).toContain("Opportunity4");
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    const scroller = screen.getByTestId("hub-board-columns");
    scroller.scrollTo = vi.fn();
    const building = tabs.find(t => t.textContent?.startsWith("Building")) as HTMLElement;
    fireEvent.click(building);
    expect(scroller.scrollTo).toHaveBeenCalled();
    expect(building.getAttribute("aria-selected")).toBe("true");
  });

  it("12-15: carries the Hub's search at the end of its filters, and a phone's under them", () => {
    board();
    renderAt("/product-hub/roadmap");
    const bar = screen.getByRole("group", { name: "Show as" }).parentElement as HTMLElement;
    expect(within(bar).getByTestId("hub-search")).toBeTruthy();
    const phone = screen.getByTestId("hub-search-phone");
    expect(phone.parentElement?.className).toMatch(/(^| )md:hidden( |$)/);
    // Not focused on arrival: the phone field waits for a tap.
    expect(document.activeElement).not.toBe(within(phone).getByRole("combobox"));
  });

  it("shows each Opportunity on the board in its stage's column (revamp R4a)", () => {
    board();
    renderAt("/product-hub/roadmap");
    const toBuild = screen.getByTestId("hub-board-to_build");
    expect(toBuild.textContent).toMatch(/Opportunity4/);
    // Three cards, then "+ 1 more" opens the rest.
    expect(within(toBuild).getAllByTestId("hub-board-card")).toHaveLength(3);
    fireEvent.click(within(toBuild).getByRole("button", { name: "+ 1 more" }));
    expect(within(toBuild).getAllByTestId("hub-board-card")).toHaveLength(4);
    expect(within(toBuild).getAllByTestId("hub-board-card")[0].textContent).toMatch(/You/);
    expect(screen.getByTestId("hub-board-building").textContent).toMatch(/Export reports/);
    // Closed stays hidden until asked for.
    expect(screen.queryByText("Old one")).toBeNull();
    expect(screen.queryByTestId("hub-board-closed")).toBeNull();
    fireEvent.click(screen.getByLabelText("Show closed"));
    expect(screen.getByTestId("hub-board-closed").textContent).toMatch(/Old one/);
  });

  it("has no New Opportunity button: every Opportunity starts as an idea (HP11)", () => {
    board();
    renderAt("/product-hub/roadmap");
    expect(screen.queryByTestId("hub-new-opportunity")).toBeNull();
  });

  it("filters by leader, and lists them as a table", async () => {
    board();
    renderAt("/product-hub/roadmap?view=list");
    expect(screen.getAllByTestId("hub-roadmap-row")).toHaveLength(5);
    expect(screen.getByText("5 of 6 · Closed hidden")).toBeTruthy();
    await pickOption(screen.getByRole("combobox", { name: "Leader" }), "You");
    await waitFor(() => expect(screen.getAllByTestId("hub-roadmap-row")).toHaveLength(1));
    const rows = screen.getAllByTestId("hub-roadmap-row");
    expect(rows[0].textContent).toMatch(/Faster session notes.*OPP-0142.*Opportunity.*You/);
  });

  it("a card or a row opens the Opportunity's page, and an old ?open= link goes there (12-24)", () => {
    board();
    const { unmount } = renderAt("/product-hub/roadmap");
    const href = () =>
      screen.getByRole("link", { name: /Faster session notes/ }).getAttribute("href");
    expect(href()).toBe("/product-hub/roadmap/OPP-0142");
    unmount();
    const list = renderAt("/product-hub/roadmap?view=list");
    expect(href()).toBe("/product-hub/roadmap/OPP-0142");
    list.unmount();
    renderAt("/product-hub/roadmap?open=OPP-0142");
    expect(screen.queryByTestId("hub-roadmap-board")).toBeNull();
    expect(screen.getByTestId("opportunity-page")).toBeTruthy();
  });

  it("revamp R4b: Accepted for building and days in a column; ideas are not on the Roadmap (12-22)", () => {
    api.me.current = 9;
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    api.roadmap.current = {
      items: [
        row({ stage: "accepted", stageSince: daysAgo(8), leader: { userId: 9, name: "Ravi" } }),
        row({ code: "OPP-0141", title: "Export reports", stageSince: daysAgo(2) }),
        row({
          code: "OPP-0130",
          title: "Shipped long ago",
          stage: "released",
          releasedAt: daysAgo(60),
        }),
      ],
      ideas: {
        inInterview: [
          {
            id: "i1",
            title: "Notes vanish",
            owner: { userId: 4, name: "Asha Rao" },
            since: daysAgo(4),
          },
        ],
        notStarted: 12,
      },
      counts: { all: 3, needsLeader: 1, revisiting: 0 },
    };
    renderAt("/product-hub/roadmap");
    // An older ally-be still sends its ideas; none of them shows.
    expect(
      [...screen.getByTestId("hub-board-columns").children].map(e => e.getAttribute("data-testid")),
    ).toEqual([
      "hub-board-to_build",
      "hub-board-accepted",
      "hub-board-building",
      "hub-board-released",
    ]);
    expect(screen.queryByText("Notes vanish")).toBeNull();
    expect(screen.queryByText(/Not started/)).toBeNull();
    const accepted = screen.getByTestId("hub-board-accepted");
    expect(accepted.textContent).toMatch(/Faster session notes.*You.*8d/);
    // Over 7 days in its column: amber.
    expect(within(accepted).getByTestId("hub-board-days").className).toContain("warning");
    expect(screen.getByTestId("hub-board-to_build").textContent).toMatch(/Export reports.*2d/);
    // 12-15: every release sits in Released, however long ago, dated by its release.
    expect(screen.getByTestId("hub-board-released").textContent).toMatch(/Shipped long ago/);
  });

  it("12-25: the first column shows only while something was moved back into it, whatever the filter", () => {
    api.me.current = 9;
    const accepted = row({ stage: "accepted", leader: { userId: 9, name: "Ravi" } });
    api.roadmap.current = { items: [accepted], counts: { all: 1, needsLeader: 0, revisiting: 0 } };
    const { unmount } = renderAt("/product-hub/roadmap");
    const columns = () =>
      [...screen.getByTestId("hub-board-columns").children].map(e => e.getAttribute("data-testid"));
    expect(columns()).toEqual(["hub-board-accepted", "hub-board-building", "hub-board-released"]);
    unmount();
    api.roadmap.current = {
      items: [accepted, row({ code: "OPP-0141", title: "Moved back" })],
      counts: { all: 2, needsLeader: 1, revisiting: 0 },
    };
    renderAt("/product-hub/roadmap?leader=me");
    expect(columns()[0]).toBe("hub-board-to_build");
    expect(screen.getByText("Moved back, not being built yet")).toBeTruthy();
  });

  it("12-15: Released holds every release, newest release first; Closed only the rest", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    api.roadmap.current = {
      items: [
        // An imported old-Roadmap release: no stage history, only its release date.
        row({ code: "OPP-0001", title: "Old import", stage: "released", releasedAt: daysAgo(400) }),
        row({ code: "OPP-0002", title: "Last week", stage: "released", releasedAt: daysAgo(7) }),
        row({ code: "OPP-0003", title: "Undated", stage: "released" }),
        row({ code: "OPP-0004", title: "Yesterday", stage: "released", releasedAt: daysAgo(1) }),
        row({ code: "OPP-0005", title: "Last year", stage: "released", releasedAt: daysAgo(300) }),
        row({ code: "OPP-0006", title: "Dropped", stage: "not_pursuing" }),
        row({ code: "OPP-0007", title: "Shelved", stage: "archived" }),
        row({ code: "OPP-0008", title: "Moving", stageSince: daysAgo(3) }),
      ],
      counts: { all: 8, needsLeader: 1, revisiting: 0 },
    };
    renderAt("/product-hub/roadmap");
    const released = screen.getByTestId("hub-board-released");
    const titles = () =>
      within(released)
        .getAllByTestId("hub-board-card")
        .map(c => c.textContent?.match(/^(Old import|Last week|Undated|Yesterday|Last year)/)?.[1]);
    expect(titles()).toEqual(["Yesterday", "Last week", "Last year"]);
    fireEvent.click(within(released).getByRole("button", { name: "+ 2 more" }));
    expect(titles()).toEqual(["Yesterday", "Last week", "Last year", "Old import", "Undated"]);
    expect(released.textContent).toMatch(/Live, newest first/);
    // An old release carries its year; a released item without a leader is not flagged red.
    const old = within(released).getAllByTestId("hub-board-card")[3];
    expect(old.textContent).toMatch(
      new RegExp(String(new Date(Date.now() - 400 * 86_400_000).getFullYear())),
    );
    expect(within(released).getAllByText("No leader yet")[0].className).not.toContain(
      "destructive",
    );
    // Closed is only Not pursuing and Archived.
    fireEvent.click(screen.getByLabelText("Show closed"));
    const closed = screen.getByTestId("hub-board-closed");
    expect(within(closed).getAllByTestId("hub-board-card")).toHaveLength(2);
    expect(closed.textContent).toMatch(/Not pursuing or archived/);
  });

  it("12-15: the list puts work in flight first, then releases newest first", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    api.roadmap.current = {
      items: [
        row({ code: "OPP-0001", title: "Old import", stage: "released", releasedAt: daysAgo(400) }),
        row({
          code: "OPP-0002",
          title: "Fresh release",
          stage: "released",
          releasedAt: daysAgo(2),
        }),
        row({ code: "OPP-0003", title: "Moving", stageSince: daysAgo(3) }),
        row({ code: "OPP-0004", title: "Dropped", stage: "archived" }),
      ],
      counts: { all: 4, needsLeader: 1, revisiting: 0 },
    };
    renderAt("/product-hub/roadmap?view=list");
    const rows = screen.getAllByTestId("hub-roadmap-row").map(r => r.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatch(/^Moving.*3/);
    expect(rows[1]).toMatch(/^Fresh release/);
    expect(rows[2]).toMatch(/^Old import/);
    expect(screen.getByText("3 of 4 · Closed hidden")).toBeTruthy();
  });

  it("says so when the Roadmap fails to load", () => {
    api.roadmapError.current = true;
    renderAt("/product-hub/roadmap");
    expect(screen.getByRole("alert").textContent).toContain("didn't load");
  });

  it("shows the Opportunity in full: case, PRD and the leader, with no way back", () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    const page = screen.getByTestId("opportunity-page");
    // Chunk 10p: the PRD is the page's document, and its sections sit in the right column.
    for (const id of ["prd-document", "opportunity-leader", "prd-sections-card"])
      expect(within(page).getByTestId(id)).toBeTruthy();
    // Board D: the shared card at the top of the right column, the suggestion picked.
    const leader = within(page).getByTestId("opportunity-leader");
    expect(within(leader).getByTestId("decision-question").textContent).toBe("Who leads OPP-0142?");
    const ravi = within(leader).getByRole("radio", { name: /Ravi Kumar/ });
    expect(ravi.getAttribute("aria-checked")).toBe("true");
    expect(within(ravi).getByText("Recommended")).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Make Ravi Kumar the leader" })).toBeTruthy();
    // Board F §4: the decision log folds behind "How it was decided".
    expect(within(page).getByTestId("opportunity-decisions-summary").textContent).toBe(
      "Each check with its answers and sources, and the decision log",
    );
    // The list is beside it: no "back".
    expect(within(page).queryByText(/← /)).toBeNull();
  });

  it("shows how it was decided on this page, check by check, for everyone (12-24)", () => {
    api.me.current = 9;
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: /How it was decided/ }));
    expect(
      within(screen.getByTestId("opportunity-checks")).getByText("Problem & evidence"),
    ).toBeTruthy();
    // The interview itself is the idea's: only for the person who raised it.
    expect(screen.queryByTestId("opportunity-how-decided")).toBeNull();
  });

  it("without an interviewed PRD, links to the interview for the person who raised it only", () => {
    api.me.current = 1;
    const noDoc = opportunity();
    noDoc.prd.sections[0] = { ...noDoc.prd.sections[0], needed: false };
    api.opportunity.current = noDoc;
    const { unmount } = renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: /How it was decided/ }));
    expect(screen.getByTestId("opportunity-how-decided").getAttribute("href")).toBe(
      "/product-hub/ideas/i1",
    );
    unmount();
    api.me.current = 9;
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: /How it was decided/ }));
    expect(screen.queryByTestId("opportunity-how-decided")).toBeNull();
  });

  it("makes the suggested person the leader in one click", async () => {
    api.choose.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: "Make Ravi Kumar the leader" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ravi Kumar leads it now"));
    expect(api.choose).toHaveBeenCalledWith({ code: "OPP-0142", leaderUserId: 9 });
  });
});

describe("The Roadmap in order (12-23)", () => {
  const placed = (n: number, position: number, over: Record<string, unknown> = {}) =>
    row({
      code: `OPP-000${n}`,
      title: `Item ${n}`,
      stage: "to_build",
      order: { position, reason: `Reason ${n}.`, setBy: null, at: null },
      ...over,
    });
  const asha = { userId: 8, name: "Asha" };
  const show = (query: string, canOrder = true) => {
    api.order.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ ok: true }) });
    api.roadmap.current = {
      items: [
        placed(1, 3, { leader: asha }),
        placed(2, 1),
        placed(3, 2, { leader: asha }),
        row({ code: "OPP-0009", title: "Done", stage: "released", order: null }),
      ],
      counts: {},
      canOrder,
    };
    return render(
      <MemoryRouter initialEntries={[`/hub/roadmap${query}`]}>
        <RoadmapBoard />
      </MemoryRouter>,
    );
  };

  it("numbers what comes first, and a leader's own list counts from 1", () => {
    const { unmount } = show("");
    const cards = () =>
      within(screen.getByTestId("hub-board-to_build"))
        .getAllByTestId("hub-board-card")
        .map(x => x.textContent);
    const places = () => screen.getAllByTestId("hub-board-place").map(x => x.textContent);
    expect(cards()[0]).toContain("Item 2");
    expect(places()).toEqual(["1", "2", "3"]);
    unmount();
    show("?leader=8");
    expect(cards()[0]).toContain("Item 3");
    expect(places()).toEqual(["1", "2"]);
  });

  it("lists them in that order with the reason", () => {
    show("?view=list");
    const rows = screen.getAllByTestId("hub-roadmap-row").map(r => r.textContent);
    expect(rows[0]).toContain("Item 2");
    expect(rows[0]).toContain("Reason 2.");
    expect(rows[3]).toContain("Done");
  });

  it("a product owner picks its place on its page; others only read why it is there (12-24)", async () => {
    show("").unmount();
    const { unmount } = render(<OpportunityOrder code="OPP-0003" />);
    const row = screen.getByTestId("opportunity-order");
    expect(row.textContent).toContain("of 3 open");
    expect(row.textContent).toContain("Placed by the Hub agent: Reason 3.");
    const pick = within(row).getByRole("combobox", { name: "Order" });
    expect(pick.textContent).toBe("2");
    await userEvent.click(pick);
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["1", "2", "3"]);
    await userEvent.click(screen.getByRole("option", { name: "1" }));
    await waitFor(() => expect(api.order).toHaveBeenCalledWith({ code: "OPP-0003", position: 1 }));
    unmount();
    show("", false).unmount();
    render(<OpportunityOrder code="OPP-0003" />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByTestId("opportunity-order").textContent).toContain("2of 3 open");
  });
});

describe("An Opportunity's page", () => {
  it("on a phone opens on the PRD, with the chat one tap away (12-24)", () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    const tabs = within(screen.getByTestId("workspace-pane-switch")).getAllByRole("tab");
    expect(tabs.map(t => t.textContent)).toEqual(["PRD", "Chat"]);
    expect(screen.getByTestId("workspace-pane-switch").className).toMatch(/lg:hidden/);
    const chat = () => screen.getByTestId("workspace-chat").className;
    // The PRD is on the left and the chat on the right, as on the idea page (12-23).
    expect(
      screen
        .getByTestId("workspace-prd")
        .compareDocumentPosition(screen.getByTestId("workspace-chat")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const prd = () => screen.getByTestId("workspace-prd").className;
    expect(prd()).toMatch(/^flex /);
    expect(chat()).toMatch(/^hidden /);
    // Both always side by side on a wide screen.
    expect(prd()).toMatch(/lg:flex/);
    fireEvent.click(tabs[1]);
    expect(chat()).toMatch(/^flex /);
    expect(prd()).toMatch(/^hidden /);
    // A suggestion's "Show it" in the chat switches back to the PRD.
    act(() => {
      window.dispatchEvent(new Event("hub:show-prd"));
    });
    expect(prd()).toMatch(/^flex /);
  });

  it("never shows another Opportunity under a code it couldn't find, and offers no retry (audit #2, #4)", () => {
    api.opportunityError.current = { status: 404 };
    renderAt("/product-hub/roadmap/OPP-0999");
    expect(screen.getByTestId("opportunity-error").textContent).toBe(
      "We couldn't find OPP-0999 on the Roadmap.",
    );
    expect(screen.queryByText("Faster session notes")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("calls a failed load a failed load, and lets me try again (audit #4)", () => {
    api.opportunityError.current = { status: "FETCH_ERROR" };
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByTestId("opportunity-error").textContent).toBe(
      "Couldn't load this Opportunity.",
    );
    expect(screen.queryByText(/isn't on the Roadmap/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(api.refetchOpportunity).toHaveBeenCalled();
  });

  it("lets the chooser pick someone else, and shows the server's refusal", async () => {
    api.choose.mockReturnValue({
      unwrap: () =>
        Promise.reject({
          data: { message: "Someone changed the leader just now. Look again before you choose." },
        }),
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    // No dialog (board D): the card says why I'm choosing; typing a name finds anyone.
    const card = screen.getByTestId("opportunity-leader");
    expect(
      within(card).getByText(
        "You're choosing because it's your idea. Settings can hand this decision to the product owner.",
      ),
    ).toBeTruthy();
    fireEvent.change(within(card).getByLabelText("Someone else: type a name"), {
      target: { value: "Meera" },
    });
    fireEvent.click(within(card).getByRole("radio", { name: /Meera Iyer/ }));
    fireEvent.click(within(card).getByRole("button", { name: "Make Meera Iyer the leader" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Someone changed the leader just now. Look again before you choose.",
      ),
    );
    expect(api.choose).toHaveBeenCalledWith({ code: "OPP-0142", leaderUserId: 4 });
    // Chunk 10d: who raised it is in Details, folded until opened (board F §4).
    fireEvent.click(screen.getByRole("button", { name: /^Details/ }));
    expect(screen.getByTestId("opportunity-details").textContent).toContain("Asha Rao");
    // Its history is Activity's alone, not repeated under the Decision log (audit #26).
    expect(screen.queryByText(/^Became an Opportunity/)).toBeNull();
  });

  it("shows who we're waiting on, and asks nothing, when I don't choose", () => {
    api.opportunity.current = opportunity({
      leader: {
        current: null,
        chosenBy: null,
        chosenAt: null,
        decider: { userId: 2, name: "Dev Shah", reason: "product_owner" },
        canChoose: false,
        asBackup: false,
      },
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByText("Waiting for Dev Shah to choose its leader.")).toBeTruthy();
    expect(screen.queryByText(/the leader$/)).toBeNull();
    expect(api.optionsSkipped.current.every(Boolean)).toBe(true);
  });

  it("shows the leader and who chose them", () => {
    api.opportunity.current = opportunity({
      status: "led",
      leader: {
        current: { userId: 4, name: "Meera Iyer" },
        chosenBy: { userId: 1, name: "Asha Rao" },
        chosenAt: "2026-12-07T12:00:00Z",
        decider: { userId: 1, name: "Asha Rao", reason: "idea_owner" },
        canChoose: true,
        asBackup: false,
      },
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByText("Led by Meera Iyer")).toBeTruthy();
    expect(screen.getByText(/Chosen by Asha Rao/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change" })).toBeTruthy();
    expect(screen.queryByText(/Needs a leader/)).toBeNull();
  });
});

describe("The PRD", () => {
  it("stays one row that closes in place on an Opportunity with no idea behind it", () => {
    api.opportunity.current = opportunity({ ideaId: "" });
    renderAt("/product-hub/roadmap/OPP-0142");
    const prd = screen.getByTestId("opportunity-documents");
    expect(within(prd).getByText("PRD")).toBeTruthy();
    expect(within(prd).getByText("1 section, locked")).toBeTruthy();
    expect(screen.queryByText("Engineering doc")).toBeNull();
    const toggle = within(prd).getByRole("button", { name: /Hide the PRD/ });
    const open = screen.getByTestId("prd-expanded");
    expect(within(open).getByText("Counsellors writing notes after each session.")).toBeTruthy();
    expect(within(open).queryByText("Open full page")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.queryByTestId("prd-expanded")).toBeNull();
  });

  it("offers an optional section as Add, and adds it", async () => {
    api.add.mockReturnValue({
      unwrap: () => Promise.resolve({ added: true, started: true, pieceKey: "prd" }),
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: "Add requirements & scope" }));
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Requirements & scope added. Its interview starts on the idea page.",
      ),
    );
    expect(api.add).toHaveBeenCalledWith({ ideaId: "i1", ideaPieceId: "ip-prd" });
  });

  // Audit 12-10 #15: the section being interviewed says so, instead of sitting at "0 of N".
  it("says Interviewing… on the section whose interview is running", () => {
    const o = opportunity();
    o.prd.sections[1] = { ...o.prd.sections[1], needed: true, state: "open", met: 0, total: 5 };
    api.opportunity.current = o;
    api.interview.current = {
      ideaId: "i1",
      working: true,
      piece: { id: o.prd.sections[1].ideaPieceId, name: "Requirements & scope", state: "open" },
    };
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByText("Interviewing…")).toBeTruthy();
  });

  it("says evidence is still to come when a plan settled the evidence check (12-09)", () => {
    const plan = "Try it with five supervisors for a month; fewer than two opens changes our mind.";
    const o = opportunity();
    o.prd.sections[1] = {
      ...o.prd.sections[1],
      needed: true,
      state: "locked",
      lockedAt: "2026-12-09T10:00:00Z",
      met: 5,
      total: 5,
      evidenceToGather: [plan],
    };
    api.opportunity.current = o;
    const doc = prdDoc();
    doc.sections[0].sections.push({
      key: "independent_evidence",
      label: "Backed by evidence, or a plan to gather it",
      check: "Two sources.",
      required: true,
      verdict: "met",
      settledBy: { by: "plan", plan },
      evidence: [],
    } as (typeof doc.sections)[0]["sections"][0]);
    api.prd.current = doc;
    const written = writtenPrd();
    written.version.evidenceToGather = [plan];
    api.prdDoc.current = written;
    const { unmount } = renderAt("/product-hub/roadmap/OPP-0142");
    // In the document's Evidence and Open questions sections...
    for (const key of ["evidence", "openQuestions"])
      expect(
        within(screen.getByTestId(`prd-section-${key}`)).getByTestId("prd-evidence-to-gather")
          .textContent,
      ).toBe(`Evidence to gather: ${plan}`);
    unmount();
    // ...and in the checks, under the check.
    renderAt("/product-hub/roadmap/OPP-0142/prd");
    openChecks();
    expect(screen.getByTestId("prd-settled-independent_evidence").textContent).toBe(
      `Evidence to gather: ${plan}`,
    );
    expect(screen.queryByText(/^Backed by:/)).toBeNull();
  });

  it("an Opportunity written without an interview has no checks to show (12-24)", () => {
    api.prd.current = { ...prdDoc(), sections: [] };
    renderAt("/product-hub/roadmap/OPP-0142/prd");
    openChecks();
    expect(screen.queryByTestId("opportunity-checks")).toBeNull();
    expect(screen.queryByText("Nothing written yet.")).toBeNull();
  });

  it("says what backs the evidence check when evidence settled it", () => {
    const doc = prdDoc();
    doc.sections[0].sections.push({
      key: "independent_evidence",
      label: "Backed by evidence, or a plan to gather it",
      check: "Two sources.",
      required: true,
      verdict: "met",
      settledBy: { by: "evidence", sources: ["Analytics", "Linked idea"] },
      evidence: [],
    } as (typeof doc.sections)[0]["sections"][0]);
    api.prd.current = doc;
    renderAt("/product-hub/roadmap/OPP-0142/prd");
    openChecks();
    expect(screen.getByTestId("prd-settled-independent_evidence").textContent).toBe(
      "Backed by: Analytics; Linked idea",
    );
  });

  it("shows no Add to someone who may not add it", () => {
    const o = opportunity();
    o.prd.sections[1] = { ...o.prd.sections[1], canAdd: false };
    api.opportunity.current = o;
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.queryByRole("button", { name: "Add requirements & scope" })).toBeNull();
  });
});

describe("The PRD's old page (12-24)", () => {
  it.each(["/prd", "/documents/opportunity_case"])("%s opens the Opportunity with its PRD", end => {
    renderAt(`/product-hub/roadmap/OPP-0142${end}`);
    expect(screen.getByTestId("prd-document")).toBeTruthy();
    expect(screen.queryByText(/Back to the PRD/)).toBeNull();
  });
});

describe("The PRD document (chunk 10p)", () => {
  it("shows each written section, readable sources, the bet line, the bars and the footer", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAt("/product-hub/roadmap/OPP-0142");
    const doc = screen.getByTestId("prd-document");
    expect(
      within(screen.getByTestId("prd-section-summary")).getByText(/twenty minutes/),
    ).toBeTruthy();
    expect(within(doc).getByText("Who is affected")).toBeTruthy();
    expect(within(doc).getByText("In scope")).toBeTruthy();
    expect(within(doc).getByText("Out of scope")).toBeTruthy();
    expect(screen.getByTestId("prd-bet-line").textContent).toBe(
      "Asha accepted this as serving the “NGOs bear running costs” bet, 9 Dec.",
    );
    expect(
      within(screen.getByTestId("prd-baseline")).getByText(
        "Where it starts: minutes per note, last 30 days",
      ),
    ).toBeTruthy();
    // Chips are labels with links, never raw ids; one chip per distinct label in a section.
    const chips = screen.getAllByTestId("prd-chip").map(c => c.textContent ?? "");
    expect(chips).toContain("Your answer, 9 Dec");
    expect(chips).toContain("Analytics · Notes time, 30 days");
    expect(chips.join(" ")).not.toMatch(/\ba1\b|\ban1\b|\bd1\b/);
    expect(screen.getAllByText("Analytics · Notes time, 30 days")[0].getAttribute("href")).toBe(
      "/analytics?page=scribe",
    );
    // A section nothing settled yet says why, instead of being blank.
    expect(
      within(screen.getByTestId("prd-section-userStory")).getByTestId("prd-section-waiting")
        .textContent,
    ).toContain("Requirements & scope is still being asked");
    // 12-15: Download and the checks line sit behind the header's ⋯.
    const more = within(doc).getByTestId("prd-more");
    expect(within(more).getByTestId("prd-footer").textContent).toBe(
      "Written from 9 checks across 2 sections. Version 2, 10 Dec.",
    );
    // Closed until ⋯ is pressed; then Download is the one in the document.
    const dots = within(more).getByRole("button", { name: /^More/ });
    expect(dots.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(dots);
    expect(dots.getAttribute("aria-expanded")).toBe("true");
    expect(within(doc).getAllByRole("button", { name: "Download" })).toHaveLength(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dots.getAttribute("aria-expanded")).toBe("false");
    // Copy for Claude Code carries this version's document.
    fireEvent.click(within(doc).getAllByText("Copy for Claude Code")[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("Version 2");
  });

  it("reads another version from the Version menu", async () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    const menu = within(screen.getByTestId("prd-version-menu")).getByRole("combobox");
    await userEvent.click(menu);
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
      "2 · 10 Dec, the Hub: all sections locked",
      "1 · 9 Dec, the Hub: Problem & evidence locked",
    ]);
    await userEvent.click(screen.getByRole("option", { name: /^1 · 9 Dec/ }));
    expect(api.prdDocArgs.current.at(-1)).toEqual({ code: "OPP-0142", version: 1 });
  });

  it("says Writing the PRD… while the first version is written", () => {
    api.prdDoc.current = writtenPrd({
      status: "writing",
      version: null,
      versions: [],
      latest: null,
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByTestId("prd-state-writing").textContent).toContain("Writing the PRD…");
  });

  it("says Couldn't write the PRD, and Retry writes it", async () => {
    api.writePrd.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    api.prdDoc.current = writtenPrd({
      status: "failed",
      version: null,
      versions: [],
      latest: null,
      failed: { at: "2026-12-10T10:00:00Z", message: "Couldn't write the PRD." },
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    const state = screen.getByTestId("prd-state-failed");
    expect(state.textContent).toContain("Couldn't write the PRD");
    fireEvent.click(within(state).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(api.writePrd).toHaveBeenCalledWith("OPP-0142"));
  });

  it("says nothing is settled yet when no section has locked", () => {
    api.prdDoc.current = writtenPrd({ status: "empty", version: null, versions: [], latest: null });
    api.me.current = 1;
    renderAt("/product-hub/roadmap/OPP-0142");
    const state = screen.getByTestId("prd-state-empty");
    expect(state.textContent).toContain("Nothing is settled yet");
    expect(within(state).getByText("Go to the interview ›").getAttribute("href")).toBe(
      "/product-hub/ideas/i1",
    );
  });

  it("says which section is being updated while a piece is reopened", () => {
    api.prdDoc.current = writtenPrd({ beingUpdated: ["Requirements & scope"] });
    renderAt("/product-hub/roadmap/OPP-0142");
    // 12-15: a short "Updating…" in the header line; the whole sentence is its tooltip.
    const line = screen.getByTestId("prd-being-updated");
    expect(line.textContent).toBe("Updating Requirements & scope…");
    expect(line.getAttribute("title")).toBe(
      "Being updated: Requirements & scope. Version 2 stays the current PRD until it locks again.",
    );
  });
});

/** Chunk 10t: a version written in the new layout, in its reading order. */
const newLayoutPrd = (existing: Record<string, unknown> | null) => {
  const base = writtenPrd();
  const v = base.version;
  const order: [string, string][] = [
    ["summary", "Summary"],
    ["problem", "Problem"],
    ["users", "Users and context"],
    ["existing", "What already exists"],
    ["goal", "Goal and strategy fit"],
    ["scope", "Scope"],
    ["userStory", "User story"],
    ["requirements", "Requirements"],
    ["assumptions", "Assumptions"],
    ["success", "How we'll know it worked"],
    ["evidence", "Evidence"],
    ["openQuestions", "Open questions"],
  ];
  return writtenPrd({
    version: {
      ...v,
      content: {
        ...v.content,
        problem: { who: null, pain: v.content.problem.pain, whyNow: null },
        acceptance: null,
        users: {
          who: { text: "Counsellors who write notes after a session.", sources: ["a1"] },
          context: { text: "They write notes at the end of a long shift.", sources: ["a1"] },
        },
        existing,
        requirements: [
          {
            title: "Draft notes from the transcript",
            text: { text: "The Hub drafts a note when a session ends.", sources: ["a1"] },
            acceptance: [
              { text: "A draft appears after the session.", sources: ["a1"] },
              { text: "The counsellor can edit the draft before saving.", sources: ["a1"] },
            ],
          },
          {
            title: "Keep the draft private",
            text: null,
            acceptance: [{ text: "Only the counsellor sees the draft.", sources: ["a1"] }],
          },
        ],
        assumptions: [
          {
            text: { text: "Counsellors read the draft before saving it.", sources: ["a1"] },
            check: { text: "Watch five counsellors save a note.", sources: [] },
          },
        ],
      },
      sectionSources: {
        ...v.sectionSources,
        users: ["a1"],
        existing: [],
        requirements: ["a1"],
        assumptions: ["a1"],
      },
      sectionMarkdown: {
        ...v.sectionMarkdown,
        users: "**Who is affected.** Counsellors who write notes after a session.",
        existing: "",
        requirements: "**1. Draft notes from the transcript**",
        assumptions: "- Counsellors read the draft before saving it.",
      },
    },
    sections: order.map(([key, heading]) => ({ key, heading, waitingOn: null })),
  });
};

describe("The PRD's new sections (chunk 10t)", () => {
  it("reads Users, What already exists, Requirements with their criteria, and Assumptions in order", () => {
    api.prdDoc.current = newLayoutPrd({
      text: { text: "The session page already records a transcript.", sources: ["a1"] },
      items: [],
      searched: ["Searched the code: 3 files", "Searched the wiki: nothing found"],
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    const ids = [...screen.getByTestId("prd-document").querySelectorAll("section")].map(s =>
      s.getAttribute("data-testid"),
    );
    expect(ids).toEqual([
      "prd-section-summary",
      "prd-section-problem",
      "prd-section-users",
      "prd-section-existing",
      "prd-section-goal",
      "prd-section-scope",
      "prd-section-userStory",
      "prd-section-requirements",
      "prd-section-assumptions",
      "prd-section-success",
      "prd-section-evidence",
      "prd-section-openQuestions",
    ]);
    const users = screen.getByTestId("prd-section-users");
    expect(within(users).getByText("Users and context")).toBeTruthy();
    expect(within(users).getByText("Their situation")).toBeTruthy();
    expect(within(users).getByText(/end of a long shift/)).toBeTruthy();
    // No idea-wide list: each criterion sits under its requirement.
    expect(screen.queryByTestId("prd-section-acceptance")).toBeNull();
    const reqs = screen.getAllByTestId("prd-requirement");
    expect(reqs).toHaveLength(2);
    expect(within(reqs[0]).getByText("1. Draft notes from the transcript")).toBeTruthy();
    expect(
      within(within(reqs[0]).getByTestId("prd-requirement-criteria")).getAllByRole("listitem")
        .length,
    ).toBe(2);
    expect(within(reqs[1]).getByText("Only the counsellor sees the draft.")).toBeTruthy();
    const assumption = screen.getByTestId("prd-assumption");
    expect(assumption.textContent).toContain("Counsellors read the draft before saving it.");
    expect(assumption.textContent).toContain("How to check: Watch five counsellors save a note.");
    const existing = screen.getByTestId("prd-section-existing");
    expect(within(existing).getByText(/already records a transcript/)).toBeTruthy();
    // 12-14: what it searched sits behind an ⓘ; clicking it shows the list.
    expect(screen.queryByText("Searched the code: 3 files")).toBeNull();
    fireEvent.click(
      within(screen.getByTestId("prd-existing-searched")).getByRole("button", {
        name: "What the Hub searched",
      }),
    );
    expect(screen.getByText("Searched the code: 3 files")).toBeTruthy();
    expect(screen.queryByTestId("prd-existing-none")).toBeNull();
    // Section links name the new sections.
    // 12-15: no row of section links above the sections; the headings are the way through.
    expect(screen.queryByRole("navigation", { name: "PRD sections" })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "What already exists" })).toBeTruthy();
    // Each new section can be edited as Markdown, like the rest.
    expect(screen.getByTestId("prd-edit-requirements")).toBeTruthy();
    fireEvent.click(screen.getByTestId("prd-edit-requirements"));
    expect((screen.getByLabelText("Requirements, as Markdown") as HTMLTextAreaElement).value).toBe(
      "**1. Draft notes from the transcript**",
    );
  });

  it("says what was searched when research found nothing, never that nothing exists", () => {
    api.prdDoc.current = newLayoutPrd({
      text: null,
      items: [],
      searched: ["Searched the code: nothing found"],
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    const existing = screen.getByTestId("prd-section-existing");
    expect(within(existing).getByTestId("prd-existing-none").textContent).toBe(
      "Research found nothing about this in the places it searched (ⓘ). That is not proof nothing is there: check before building.",
    );
    fireEvent.click(within(existing).getByRole("button", { name: "What the Hub searched" }));
    expect(within(existing).getByText("Searched the code: nothing found")).toBeTruthy();
    expect(existing.textContent).not.toMatch(/nothing exists/i);
  });

  it("an old version reads exactly as before: its own sections, one acceptance list", () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    const ids = [...screen.getByTestId("prd-document").querySelectorAll("section")].map(s =>
      s.getAttribute("data-testid"),
    );
    expect(ids).toEqual([
      "prd-section-summary",
      "prd-section-problem",
      "prd-section-goal",
      "prd-section-scope",
      "prd-section-userStory",
      "prd-section-acceptance",
      "prd-section-success",
      "prd-section-evidence",
      "prd-section-openQuestions",
    ]);
    expect(
      within(screen.getByTestId("prd-section-acceptance")).getByText(
        "A draft appears after the session.",
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("prd-section-problem")).getByText("Who is affected"),
    ).toBeTruthy();
    expect(screen.queryByTestId("prd-requirement")).toBeNull();
  });
});

describe("The PRD's build half (12-15)", () => {
  it("shows Settings and toggles, Depends on, Alternatives and Reach, each marked as proposed", () => {
    const base = newLayoutPrd(null);
    const v = base.version;
    const item = (text: string) => ({ text, sources: [] as string[] });
    api.prdDoc.current = {
      ...base,
      version: {
        ...v,
        proposed: ["configuration", "dependsOn", "alternatives", "reach"],
        content: {
          ...v.content,
          configuration: [item("It ships behind a feature toggle.")],
          dependsOn: [item("The transcript must be saved first.")],
          alternatives: [item("Writing notes by hand was dropped.")],
          reach: item("Every counsellor who writes notes."),
        },
        sectionSources: {
          ...v.sectionSources,
          configuration: [],
          dependsOn: [],
          alternatives: [],
          reach: [],
        },
        sectionMarkdown: {
          ...v.sectionMarkdown,
          configuration: "- It ships behind a feature toggle.",
          dependsOn: "",
          alternatives: "",
          reach: "",
        },
      },
      sections: [
        ...base.sections,
        { key: "configuration", heading: "Settings and toggles", waitingOn: null },
        { key: "dependsOn", heading: "Depends on", waitingOn: null },
        { key: "alternatives", heading: "Alternatives we dropped", waitingOn: null },
        { key: "reach", heading: "Reach", waitingOn: null },
      ],
    };
    renderAt("/product-hub/roadmap/OPP-0142");
    const config = screen.getByTestId("prd-section-configuration");
    expect(within(config).getByText("Settings and toggles")).toBeTruthy();
    expect(within(config).getByText("It ships behind a feature toggle.")).toBeTruthy();
    expect(within(config).getByTestId("prd-proposed-configuration").textContent).toMatch(
      /Proposed by the Hub/,
    );
    expect(
      within(screen.getByTestId("prd-section-reach")).getByText(
        "Every counsellor who writes notes.",
      ),
    ).toBeTruthy();
    // A section the writer joined from settled facts carries no such line.
    expect(screen.queryByTestId("prd-proposed-summary")).toBeNull();
  });

  it("12-24: marks a section too few people or sources back", () => {
    const base = newLayoutPrd(null);
    api.prdDoc.current = {
      ...base,
      version: { ...base.version, needsEvidence: ["goal"] },
    };
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByTestId("prd-needs-evidence-goal").textContent).toMatch(/Needs evidence/);
    expect(screen.queryByTestId("prd-needs-evidence-summary")).toBeNull();
  });
});

describe("The check-by-check view (chunk 10p)", () => {
  it("shows a quote once, skips fragments, and uses readable sources", () => {
    const answer = (text: string, over: Record<string, unknown> = {}) => ({
      kind: "answer",
      grade: "met",
      text,
      sourceLabel: null,
      sourceRef: null,
      by: "Asha Rao",
      at: "2026-12-09T10:00:00Z",
      counts: true,
      ...over,
    });
    const check = (key: string, label: string, evidence: unknown[]) => ({
      key,
      label,
      check: `${label}?`,
      required: true,
      verdict: "met",
      evidence,
    });
    const doc = prdDoc();
    doc.sections[0].sections = [
      check("who", "Who it affects", [
        answer("Counsellors who write notes after each session."),
        answer("Counsellors who write notes after each session."),
        answer("for better notes"),
      ]),
      check("why", "Why it matters", [
        answer("Counsellors who write notes after each session."),
        answer("Notes take 21 minutes on average.", {
          kind: "source",
          sourceLabel: "Analytics",
          sourceRef: "analytics:notes /analytics?page=scribe 2026-11-10..2026-12-09",
          source: { label: "Analytics · Notes time, 30 days", href: "/analytics?page=scribe" },
        }),
      ]),
    ] as (typeof doc.sections)[0]["sections"];
    api.prd.current = doc;
    renderAt("/product-hub/roadmap/OPP-0142/prd");
    openChecks();
    const checks = within(screen.getByTestId("opportunity-checks"));
    expect(checks.getAllByText("Counsellors who write notes after each session.")).toHaveLength(1);
    expect(screen.queryByText("for better notes")).toBeNull();
    expect(screen.getByTestId("prd-same-as").textContent).toBe(
      "Same answer as under “Who it affects”.",
    );
    expect(checks.getByText("Analytics · Notes time, 30 days").getAttribute("href")).toBe(
      "/analytics?page=scribe",
    );
    expect(document.body.textContent).not.toContain("analytics:notes");
  });
});

describe("Editing a PRD section (12-10)", () => {
  const edited = () => {
    const doc = writtenPrd();
    return writtenPrd({
      versions: [
        {
          version: 3,
          writtenAt: "2026-12-10T12:00:00Z",
          label: "Summary edited",
          author: { kind: "person", name: "Asha Rao" },
          changeSummary: "Shorter summary",
        },
        ...doc.versions,
      ],
      latest: 3,
      version: {
        ...doc.version,
        version: 3,
        writtenAt: "2026-12-10T12:00:00Z",
        edits: {
          summary: {
            markdown: "Notes take **too long**.\n\n- twenty minutes\n- every session",
            name: "Asha Rao",
            at: "2026-12-10T12:00:00Z",
          },
        },
        proposals: {
          summary: {
            content: { text: "Counsellors in Hindi spend longest on notes.", sources: ["an1"] },
            sources: ["an1"],
            at: "2026-12-10T13:00:00Z",
          },
        },
      },
    });
  };

  it("opens the section as Markdown in place and saves it with a line on what changed", async () => {
    api.editPrd.mockReturnValue({ unwrap: () => Promise.resolve({ latest: 3 }) });
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByTestId("prd-edit-summary"));
    const section = screen.getByTestId("prd-section-summary");
    const box = within(section).getByLabelText("Summary, as Markdown") as HTMLTextAreaElement;
    expect(box.value).toBe("Counsellors spend twenty minutes on notes after each session.");
    fireEvent.change(box, { target: { value: "Notes take **too long**." } });
    fireEvent.change(within(section).getByLabelText("What changed (optional)"), {
      target: { value: "Shorter summary" },
    });
    fireEvent.click(within(section).getByText("Save"));
    await waitFor(() =>
      expect(api.editPrd).toHaveBeenCalledWith({
        code: "OPP-0142",
        key: "summary",
        markdown: "Notes take **too long**.",
        summary: "Shorter summary",
        baseVersion: 2,
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("prd-section-editor")).toBeNull());
  });

  it("Cancel leaves the section as it was", () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(screen.getByTestId("prd-edit-goal"));
    expect(screen.getByTestId("prd-section-editor")).toBeTruthy();
    fireEvent.click(within(screen.getByTestId("prd-section-editor")).getByText("Cancel"));
    expect(screen.queryByTestId("prd-section-editor")).toBeNull();
    expect(api.editPrd).not.toHaveBeenCalled();
  });

  it("offers Edit only to those who may, and only on the latest version", () => {
    api.prdDoc.current = writtenPrd({ canEdit: false });
    const { unmount } = renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.queryByTestId("prd-edit-summary")).toBeNull();
    unmount();
    const doc = writtenPrd();
    api.prdDoc.current = writtenPrd({ version: { ...doc.version, version: 1 } });
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.queryByTestId("prd-edit-summary")).toBeNull();
  });

  it("shows who wrote each version in the Version menu", async () => {
    api.prdDoc.current = edited();
    renderAt("/product-hub/roadmap/OPP-0142");
    await userEvent.click(within(screen.getByTestId("prd-version-menu")).getByRole("combobox"));
    expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual([
      "3 · 10 Dec, Asha Rao: Shorter summary",
      "2 · 10 Dec, the Hub: all sections locked",
      "1 · 9 Dec, the Hub: Problem & evidence locked",
    ]);
  });

  it("keeps a person's edit, says the Hub has new material, and reviews it", async () => {
    api.prdDoc.current = edited();
    api.reviewPrd.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderAt("/product-hub/roadmap/OPP-0142");
    const section = screen.getByTestId("prd-section-summary");
    expect(within(section).getByTestId("prd-edited-body").textContent).toContain(
      "Notes take too long.",
    );
    expect(within(section).getByText("too long").tagName).toBe("STRONG");
    expect(within(section).queryByText(/twenty minutes on notes after/)).toBeNull();
    // Board D: whoever may choose gets the review card inline, Keep mine Recommended.
    const card = within(section).getByTestId("prd-review-card");
    expect(within(card).getByTestId("decision-kind").textContent).toBe("Review");
    expect(card.textContent).toMatch(/Asha Rao's edit, 10 Dec/);
    expect(card.textContent).toMatch(/the Hub has new material/);
    const mine = within(card).getByRole("radio", { name: /Keep mine/ });
    expect(mine.getAttribute("aria-checked")).toBe("true");
    expect(within(mine).getByText("Version 3")).toBeTruthy();
    // The Hub's text shows only when asked for.
    expect(within(section).queryByText(/Hindi spend longest/)).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Show the Hub's text ›" }));
    expect(
      within(within(section).getByTestId("prd-review")).getByText(/Hindi spend longest/),
    ).toBeTruthy();
    fireEvent.click(within(card).getByRole("radio", { name: /Use the Hub's text/ }));
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(api.reviewPrd).toHaveBeenCalledWith({
        code: "OPP-0142",
        key: "summary",
        choice: "hub",
        baseVersion: 3,
      }),
    );
  });

  it("Keep mine sends that choice", async () => {
    api.prdDoc.current = edited();
    api.reviewPrd.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderAt("/product-hub/roadmap/OPP-0142");
    fireEvent.click(
      within(screen.getByTestId("prd-review-card")).getByRole("button", { name: "Confirm" }),
    );
    await waitFor(() =>
      expect(api.reviewPrd).toHaveBeenCalledWith(expect.objectContaining({ choice: "mine" })),
    );
  });
});

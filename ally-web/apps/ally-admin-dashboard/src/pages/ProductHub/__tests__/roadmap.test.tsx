import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Chunk 08: the Roadmap feed, its preview, an Opportunity's page and a document. */
const api = vi.hoisted(() => ({
  roadmap: { current: undefined as unknown },
  roadmapError: { current: false },
  opportunity: { current: undefined as unknown },
  doc: { current: undefined as unknown },
  options: { current: undefined as unknown },
  optionsSkipped: { current: [] as boolean[] },
  choose: vi.fn(),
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
    data: api.opportunity.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubOpportunityDocumentQuery: () => ({
    data: api.doc.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubLeaderOptionsQuery: (_code: string, o: { skip?: boolean }) => {
    api.optionsSkipped.current.push(!!o?.skip);
    return { data: o?.skip ? undefined : api.options.current, isLoading: false };
  },
  useChooseHubLeaderMutation: () => [api.choose, { isLoading: false }],
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { RoadmapPage } = await import("../roadmap/RoadmapPage");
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

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/product-hub/roadmap" element={<RoadmapPage />} />
        <Route path="/product-hub/roadmap/:code" element={<OpportunityPage />} />
        <Route path="/product-hub/roadmap/:code/documents/:pieceKey" element={<DocumentPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  api.roadmap.current = undefined;
  api.roadmapError.current = false;
  api.opportunity.current = opportunity();
  api.doc.current = undefined;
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
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("Roadmap feed", () => {
  it("keeps the empty page, with no Opportunities yet", () => {
    api.roadmap.current = { items: [], counts: { all: 0, needsLeader: 0, revisiting: 0 } };
    renderAt("/product-hub/roadmap");
    expect(screen.getByTestId("product-hub-roadmap")).toBeTruthy();
    expect(screen.queryByTestId("product-hub-roadmap-feed")).toBeNull();
  });

  it("lists Opportunities with status, pieces and leader, and filters them", () => {
    api.roadmap.current = {
      items: [
        row(),
        row({
          code: "OPP-0141",
          title: "Export reports",
          status: "led",
          leader: { userId: 4, name: "Meera Iyer" },
        }),
        row({
          code: "OPP-0140",
          title: "Offline mode",
          status: "revisiting",
          pieces: { locked: 2, needed: 3 },
        }),
      ],
      counts: { all: 3, needsLeader: 1, revisiting: 1 },
    };
    renderAt("/product-hub/roadmap");
    const table = screen.getByRole("table");
    expect(within(table).getByText("OPP-0142")).toBeTruthy();
    expect(within(table).getByText("Export reports")).toBeTruthy();
    // Active leaves out what is being revisited.
    expect(within(table).queryByText("Offline mode")).toBeNull();
    expect(screen.getAllByRole("img", { name: "3 of 3 pieces locked" }).length).toBe(2);

    fireEvent.click(screen.getByRole("button", { name: "Needs a leader 1" }));
    expect(within(table).queryByText("Export reports")).toBeNull();
    expect(within(table).getByText("Faster session notes")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All 3" }));
    fireEvent.change(screen.getByLabelText("Search Opportunities"), {
      target: { value: "offline" },
    });
    expect(within(table).getByText("Offline mode")).toBeTruthy();
    expect(within(table).queryByText("Faster session notes")).toBeNull();
  });

  it("says so when the Roadmap fails to load", () => {
    api.roadmapError.current = true;
    renderAt("/product-hub/roadmap");
    expect(screen.getByRole("alert").textContent).toContain("didn't load");
  });

  it("previews the case first, then the leader, then documents", () => {
    api.roadmap.current = { items: [row()], counts: { all: 1, needsLeader: 1, revisiting: 0 } };
    renderAt("/product-hub/roadmap?open=OPP-0142");
    const preview = screen.getByTestId("opportunity-preview");
    const order = [
      "opportunity-case",
      "opportunity-shaped-by",
      "opportunity-leader",
      "opportunity-documents",
    ].map(id => within(preview).getByTestId(id));
    for (let i = 1; i < order.length; i += 1) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    expect(within(preview).getByTestId("opportunity-shaped-by").textContent).toBe(
      "Shaped by Asha Rao (raised it), Ravi Kumar · 7 answers · 5 days from first message to locked case",
    );
    expect(within(preview).getByText("Make Ravi Kumar the leader")).toBeTruthy();
    expect(
      within(preview).getByText("Suggested: Ravi Kumar, who answered 1 question."),
    ).toBeTruthy();
    expect(within(preview).getByText("Documents")).toBeTruthy();
  });

  it("makes the suggested person the leader in one click", async () => {
    api.roadmap.current = { items: [row()], counts: { all: 1, needsLeader: 1, revisiting: 0 } };
    api.choose.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderAt("/product-hub/roadmap?open=OPP-0142");
    fireEvent.click(screen.getByText("Make Ravi Kumar the leader"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Ravi Kumar leads it now"));
    expect(api.choose).toHaveBeenCalledWith({ code: "OPP-0142", leaderUserId: 9 });
  });
});

describe("An Opportunity's page", () => {
  it("lets the chooser pick someone else, and shows the server's refusal", async () => {
    api.choose.mockReturnValue({
      unwrap: () =>
        Promise.reject({
          data: { message: "Someone changed the leader just now. Look again before you choose." },
        }),
    });
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.getByText("Choose a leader")).toBeTruthy();
    expect(
      screen.getByText(
        "You're choosing because it's your idea. Settings can hand this decision to the product owner.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Meera Iyer/));
    fireEvent.click(screen.getByText("Make Meera Iyer the leader"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Someone changed the leader just now. Look again before you choose.",
      ),
    );
    expect(api.choose).toHaveBeenCalledWith({ code: "OPP-0142", leaderUserId: 4 });
    expect(screen.getByText("Thanks to")).toBeTruthy();
    expect(screen.getByText(/^Became an Opportunity/)).toBeTruthy();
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
    expect(screen.getByText("Change leader")).toBeTruthy();
  });
});

describe("A document", () => {
  it("shows sections with their evidence and checks, and copies it for Claude Code", async () => {
    api.doc.current = {
      code: "OPP-0142",
      title: "Faster session notes",
      pieceKey: "engineering",
      pieceName: "Engineering doc",
      state: "locked",
      lockedAt: "2026-12-07T10:00:00Z",
      criteriaVersion: 2,
      met: 1,
      total: 1,
      sections: [
        {
          key: "approach",
          label: "Names the approach",
          check: "One approach, named.",
          required: true,
          verdict: "met",
          evidence: [
            {
              kind: "answer",
              grade: "met",
              text: "Draft notes from the transcript.",
              sourceLabel: null,
              sourceRef: null,
              by: "Ravi Kumar",
              at: "2026-12-06T10:00:00Z",
              counts: true,
            },
          ],
        },
      ],
      fileName: "OPP-0142-engineering-doc.md",
      markdown: "# OPP-0142 · Faster session notes",
    };
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderAt("/product-hub/roadmap/OPP-0142/documents/engineering");
    expect(screen.getByRole("heading", { level: 1, name: "Engineering doc" })).toBeTruthy();
    expect(screen.getByText("Draft notes from the transcript.")).toBeTruthy();
    expect(screen.getByText("Checks")).toBeTruthy();
    fireEvent.click(screen.getByText("Copy for Claude Code"));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("# OPP-0142 · Faster session notes");
    expect(screen.getByText("Reopen…").getAttribute("href")).toContain("/ideas/i1");
  });
});

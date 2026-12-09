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
  prd: { current: undefined as unknown },
  prdSkipped: { current: [] as boolean[] },
  add: vi.fn(),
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
const { RoadmapViews } = await import("../roadmap/RoadmapViews");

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

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <RoadmapViews />
      <Routes>
        <Route path="/product-hub/roadmap" element={<RoadmapPage />} />
        <Route path="/product-hub/roadmap/:code" element={<OpportunityPage />} />
        <Route path="/product-hub/roadmap/:code/prd" element={<DocumentPage />} />
        <Route path="/product-hub/roadmap/:code/documents/:pieceKey" element={<DocumentPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  api.roadmap.current = undefined;
  api.roadmapError.current = false;
  api.opportunity.current = opportunity();
  api.doc.current = undefined;
  api.prd.current = prdDoc();
  api.prdSkipped.current = [];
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
    // The list is the left panel; the toolbar's view buttons filter it through the address.
    const list = screen.getByTestId("hub-panel-roadmap");
    const titles = () =>
      within(list)
        .getAllByRole("link")
        .map(a => a.querySelector(".font-medium")?.textContent);
    // Active leaves out what is being revisited.
    expect(titles()).toEqual(["Faster session notes", "Export reports"]);
    expect(within(list).getByText("Active · 2")).toBeTruthy();
    expect(
      within(list).getByText("Feature · no leader yet · 3/3 PRD sections locked"),
    ).toBeTruthy();
    // The first one is open beside the list until another is picked.
    expect(within(list).getAllByRole("link")[0].getAttribute("aria-current")).toBe("true");

    const show = screen.getByRole("group", { name: "Show" });
    // Building, Measuring and Shipped arrive with chunk 12: until then they aren't offered.
    for (const v of ["Building", "Measuring", "Shipped"])
      expect(within(show).queryByRole("button", { name: new RegExp(`^${v}`) })).toBeNull();
    expect(screen.queryByText(/Coming soon/)).toBeNull();
    fireEvent.click(within(show).getByRole("button", { name: /^Needs a leader\s*1$/ }));
    expect(titles()).toEqual(["Faster session notes"]);

    fireEvent.click(within(show).getByRole("button", { name: /^All$/ }));
    fireEvent.change(screen.getByLabelText("Search the Roadmap"), {
      target: { value: "offline" },
    });
    expect(titles()).toEqual(["Offline mode"]);

    fireEvent.change(screen.getByLabelText("Search the Roadmap"), { target: { value: "" } });
    // Mine, Area, Type and Leader sit behind one Filters button, which counts what is set.
    expect(screen.queryByLabelText("Leader")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.change(screen.getByLabelText("Leader"), { target: { value: "4" } });
    expect(titles()).toEqual(["Export reports"]);
    expect(screen.getByRole("button", { name: "Filters, 1 set" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(titles()).toHaveLength(3);
  });

  it("says so when the Roadmap fails to load", () => {
    api.roadmapError.current = true;
    renderAt("/product-hub/roadmap");
    expect(screen.getByRole("alert").textContent).toContain("didn't load");
  });

  it("shows the open Opportunity in full: case, documents and the leader", () => {
    api.roadmap.current = { items: [row()], counts: { all: 1, needsLeader: 1, revisiting: 0 } };
    renderAt("/product-hub/roadmap?open=OPP-0142");
    const page = screen.getByTestId("opportunity-page");
    for (const id of [
      "opportunity-case",
      "opportunity-shaped-by",
      "opportunity-leader",
      "opportunity-documents",
    ])
      expect(within(page).getByTestId(id)).toBeTruthy();
    expect(within(page).getByTestId("opportunity-shaped-by").textContent).toBe(
      "Shaped by Asha Rao (raised it), Ravi Kumar · 7 answers · 5 days from first message to locked case · 4 sources behind the case · 2 similar ideas",
    );
    // One line at the top of the right column, the suggestion one click away.
    expect(within(page).getByText("Needs a leader · Suggested: Ravi Kumar")).toBeTruthy();
    expect(within(page).getByRole("button", { name: "Make leader" })).toBeTruthy();
    expect(within(page).getByTestId("opportunity-why").textContent).toContain("3people raised it");
    // On the Roadmap there is no way "back": the list is beside it.
    expect(within(page).queryByText(/← Roadmap/)).toBeNull();
  });

  it("makes the suggested person the leader in one click", async () => {
    api.roadmap.current = { items: [row()], counts: { all: 1, needsLeader: 1, revisiting: 0 } };
    api.choose.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    renderAt("/product-hub/roadmap?open=OPP-0142");
    fireEvent.click(screen.getByRole("button", { name: "Make leader" }));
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
    // "Choose someone else" opens a small popup with the list and why I'm choosing.
    fireEvent.click(screen.getByRole("button", { name: "Choose someone else" }));
    const popup = screen.getByTestId("leader-popup");
    expect(
      within(popup).getByText(
        "You're choosing because it's your idea. Settings can hand this decision to the product owner.",
      ),
    ).toBeTruthy();
    fireEvent.click(within(popup).getByLabelText(/Meera Iyer/));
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
    expect(screen.getByRole("button", { name: "Change" })).toBeTruthy();
    expect(screen.queryByText(/Needs a leader/)).toBeNull();
  });
});

describe("The PRD", () => {
  it("is one row on the Opportunity page that opens in place, with its sections", () => {
    renderAt("/product-hub/roadmap/OPP-0142");
    const prd = screen.getByTestId("opportunity-documents");
    expect(within(prd).getByText("PRD")).toBeTruthy();
    expect(within(prd).getByText("1 section, locked")).toBeTruthy();
    expect(within(prd).getByText("Problem & evidence")).toBeTruthy();
    // Old document names and pieces nothing writes are never shown.
    expect(screen.queryByText("Opportunity case")).toBeNull();
    expect(screen.queryByText("Engineering doc")).toBeNull();
    // Closed: the PRD isn't fetched; opening it reads it in place, with its actions.
    expect(api.prdSkipped.current.every(Boolean)).toBe(true);
    const toggle = within(prd).getByRole("button", { name: /Read the PRD/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const open = screen.getByTestId("prd-expanded");
    expect(within(open).getByText("Counsellors writing notes after each session.")).toBeTruthy();
    expect(within(open).getByText("Copy for Claude Code")).toBeTruthy();
    expect(within(open).getByText("Download")).toBeTruthy();
    expect(within(open).getByText("Open full page").getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-0142/prd",
    );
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

  it("shows no Add to someone who may not add it", () => {
    const o = opportunity();
    o.prd.sections[1] = { ...o.prd.sections[1], canAdd: false };
    api.opportunity.current = o;
    renderAt("/product-hub/roadmap/OPP-0142");
    expect(screen.queryByRole("button", { name: "Add requirements & scope" })).toBeNull();
  });
});

describe("A document", () => {
  it("shows the whole PRD on its own page, and copies it for Claude Code", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderAt("/product-hub/roadmap/OPP-0142/prd");
    expect(screen.getByRole("heading", { level: 1, name: "PRD" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Problem & evidence" })).toBeTruthy();
    expect(screen.getByText("Counsellors writing notes after each session.")).toBeTruthy();
    expect(screen.getByText("Checks")).toBeTruthy();
    fireEvent.click(screen.getByText("Copy for Claude Code"));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(writeText.mock.calls[0][0]).toContain("This is the PRD for OPP-0142");
    expect(writeText.mock.calls[0][0]).toContain("### Problem & evidence");
    expect(screen.getByText("Reopen…").getAttribute("href")).toContain("/ideas/i1");
  });

  it("an older document link opens the PRD", () => {
    renderAt("/product-hub/roadmap/OPP-0142/documents/opportunity_case");
    expect(screen.getByRole("heading", { level: 1, name: "PRD" })).toBeTruthy();
  });
});

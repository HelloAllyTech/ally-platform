import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Chunk 10d: an Opportunity's Stage, Details and Build & ship cards, its ⋯ menu and comments.
 * An imported Opportunity reads and changes its old Roadmap item through the old Roadmap's own
 * hooks and components (stubbed here; they have their own tests); a Hub-born one uses the Hub's.
 */
const api = vi.hoisted(() => ({
  opportunity: { current: undefined as unknown },
  item: { current: undefined as unknown },
  itemError: { current: false },
  action: vi.fn(),
  patchHub: vi.fn(),
  patchOld: vi.fn(),
  setStage: vi.fn(),
  review: vi.fn(),
  post: vi.fn(),
  people: { current: [] as { userId: number; name: string }[] },
  comments: { current: [] as unknown[] },
  send: vi.fn(),
  builderOptions: {
    current: {
      repos: [
        { repo: "ally-be", description: "Backend." },
        { repo: "ally-web", description: "Web." },
        { repo: "ally-mobile", description: "Mobile." },
      ],
      proposed: ["ally-be", "ally-web"],
      mayBuild: true,
      linked: null,
    } as Record<string, unknown>,
  },
}));
const ok = (v: unknown = {}) => ({ unwrap: () => Promise.resolve(v) });

// Chunk 10c: the page shows the Opportunity's activity log from the front door.
// 12-15: a Hub-born Opportunity's page has its chat beside the PRD; its own suite covers the chat.
import { betFixture, metricFixture } from "./shelfFixture";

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
vi.mock("@api/productHubFrontDoor", () => ({
  useGetHubOpportunityActivityQuery: () => ({
    data: { items: [] },
    isLoading: false,
    isError: false,
  }),
}));
vi.mock("../useHubSignedIn", () => ({
  useHubSignedIn: () => ({ name: "", initials: "?", userId: 1 }),
}));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubRoadmap", () => ({
  useGetHubRoadmapQuery: () => ({ data: undefined }),
  useOrderHubOpportunityMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubOpportunityQuery: () => ({
    data: api.opportunity.current,
    currentData: api.opportunity.current,
    isLoading: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubOpportunityPrdQuery: () => ({ data: undefined, isLoading: false, isError: false }),
  useAddHubSectionMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubLeaderOptionsQuery: () => ({ data: { people: [] }, isLoading: false }),
  useChooseHubLeaderMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubGoalsQuery: () => ({ data: { goals: [{ id: "g1", name: "Retention" }] } }),
  usePatchHubOpportunityMutation: () => [api.patchHub, { isLoading: false }],
  useHubOpportunityActionMutation: () => [api.action, { isLoading: false }],
  useGetHubPeopleQuery: () => ({ data: { people: api.people.current } }),
  useGetHubCommentsQuery: () => ({ data: { comments: api.comments.current } }),
  usePostHubCommentMutation: () => [api.post, { isLoading: false }],
  useGetHubBuilderOptionsQuery: () => ({ data: api.builderOptions.current, isLoading: false }),
  useSendHubToBuilderMutation: () => [api.send, { isLoading: false }],
}));
vi.mock("../../../api/roadmapV2", () => ({
  useGetRoadmapItemQuery: (code: string, o: { skip?: boolean }) => ({
    data: o?.skip ? undefined : api.item.current,
    isError: !o?.skip && api.itemError.current,
  }),
  usePatchRoadmapItemMutation: () => [api.patchOld, { isLoading: false }],
}));
vi.mock("../../../api/productRoadmap", () => ({
  useGetRoadmapProductGoalsQuery: () => ({ data: [] }),
}));
vi.mock("../../../api/roadmapV2Flow", () => ({
  useSetRoadmapItemStageMutation: () => [api.setStage, { isLoading: false }],
  useReviewRoadmapItemMutation: () => [api.review, { isLoading: false }],
}));
vi.mock("react-redux", async orig => ({
  ...(await orig<typeof import("react-redux")>()),
  useDispatch: () => vi.fn(),
}));
// The old Roadmap's own controls: stand-ins that show they were reused.
vi.mock("../../Opportunity/components/StageMenu", () => ({
  StageMenu: () => <span data-testid="old-stage-menu" />,
}));
vi.mock("../../Opportunity/components/BuildMenu", () => ({
  BuildMenu: () => <span data-testid="old-build-menu" />,
}));
vi.mock("../../Opportunity/components/HandoverControls", () => ({
  LinkPrControl: () => <span data-testid="old-link-pr" />,
  RemoveBuilderButton: () => <span data-testid="old-remove-builder" />,
  UnlinkPrButton: () => <span data-testid="old-unlink-pr" />,
}));
vi.mock("../../Opportunity/components/TransferControls", () => ({
  TransferMenu: () => <span data-testid="old-transfer" />,
}));
vi.mock("../../Opportunity/session/CommentBox", () => ({
  CommentBox: () => <span data-testid="old-comment-box" />,
  CommentItem: ({ post }: { post: { body: string } }) => <li>{post.body}</li>,
  OpenConversationButton: () => <span data-testid="old-open-conversation" />,
}));
vi.mock("../../Opportunity/session/useSessionAnswers", () => ({
  useSessionAnswers: () => ({ comments: [{ id: "c1", body: "Old Roadmap comment" }] }),
}));
vi.mock("../../Opportunity/triage/ReviewActions", () => ({
  MarkReleasedButton: () => <span data-testid="old-mark-released" />,
}));
vi.mock("../../Opportunity/utils/copy", () => ({
  statusLine: () => "Live since 15 Jun",
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: undefined, isLoading: false }),
}));

const { OpportunityPage } = await import("../roadmap/OpportunityPage");

const hubBorn = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0995",
  ideaId: "i1",
  title: "Quiz export",
  type: "Improvement",
  area: "Courses",
  status: "led",
  stage: "building",
  old: null,
  becameAt: "2026-12-07T10:00:00Z",
  lockedAt: "2026-12-07T10:00:00Z",
  case: "Funders ask for scores by email.",
  evidence: [],
  shapedBy: { people: [{ userId: 1, name: "Asha Rao", raisedIt: true }], answers: 1, days: 1 },
  leader: {
    current: { userId: 8, name: "James Okafor" },
    chosenBy: { userId: 1, name: "Asha Rao" },
    chosenAt: "2026-12-08T10:00:00Z",
    decider: { userId: 1, name: "Asha Rao", reason: "idea_owner" },
    canChoose: true,
  },
  details: {
    goal: null,
    plannedMonth: "2027-01",
    size: "m",
    stageSetBy: { userId: 1, name: "Asha Rao", at: "2026-12-09T10:00:00Z" },
    releasedAt: null,
    notPursuing: null,
    archivedAt: null,
  },
  can: { edit: true },
  documents: [],
  prd: { title: "PRD", sections: [] },
  decisions: [],
  answersCount: 0,
  log: [],
  ...over,
});

const imported = () =>
  hubBorn({
    code: "OPP-0004",
    title: "Rubric presets",
    stage: "released",
    status: "settled",
    old: { code: "OPP-0004" },
    leader: { ...hubBorn().leader, current: null, canChoose: false },
    can: { edit: false },
    details: null,
  });

const oldItem = (over: Record<string, unknown> = {}) => ({
  code: "OPP-0004",
  title: "Rubric presets",
  ideaStage: "released",
  lead: null,
  goal: { id: "g1", name: "Coaching" },
  plannedMonth: null,
  size: null,
  author: { id: 1, name: "Admin User" },
  prs: [{ repo: "ally-be", number: 12, url: "https://example.test/pr/12", state: "merged" }],
  releases: [{ service: "ally-be", tag: "v1.2.0", state: "live", releasedAt: "2026-06-15" }],
  statusParts: { stage: "released" },
  sessionId: "s1",
  can: { editTitle: true, decline: true, comment: true, editGoal: false },
  ...over,
});

const renderPage = (code: string) =>
  render(
    <MemoryRouter initialEntries={[`/product-hub/roadmap/${code}`]}>
      <Routes>
        <Route path="/product-hub/roadmap/:code" element={<OpportunityPage />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  api.opportunity.current = hubBorn();
  api.item.current = undefined;
  api.itemError.current = false;
  for (const f of [api.action, api.patchHub, api.patchOld, api.setStage, api.review, api.post]) {
    f.mockReset();
    f.mockReturnValue(ok());
  }
  api.people.current = [
    { userId: 1, name: "Asha Rao" },
    { userId: 6, name: "Arjun Rao" },
  ];
  api.comments.current = [];
  toast.success.mockReset();
  toast.error.mockReset();
});

describe("An imported Opportunity", () => {
  beforeEach(() => {
    api.opportunity.current = imported();
    api.item.current = oldItem();
  });

  it("shows Released from its old item, asks for no leader, and reuses the old controls", () => {
    renderPage("OPP-0004");
    expect(screen.getByTestId("opportunity-stage-tag").textContent).toBe("Released");
    // Grey, matching the list's "OPP-xxxx · Released" tag.
    expect(screen.getByTestId("opportunity-stage-tag").className).toContain(
      "bg-background-tertiary",
    );
    const strip = screen.getByTestId("opportunity-stage-strip");
    expect(within(strip).getByText("Released").getAttribute("aria-current")).toBe("step");
    expect(screen.getByTestId("stage-why").textContent).toBe("Live since 15 Jun");
    expect(screen.getByTestId("opportunity-leader").textContent).toBe("No leader needed");
    expect(screen.queryByText(/Needs a leader/)).toBeNull();
    for (const id of [
      "old-stage-menu",
      "old-transfer",
      "old-build-menu",
      "old-link-pr",
      "old-unlink-pr",
      "old-comment-box",
    ])
      expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByText(/PR #12/)).toBeTruthy();
    expect(screen.getByText("Old Roadmap comment")).toBeTruthy();
  });

  it("wraps its page heading in full, with no ellipsis or clamp", () => {
    renderPage("OPP-0004");
    const h1 = screen.getByTestId("opportunity-title");
    expect(h1.tagName).toBe("H1");
    for (let at: HTMLElement | null = h1; at && at.tagName !== "MAIN"; at = at.parentElement)
      expect(at.className).not.toMatch(
        /\b(truncate|line-clamp-\d|text-ellipsis|whitespace-nowrap)\b/,
      );
    expect(h1.className).toContain("break-words");
  });

  it("names the old row's owner as leader without claiming it as the Hub's", () => {
    api.opportunity.current = {
      ...imported(),
      leader: { ...imported().leader, current: { userId: 3, name: "Shubham" } },
    };
    renderPage("OPP-0004");
    expect(screen.getByTestId("opportunity-leader").textContent).toBe("Led by Shubham");
    expect(screen.getByText("(the old Roadmap's owner)")).toBeTruthy();
  });

  it("edits its title through the old Roadmap, never the Hub", async () => {
    renderPage("OPP-0004");
    fireEvent.click(screen.getByTestId("opportunity-title-edit"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Rubric presets v2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.patchOld).toHaveBeenCalledWith({
        code: "OPP-0004",
        patch: { title: "Rubric presets v2" },
      }),
    );
    expect(api.patchHub).not.toHaveBeenCalled();
  });

  it("marks it Not pursuing and archives it through the old Roadmap's routes", async () => {
    renderPage("OPP-0004");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Not pursuing…" }));
    const dialog = screen.getByTestId("not-pursuing-dialog");
    fireEvent.change(within(dialog).getByLabelText("Reason"), {
      target: { value: "Overlaps with OPP-0003." },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Not pursuing" }).at(-1)!);
    await waitFor(() =>
      expect(api.review).toHaveBeenCalledWith({
        code: "OPP-0004",
        decision: "decline",
        reason: "Overlaps with OPP-0003.",
      }),
    );
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() =>
      expect(api.setStage).toHaveBeenCalledWith({ code: "OPP-0004", stage: "archived" }),
    );
    expect(api.action).not.toHaveBeenCalled();
  });

  it("says it's loading, not read-only, while the old item is on its way", () => {
    api.item.current = undefined;
    renderPage("OPP-0004");
    expect(screen.getByTestId("opportunity-old-loading")).toBeTruthy();
    expect(screen.queryByText(/From the old Roadmap/)).toBeNull();
    expect(screen.queryByTestId("opportunity-leader")).toBeNull();
  });

  it("is read-only, from the Hub's copy, for someone the old Roadmap won't serve", () => {
    api.item.current = undefined;
    api.itemError.current = true;
    renderPage("OPP-0004");
    expect(screen.getByText(/From the old Roadmap/)).toBeTruthy();
    expect(screen.getByTestId("opportunity-leader").textContent).toBe("No leader needed");
    expect(screen.queryByTestId("opportunity-title-edit")).toBeNull();
    expect(screen.queryByTestId("old-stage-menu")).toBeNull();
  });
});

describe("A Hub-born Opportunity", () => {
  it("shows Building, set by hand, with its details", () => {
    renderPage("OPP-0995");
    expect(screen.getByTestId("opportunity-stage-tag").textContent).toBe("Building");
    expect(screen.getByTestId("stage-why").textContent).toBe("Set by hand by Asha Rao on 9 Dec.");
    // Board F §4: the details fold under one line that says what's in them.
    const details = screen.getByTestId("opportunity-details");
    expect(within(details).getByTestId("opportunity-details-summary").textContent).toMatch(/· M$/);
    fireEvent.click(within(details).getByRole("button", { name: /Details/ }));
    expect(within(details).getByRole("combobox", { name: "Planned month" }).textContent).toBe(
      "Jan 2027",
    );
    expect(within(details).getByRole("combobox", { name: "Size" }).textContent).toBe("M");
  });

  it("offers the next step: a new one is accepted for building, not released (12-14)", async () => {
    api.opportunity.current = hubBorn({ stage: "to_build" });
    renderPage("OPP-0995");
    expect(screen.queryByRole("button", { name: "Mark released" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept for building" }));
    await waitFor(() =>
      expect(api.action).toHaveBeenCalledWith({
        code: "OPP-0995",
        action: "stage",
        body: { stage: "accepted" },
      }),
    );
  });

  it("offers Not pursuing beside Accept, with a reason (12-15)", async () => {
    api.opportunity.current = hubBorn({ stage: "to_build" });
    api.action.mockReturnValue(ok());
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("stage-not-pursuing"));
    // Closed dialogs draw nothing; only the one this button opened is on the page, and it asks
    // for a reason before it can be confirmed.
    expect(screen.getAllByTestId("not-pursuing-dialog")).toHaveLength(1);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: /^Not pursuing/ })).toBeDisabled();
    fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Out of scope" } });
    fireEvent.click(dialog.getByRole("radio", { name: "Not the right idea" }));
    expect(dialog.getByRole("button", { name: /^Not pursuing/ })).toBeEnabled();
  });

  it("sends an accepted one to Builder in one click, with no repos, then opens Builder (12-15)", async () => {
    api.opportunity.current = hubBorn({ stage: "accepted" });
    api.send.mockReturnValue(
      ok({ sessionId: "s-1", created: true, openingMessage: "Build OPP-0995" }),
    );
    renderPage("OPP-0995");
    expect(screen.queryByTestId("opportunity-build")).toBeNull();
    fireEvent.click(screen.getByTestId("stage-send-to-builder"));
    // No dialog: Builder's own plan picks the repos.
    expect(screen.queryByTestId("send-to-builder-dialog")).toBeNull();
    await waitFor(() => expect(api.send).toHaveBeenCalledWith({ code: "OPP-0995" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Sent to Builder."));
  });

  it("says why it can't be sent without Builder access, and sends nothing (12-15)", async () => {
    api.opportunity.current = hubBorn({ stage: "accepted" });
    api.builderOptions.current = { ...api.builderOptions.current, mayBuild: false };
    api.send.mockClear();
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("stage-send-to-builder"));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/Builder feature toggle/)),
    );
    expect(api.send).not.toHaveBeenCalled();
    api.builderOptions.current = { ...api.builderOptions.current, mayBuild: true };
  });

  it("shows where Builder is, its pull requests, and leads with Mark released once they merge (12-15)", () => {
    api.opportunity.current = hubBorn({
      stage: "building",
      build: {
        sessionId: "s-1",
        status: "COMPLETED",
        started: true,
        prs: [{ repo: "ally-be", number: 7, url: "https://x/7", state: "closed", merged: true }],
        releaseReady: true,
      },
    });
    renderPage("OPP-0995");
    const card = screen.getByTestId("opportunity-build");
    expect(within(card).getByTestId("build-status").textContent).toMatch(/Built/);
    expect(within(card).getByRole("link", { name: "ally-be #7" }).getAttribute("href")).toBe(
      "https://x/7",
    );
    expect(within(card).getByTestId("opportunity-build-open").getAttribute("href")).toBe(
      "/builder/s-1",
    );
    expect(screen.queryByTestId("stage-send-to-builder")).toBeNull();
    expect(screen.getByTestId("stage-release-ready")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mark released" })).toBeTruthy();
  });

  it("marks it released only on a second, deliberate click", async () => {
    renderPage("OPP-0995");
    fireEvent.click(screen.getByRole("button", { name: "Mark released" }));
    expect(api.action).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Click again to mark it released" }));
    await waitFor(() =>
      expect(api.action).toHaveBeenCalledWith({
        code: "OPP-0995",
        action: "mark-released",
        body: undefined,
      }),
    );
  });

  it("needs why work stops and a reason before Not pursuing, and offers templates", async () => {
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Not pursuing…" }));
    const confirm = () => screen.getAllByRole("button", { name: "Not pursuing" }).at(-1)!;
    expect((confirm() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Doesn't serve this year's goals." }));
    expect((confirm() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Not the right idea" }));
    expect((confirm() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(api.action).toHaveBeenCalledWith({
        code: "OPP-0995",
        action: "not-pursuing",
        body: { reason: "Doesn't serve this year's goals.", stopReason: "not_right_idea" },
      }),
    );
  });

  it("asks why work stops before archiving, with an optional note (12-25)", async () => {
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    const confirm = () => screen.getByRole("button", { name: "Archive" }) as HTMLButtonElement;
    expect(confirm().disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Priorities changed" }));
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: " After the audit. " },
    });
    fireEvent.click(confirm());
    await waitFor(() =>
      expect(api.action).toHaveBeenCalledWith({
        code: "OPP-0995",
        action: "archive",
        body: { stopReason: "priorities_changed", note: "After the audit." },
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("archive-dialog")).toBeNull());
  });

  it.each(["released", "not_pursuing"])("archives a %s one without asking (12-25)", async stage => {
    api.opportunity.current = hubBorn({ stage });
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    fireEvent.click(screen.getByRole("menuitem", { name: "Archive" }));
    await waitFor(() =>
      expect(api.action).toHaveBeenCalledWith({
        code: "OPP-0995",
        action: "archive",
        body: undefined,
      }),
    );
  });

  it("shows why work stopped where the reason shows (12-25)", () => {
    const details = { ...hubBorn().details, stopReason: "no_time" };
    api.opportunity.current = hubBorn({
      stage: "not_pursuing",
      details: { ...details, notPursuing: { reason: "Next year." } },
    });
    const { unmount } = renderPage("OPP-0995");
    expect(screen.getByTestId("stage-why").textContent).toBe(
      "Not pursuing: Not enough time or people. Next year.",
    );
    unmount();
    api.opportunity.current = hubBorn({
      stage: "archived",
      details: { ...details, archivedAt: "2026-12-20T10:00:00Z", stopNote: "Next year." },
    });
    renderPage("OPP-0995");
    expect(screen.getByTestId("stage-why").textContent).toBe(
      "Archived 20 Dec. Not enough time or people. Next year.",
    );
  });

  it("shows both figures and the answer, for an accepted proposal only (12-25)", () => {
    const { unmount } = renderPage("OPP-0995");
    expect(screen.queryByTestId("opportunity-outcome")).toBeNull();
    unmount();
    const figureBefore = {
      value: "exports: 12",
      source: "Analytics",
      at: "2026-11-02T10:00:00Z",
      why: null,
    };
    const check = {
      round: 1,
      status: "answered",
      askedAt: "2026-12-20T10:00:00Z",
      figureAfter: { ...figureBefore, value: "exports: 40", at: "2026-12-20T10:00:00Z" },
      answer: "partly",
      note: "Half of them use it.",
      answeredBy: { userId: 8, name: "James Okafor" },
      answeredAt: "2026-12-21T10:00:00Z",
    };
    api.opportunity.current = hubBorn({ outcome: { figureBefore, checks: [check] } });
    const answered = renderPage("OPP-0995");
    const text = screen.getByTestId("opportunity-outcome").textContent;
    for (const part of [
      "Partly",
      "Half of them use it.",
      "James Okafor, 21 Dec",
      "Before, 2 Nov",
      "exports: 12",
      "After release, 20 Dec",
      "exports: 40",
      "Other things may have changed the figure too.",
    ])
      expect(text).toContain(part);
    answered.unmount();
    api.opportunity.current = hubBorn({
      outcome: {
        figureBefore: { ...figureBefore, value: null, why: "Analytics has no figure for this." },
        checks: [{ ...check, status: "open", answer: null, note: null, answeredBy: null }],
      },
    });
    renderPage("OPP-0995");
    const waiting = screen.getByTestId("opportunity-outcome").textContent;
    expect(waiting).toContain("Asked 20 Dec. No answer yet.");
    expect(waiting).toContain("No figureAnalytics has no figure for this.");
    expect(waiting).not.toContain("Other things");
  });

  it("shows the bet, what its metric did and the builder's report (12-30)", () => {
    const view = {
      bet: betFixture(),
      metric: metricFixture(),
      check: "before_after",
      state: "done",
      verdict: "partly",
      dueOn: "2027-03-31",
      before: { value: 42, measuredOn: "2027-01-09" },
      after: { value: 50, measuredOn: "2027-04-01" },
      why: "It moved 8 points of the 20 promised.",
    };
    const check = {
      round: 1,
      status: "answered",
      askedAt: "2027-04-02T10:00:00Z",
      figureAfter: null,
      answer: "yes",
      note: "Fewer beds were missed.",
      answeredBy: { userId: 8, name: "James Okafor" },
      answeredAt: "2027-04-03T10:00:00Z",
    };
    const show = (bet: object, checks: object[] = []) => {
      api.opportunity.current = hubBorn({ bet, outcome: { figureBefore: null, checks } });
      const { unmount } = renderPage("OPP-0995");
      const text = screen.getByTestId("opportunity-bet").textContent ?? "";
      expect(screen.queryByTestId("opportunity-outcome")).toBeNull();
      unmount();
      return text;
    };
    const done = show(view, [check]);
    for (const part of [
      "Partly paid off",
      "If we build a morning watering list for garden volunteers",
      "Before42%9 Jan 2027",
      "After release50%1 Apr 2027",
      "Should get to60%31 Mar 2027",
      "It moved 8 points of the 20 promised. Other things may have moved it too.",
      "Fewer beds were missed.",
      "James Okafor",
    ])
      expect(done).toContain(part);
    const running = show({ ...view, state: "running", verdict: null, after: null });
    expect(running).toContain("Result to come");
    expect(running).toContain("Not yetRead on 31 Mar 2027");
    expect(running).not.toContain("Other things");
    const before = show({ ...view, state: "not_released", verdict: null, dueOn: null });
    expect(before).not.toContain("After release");
    const test = show({ ...view, check: "ab_test", verdict: "worked" }, [check]);
    expect(test).toContain("The change won");
    expect(test).not.toContain("Other things");
  });

  it("offers Reopen and Un-archive once it's settled that way", () => {
    api.opportunity.current = hubBorn({
      stage: "not_pursuing",
      details: { ...hubBorn().details, notPursuing: { reason: "Too small." } },
    });
    const { unmount } = renderPage("OPP-0995");
    expect(screen.getByTestId("stage-why").textContent).toBe("Not pursuing: Too small.");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    expect(screen.getByRole("menuitem", { name: "Reopen" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Not pursuing…" })).toBeNull();
    unmount();
    api.opportunity.current = hubBorn({ stage: "archived" });
    renderPage("OPP-0995");
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    expect(screen.getByRole("menuitem", { name: "Un-archive" })).toBeTruthy();
  });

  it("sends a comment with the Hub people it @mentions", async () => {
    renderPage("OPP-0995");
    const box = screen.getByPlaceholderText("Comment, or @mention someone");
    fireEvent.change(box, { target: { value: "@Arjun Rao can you size it? @Nobody" } });
    fireEvent.click(screen.getByRole("button", { name: "Comment" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith({
        code: "OPP-0995",
        body: "@Arjun Rao can you size it? @Nobody",
        mentionUserIds: [6],
      }),
    );
  });

  it("only its leader marks it released; others read who it waits on (12-23)", () => {
    api.opportunity.current = hubBorn({ can: { edit: true, release: false } });
    const { unmount } = renderPage("OPP-0995");
    expect(screen.queryByRole("button", { name: "Mark released" })).toBeNull();
    expect(screen.getByTestId("stage-release-waits").textContent).toBe(
      "Only its leader, James Okafor, can mark it released.",
    );
    unmount();
    api.opportunity.current = hubBorn({
      can: { edit: true, release: false },
      leader: { ...hubBorn().leader, current: null },
    });
    renderPage("OPP-0995");
    expect(screen.getByTestId("stage-release-waits").textContent).toBe(
      "Choose a leader, who can then mark it released.",
    );
  });

  it("shows no edit controls to someone who may not edit it", () => {
    api.opportunity.current = hubBorn({ can: { edit: false } });
    renderPage("OPP-0995");
    expect(screen.queryByTestId("opportunity-title-edit")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark released" })).toBeNull();
    fireEvent.click(screen.getByTestId("opportunity-menu"));
    expect(screen.getAllByRole("menuitem").map(m => m.textContent)).toEqual(["Copy link"]);
  });
});

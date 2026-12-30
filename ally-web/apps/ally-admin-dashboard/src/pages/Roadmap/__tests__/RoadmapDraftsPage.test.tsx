import "@constants";
import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const archive = vi.fn();
const restore = vi.fn();
const createDraft = vi.fn();
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

const row = (over: Record<string, unknown>) => ({
  code: "OPP-0001",
  title: "A draft",
  checksMet: 3,
  checksTotal: 8,
  updatedAt: "2026-11-01T00:00:00.000Z",
  archivedAt: null,
  author: { id: 7, name: "Me" },
  mine: true,
  ...over,
});

let drafts: ReturnType<typeof row>[] = [];
let breakpoint = "desktop";

vi.mock("sonner", () => ({ toast }));
vi.mock("@hooks", () => ({ useUser: () => ({ user: { id: 7 } }) }));
vi.mock("../../../api/roadmapV2Flow", () => ({
  useGetRoadmapDraftsQuery: () => ({
    data: { drafts },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useArchiveRoadmapDraftMutation: () => [archive],
  useRestoreRoadmapDraftMutation: () => [restore],
  useCreateRoadmapDraftMutation: () => [createDraft, { isLoading: false }],
}));
vi.mock("../../Opportunity/components/TransferControls", () => ({
  TransferInbox: () => null,
  TransferMenu: () => null,
  TransferPending: () => null,
}));
// The tab row is drawn elsewhere; here it only has to carry the Filter / Sort / Search row.
vi.mock("../components/QueueLeadTabs", () => ({
  DRAFTS_TAB_ID: "drafts",
  fixedTabRoute: () => null,
  QueueTabRow: ({ toolbar }: { toolbar?: unknown }) => <div>{toolbar as never}</div>,
}));
vi.mock("../components/QuickOpen", () => ({ QuickOpen: () => null }));
vi.mock("../../Builder/roadmap/components/RoadmapTopNav", () => ({ RoadmapTopNav: () => null }));
vi.mock("../../Builder/roadmap/components/RoadmapBottomBar", () => ({
  RoadmapBottomBar: () => null,
}));
vi.mock("../components/IdeaView", () => ({
  IdeaView: ({ code }: { code?: string }) => <div data-testid="draft-pane">{code ?? "new"}</div>,
}));
vi.mock("../hooks/useCanFileIdeas", () => ({ useCanFileIdeas: () => true }));
vi.mock("../../Opportunity/hooks/useRoadmapBreakpoint", () => ({
  useRoadmapBreakpoint: () => breakpoint,
  hasReadingPane: (bp: string) => bp === "laptop" || bp === "desktop",
}));
vi.mock("../hooks/useVisualViewport", () => ({ useKeyboardInset: () => 0 }));

import { RoadmapDraftsPage } from "../RoadmapDraftsPage";

const Where: React.FC = () => {
  const location = useLocation();
  return <div data-testid="where">{location.pathname + location.search}</div>;
};

const renderPage = (entry = "/roadmap/drafts") =>
  render(
    <MemoryRouter initialEntries={[entry]}>
      <RoadmapDraftsPage />
      <Where />
    </MemoryRouter>,
  );

const copy = () => en.roadmapV2.drafts;

describe("RoadmapDraftsPage: an inbox, with archiving yours to do", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    breakpoint = "desktop";
    archive.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    createDraft.mockReturnValue({ unwrap: () => Promise.resolve({ code: "OPP-0900" }) });
  });

  it("says nothing about drafts archiving on their own, and has no Show archived switch", () => {
    // 2 days from the old auto-archive and 1 from the purge: the page used to warn on both.
    drafts = [
      row({ code: "OPP-0001", title: "Quiet one", updatedAt: "2026-10-10T00:00:00.000Z" }),
      row({ code: "OPP-0002", title: "Put away", archivedAt: "2026-09-01T00:00:00.000Z" }),
    ];
    renderPage();
    expect(screen.queryByText(/archive after|untouched/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Archives /)).not.toBeInTheDocument();
    expect(screen.queryByText(/Deleted /)).not.toBeInTheDocument();
    // Archived is a tab of its own now: what was put away is not on this list, and no switch brings it.
    expect(screen.queryByText(/show archived/i)).not.toBeInTheDocument();
    expect(screen.getByText("Quiet one")).toBeInTheDocument();
    expect(screen.queryByText("Put away")).not.toBeInTheDocument();
  });

  it("carries the same Filter / Sort / Search row as the other tabs", () => {
    drafts = [row({ title: "Quiet one" })];
    renderPage();
    const bar = screen.getByRole("group", { name: en.roadmapV2.listBarLabel });
    expect(
      within(bar).getByRole("button", { name: en.roadmapV2.filter.button }),
    ).toBeInTheDocument();
    expect(within(bar).getByText(copy().sort.by(copy().sort.options.edited))).toBeInTheDocument();
    expect(within(bar).getByRole("searchbox", { name: copy().searchLabel })).toBeInTheDocument();
  });

  it("narrows the list as you search, by title, code or author, and offers a way back", async () => {
    drafts = [
      row({ code: "OPP-0001", title: "Score drop explainer" }),
      row({
        code: "OPP-0002",
        title: "Weekly leaderboard",
        author: { id: 9, name: "Ravi" },
        mine: false,
      }),
    ];
    renderPage();
    const search = screen.getByRole("searchbox", { name: copy().searchLabel });

    // A row leaving the list fades out first, so it is gone a moment later, not at once.
    fireEvent.change(search, { target: { value: "leaderboard" } });
    await waitFor(() => expect(screen.queryByText("Score drop explainer")).not.toBeInTheDocument());
    expect(screen.getByText("Weekly leaderboard")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "ravi" } });
    expect(screen.getByText("Weekly leaderboard")).toBeInTheDocument();

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(await screen.findByText(copy().noMatches)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.filter.clear }));
    expect(screen.getByText("Score drop explainer")).toBeInTheDocument();
  });

  it("Start new draft makes an empty draft at once and opens it beside the list", async () => {
    drafts = [row({ title: "Quiet one" })];
    renderPage();
    expect(screen.getByText(copy().paneEmpty)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: copy().startNew }));

    // The card exists as soon as you ask: one blank draft is made, then opened by its code.
    await waitFor(() =>
      expect(screen.getByTestId("where")).toHaveTextContent("/roadmap/drafts?open=OPP-0900"),
    );
    expect(createDraft).toHaveBeenCalledWith({ blank: true });
    expect(screen.getByTestId("draft-pane")).toHaveTextContent("OPP-0900");
    // The other drafts stay in the list.
    expect(screen.getByText("Quiet one")).toBeInTheDocument();
  });

  it("pressing Start new draft again opens your empty draft instead of making another", async () => {
    drafts = [row({ code: "OPP-0050", title: "Untitled", blank: true })];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: copy().startNew }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("?open=OPP-0050"));
    expect(createDraft).not.toHaveBeenCalled();
  });

  it("tells you when it could not start a draft, and opens nothing", async () => {
    createDraft.mockReturnValue({ unwrap: () => Promise.reject(new Error("nope")) });
    drafts = [];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: copy().startNew }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(copy().startNewFailed));
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/roadmap\/drafts$/);
  });

  it("opens the draft you pick in the pane, marked as the open one", () => {
    drafts = [
      row({ code: "OPP-0001", title: "Quiet one" }),
      row({ code: "OPP-0002", title: "Other" }),
    ];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: copy().continueLabel("Other") }));
    expect(screen.getByTestId("draft-pane")).toHaveTextContent("OPP-0002");
    expect(screen.getByTestId("where")).toHaveTextContent("?open=OPP-0002");
    expect(screen.getByText("Other").closest("li")).toHaveAttribute("aria-current", "true");
  });

  it("has no pane below laptop width: a row opens the draft's own page, and the empty-list text stays", () => {
    breakpoint = "tablet";
    drafts = [row({ code: "OPP-0001", title: "Quiet one" })];
    renderPage();
    expect(screen.queryByText(copy().paneEmpty)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy().continueLabel("Quiet one") }));
    expect(screen.queryByTestId("draft-pane")).not.toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/roadmap/i/");
  });

  it("starts a draft from a labelled button at the top, with or without drafts", () => {
    drafts = [row({ title: "Quiet one" })];
    const { unmount } = renderPage();
    expect(screen.getByRole("button", { name: copy().startNew })).toBeInTheDocument();
    unmount();

    drafts = [];
    renderPage();
    expect(screen.getByText(copy().empty)).toBeInTheDocument();
    // One way in, not two: the empty state does not add a second button.
    expect(screen.getAllByRole("button", { name: copy().startNew })).toHaveLength(1);
  });

  it("lets you archive your own draft, says where it went, and closes the pane if it was open", async () => {
    drafts = [row({ code: "OPP-0001", title: "Quiet one" })];
    renderPage("/roadmap/drafts?open=OPP-0001");
    expect(screen.getByTestId("draft-pane")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: copy().archiveLabel("Quiet one") }));
    expect(archive).toHaveBeenCalledWith("OPP-0001");
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copy().archivedToast));
    await waitFor(() => expect(screen.queryByTestId("draft-pane")).not.toBeInTheDocument());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/roadmap\/drafts$/);
  });

  it("tells you when it could not archive", async () => {
    archive.mockReturnValue({ unwrap: () => Promise.reject(new Error("nope")) });
    drafts = [row({ title: "Quiet one" })];
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: copy().archiveLabel("Quiet one") }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(copy().archiveFailed));
  });

  it("offers no Archive on someone else's draft", () => {
    drafts = [
      row({ code: "OPP-0003", title: "Theirs", mine: false, author: { id: 9, name: "Ravi" } }),
    ];
    renderPage();
    expect(screen.queryByRole("button", { name: /^Archive /i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy().openLabel("Theirs") })).toBeInTheDocument();
  });
});

import "@constants";
import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import type { RoadmapCan, RoadmapItemDetail, RoadmapItemRow } from "@types";

const mockPatch = vi.fn();
const mockStar = vi.fn();
const mockWatch = vi.fn();
const mockAllocate = vi.fn();
const mockOpportunity = vi.fn((_id: string, opts?: { skip?: boolean }) =>
  opts?.skip ? { data: undefined } : { data: { id: "opp-uuid-388", myVotes: 0, stage: "new" } },
);

// Partial: the real module keeps baseAPI and the store intact; only the hooks under test are stubbed.
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapOpportunityQuery: (id: string, opts?: { skip?: boolean }) =>
    mockOpportunity(id, opts),
  useGetRoadmapVoteBudgetQuery: (_arg: unknown, opts?: { skip?: boolean }) =>
    opts?.skip ? { data: undefined } : { data: { available: 10 } },
  useSetRoadmapAllocationMutation: () => [mockAllocate],
  usePatchRoadmapItemMutation: () => [mockPatch],
  useSetRoadmapStarMutation: () => [mockStar],
  useSetRoadmapWatchMutation: () => [mockWatch],
}));
vi.mock("../components/VoteButton", () => ({
  VoteButton: ({
    onSetVotes,
  }: {
    onSetVotes: (id: string, next: number, prev: number) => void;
  }) => (
    <button type="button" onClick={() => onSetVotes("opp-uuid-388", 1, 0)}>
      vote-button
    </button>
  ),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { deriveNavigationItems } from "../../../utils/navigation";
import { setReduceMotionSwitch, __resetReduceMotionForTests } from "../../../motion/roadmapMotion";
import { fromDropdownState, toDropdownState } from "../components/FilterControls";
import { IdeaStar, IdeaTitle, IdeaVotes, PrimaryAction } from "../components/IdeaControls";
import { QueueList, sectionsFor } from "../components/QueueList";
import { QueueRow } from "../components/QueueRow";
import { Tracker } from "../components/Tracker";
import { applyPresence } from "../hooks/useRoadmapRealtime";
import { primaryActionFor } from "../utils/primaryAction";

// jsdom has no PointerEvent; without it pointerType is dropped and hover-vs-touch can't be told.
class PointerEventStub extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}
beforeAll(() => {
  (window as unknown as { PointerEvent: unknown }).PointerEvent = PointerEventStub;
});
afterAll(() => {
  delete (window as unknown as { PointerEvent?: unknown }).PointerEvent;
});

const row = (overrides: Partial<RoadmapItemRow> = {}): RoadmapItemRow => ({
  id: "opp-uuid-388",
  code: "OPP-388",
  title: "Streak on start screen",
  shownStage: "planning",
  stage: "being_built",
  statusParts: {
    stage: "planning",
    step: "design",
    leadUserId: 2,
    prdPercent: 100,
    openQuestions: 0,
    designAwaitingApproval: true,
  },
  author: { id: 1, name: "Ravi", role: "idea" },
  lead: { id: 2, name: "Priya", role: "builder" },
  votes: 23,
  votedByMe: false,
  starred: false,
  unread: true,
  whyHere: { kind: "agentQuestion", phase: "plan", questionPreview: "which learners first?" },
  updatedAt: "2026-11-10T00:00:00Z",
  stageSince: "2026-11-06T00:00:00Z",
  ...overrides,
});

const detail = (
  can: RoadmapCan,
  overrides: Partial<RoadmapItemDetail> = {},
): RoadmapItemDetail => ({
  ...row(),
  summary: {},
  runs: [],
  prs: [],
  releases: [],
  people: [],
  can,
  watchLevel: "milestones",
  ...overrides,
});

const wrap = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe("controls follow can{} — absent, never greyed out (§4.0 #14)", () => {
  it("an Idea person sees no star button, no title editor and no build-side action", () => {
    const item = detail({ vote: true, watch: true, answer: true });
    wrap(
      <>
        <IdeaStar item={item} />
        <IdeaTitle item={item} as="h2" />
        <PrimaryAction item={item} onApproveDesign={vi.fn()} />
      </>,
    );
    expect(screen.queryByRole("button", { name: en.roadmapV2.actions.star })).toBeNull();
    expect(screen.queryByRole("textbox", { name: en.roadmapV2.actions.editTitle })).toBeNull();
    expect(screen.getByRole("heading", { name: "Streak on start screen" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: en.roadmapV2.actions.approveDesign })).toBeNull();
    // The quiet line stands where the action would be.
    expect(screen.getByText(/Priya builds this idea/)).toBeInTheDocument();
  });

  it("an Owner gets the star, the title editor and Approve design", () => {
    const onApprove = vi.fn();
    const item = detail({ star: true, editTitle: true, approveDesign: true, watch: true });
    wrap(
      <>
        <IdeaStar item={item} />
        <IdeaTitle item={item} as="h2" />
        <PrimaryAction item={item} onApproveDesign={onApprove} />
      </>,
    );
    expect(screen.getByRole("button", { name: en.roadmapV2.actions.star })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: en.roadmapV2.actions.editTitle })).toHaveValue(
      "Streak on start screen",
    );
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.actions.approveDesign }));
    expect(onApprove).toHaveBeenCalled();
  });

  it("locks voting when the server says so: the count stays, the control goes (US-16)", () => {
    wrap(<IdeaVotes item={detail({ vote: false }, { stage: "backlog" })} />);
    expect(screen.queryByRole("button", { name: "vote-button" })).toBeNull();
    expect(screen.getByText(en.roadmapV2.row.votes(23))).toBeInTheDocument();
    expect(screen.getByTitle(en.roadmapV2.row.votesClosed)).toBeInTheDocument();
  });

  it("follows the capability, not the legacy stage: open votes on any stage the server allows", () => {
    wrap(<IdeaVotes item={detail({ vote: true }, { stage: "being_built" })} />);
    expect(screen.getByRole("button", { name: "vote-button" })).toBeInTheDocument();
  });

  it("lets a voter take votes back from a declined idea, and nobody else (US-16)", () => {
    const voted = wrap(
      <IdeaVotes item={detail({ withdrawVote: true }, { stage: "declined", votedByMe: true })} />,
    );
    expect(screen.getByRole("button", { name: "vote-button" })).toBeInTheDocument();
    voted.unmount();
    wrap(
      <IdeaVotes item={detail({ withdrawVote: true }, { stage: "declined", votedByMe: false })} />,
    );
    expect(screen.queryByRole("button", { name: "vote-button" })).toBeNull();
  });

  it("gives the idea page the real VoteButton, keyed by the opportunity id", () => {
    mockOpportunity.mockClear();
    wrap(<IdeaVotes item={detail({ vote: true }, { stage: "backlog" })} />);
    expect(screen.getByRole("button", { name: "vote-button" })).toBeInTheDocument();
    expect(mockOpportunity).toHaveBeenCalledWith("opp-uuid-388", { skip: false });
  });

  it("shows the count without a control to someone who can't vote", () => {
    wrap(<IdeaVotes item={detail({ vote: false })} />);
    expect(screen.queryByRole("button", { name: "vote-button" })).toBeNull();
    expect(screen.getByText(en.roadmapV2.row.votes(23))).toBeInTheDocument();
  });

  it("stars optimistically and rolls back on failure", async () => {
    mockStar.mockReturnValueOnce({ unwrap: () => Promise.reject(new Error("no")) });
    wrap(<IdeaStar item={detail({ star: true })} />);
    const button = screen.getByRole("button", { name: en.roadmapV2.actions.star });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(mockStar).toHaveBeenCalledWith({ code: "OPP-388", starred: true });
    expect(screen.getByRole("button", { name: en.roadmapV2.actions.star })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("primaryActionFor follows the plan (US-28)", () => {
  const parts = (over: Record<string, unknown>) => ({
    stage: "planning" as const,
    step: "prd" as const,
    leadUserId: null,
    prdPercent: 40,
    openQuestions: 0,
    designAwaitingApproval: false,
    planClosed: null,
    ...over,
  });
  const unled = { shownStage: "planning" as const, lead: undefined };
  const owner = { closePlan: true, workPlan: true, approveDesign: true, pickLead: false };

  it("reads Continue planning, then Approve design, then Plan is ready", () => {
    expect(primaryActionFor(detail(owner, { ...unled, statusParts: parts({}) as never }))).toBe(
      "continuePlanning",
    );
    expect(
      primaryActionFor(
        detail(owner, {
          ...unled,
          statusParts: parts({ step: "design", designAwaitingApproval: true }) as never,
        }),
      ),
    ).toBe("approveDesign");
    expect(
      primaryActionFor(detail(owner, { ...unled, statusParts: parts({ step: "ready" }) as never })),
    ).toBe("closePlan");
  });

  it("never offers Pick a builder before the plan is ready, and only it after", () => {
    expect(
      primaryActionFor(
        detail(
          { ...owner, closePlan: false, pickLead: true },
          {
            ...unled,
            statusParts: parts({
              planClosed: { byUserId: 1, at: "2026-11-18T10:00:00Z" },
            }) as never,
          },
        ),
      ),
    ).toBe("pickLead");
  });

  it("labels Plan is ready with the new wording", () => {
    expect(en.roadmapV2.session.closePlan).toBe("Plan is ready");
    expect(en.roadmapV2.actions.continuePlanning).toBe("Continue planning");
  });
});

describe("primaryActionFor", () => {
  it("picks one action by stage and can{}, in the lifecycle's order", () => {
    // An Owner plans first: Start planning accepts an idea still waiting.
    expect(
      primaryActionFor(detail({ review: true, startPlanning: true }, { shownStage: "submitted" })),
    ).toBe("startPlanning");
    // A builder is never picked straight from review.
    expect(
      primaryActionFor(detail({ review: true, pickLead: true }, { shownStage: "submitted" })),
    ).toBeNull();
    const unled = { shownStage: "planning" as const, lead: undefined };
    expect(primaryActionFor(detail({ closePlan: true, pickLead: false }, unled))).toBe("closePlan");
    const closedParts = {
      stage: "planning" as const,
      step: "prd" as const,
      leadUserId: null,
      prdPercent: 50,
      openQuestions: 0,
      designAwaitingApproval: false,
      planClosed: { byUserId: 1, at: "2026-11-18T10:00:00Z" },
    };
    expect(
      primaryActionFor(detail({ pickLead: true }, { ...unled, statusParts: closedParts })),
    ).toBe("pickLead");
    expect(primaryActionFor(detail({ approveDesign: true }))).toBe("approveDesign");
    expect(primaryActionFor(detail({}))).toBeNull();
  });

  it("gives the builder Mark released once building, and never Released on its own", () => {
    const building = {
      shownStage: "building" as const,
      statusParts: {
        stage: "building" as const,
        where: "here" as const,
        leadUserId: 2,
        externalBuild: null,
        repos: [],
        openPrs: [],
        mergedPrs: 1,
        waitingForPr: false,
        releasing: false,
        heldReason: null,
        workLive: true,
      },
    };
    expect(primaryActionFor(detail({ markReleased: true }, building))).toBe("markReleased");
    expect(primaryActionFor(detail({ merge: true, markReleased: true }, building))).toBe("merge");
    expect(primaryActionFor(detail({}, building))).toBeNull();
  });

  it("renders nothing for the actions later phases build", () => {
    const { container } = wrap(
      <PrimaryAction
        item={detail(
          { merge: true },
          {
            shownStage: "building",
            statusParts: {
              stage: "building",
              where: "here",
              leadUserId: 2,
              externalBuild: null,
              repos: [],
              openPrs: [],
              mergedPrs: 0,
              waitingForPr: false,
              releasing: false,
              heldReason: null,
            },
          },
        )}
        onApproveDesign={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("QueueRow", () => {
  const actions = {
    onOpen: vi.fn(),
    onMarkRead: vi.fn(),
    onCopyLink: vi.fn(),
  };
  beforeEach(() => Object.values(actions).forEach(fn => fn.mockReset()));

  const renderRow = (props: Partial<React.ComponentProps<typeof QueueRow>> = {}) =>
    render(
      <ul>
        <QueueRow row={row()} selected={false} touch={false} index={0} {...actions} {...props} />
      </ul>,
    );

  it("names the open button with the code, title and unread state", () => {
    renderRow();
    fireEvent.click(
      screen.getByRole("button", {
        name: en.roadmapV2.row.openUnread("OPP-388", "Streak on start screen"),
      }),
    );
    expect(actions.onOpen).toHaveBeenCalledWith("OPP-388");
    expect(screen.getByText("Plan agent asks: which learners first?")).toBeInTheDocument();
  });

  it("shows the queue rank when the idea is ranked, and nothing when it is not", () => {
    const { unmount } = renderRow({ row: row({ queueRank: 3 }) });
    expect(screen.getByTestId("queue-rank")).toHaveTextContent("#3");
    unmount();
    renderRow({ row: row({ queueRank: null }) });
    expect(screen.queryByTestId("queue-rank")).toBeNull();
  });

  it("shows no votes and no menu in the row: it is read, then opened", () => {
    renderRow();
    expect(screen.queryByRole("button", { name: "vote-button" })).toBeNull();
    expect(screen.queryByRole("button", { name: en.roadmapV2.row.actions("OPP-388") })).toBeNull();
  });

  it("prefetches after a 150 ms mouse hover, but not for a touch", () => {
    vi.useFakeTimers();
    const onPrefetch = vi.fn();
    renderRow({ onPrefetch });
    const button = screen.getByRole("button", { name: /Open IDEA-388/ });
    fireEvent.pointerEnter(button, { pointerType: "touch" });
    vi.advanceTimersByTime(200);
    expect(onPrefetch).not.toHaveBeenCalled();
    fireEvent.pointerEnter(button, { pointerType: "mouse" });
    vi.advanceTimersByTime(200);
    expect(onPrefetch).toHaveBeenCalledWith("OPP-388");
    vi.useRealTimers();
  });

  it("on touch, the swipe actions are there, revealed by a swipe", () => {
    renderRow({ touch: true });
    expect(screen.getAllByText(en.roadmapV2.row.markRead).length).toBeGreaterThan(0);
  });
});

describe("Tracker markup", () => {
  it("draws a terminal stage without putting a block inside a paragraph", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { container } = render(<Tracker stage="not_pursuing" />);
    expect(container.querySelector("p")).toBeNull();
    expect(screen.getByRole("group", { name: en.roadmapV2.trackerLabel })).toBeInTheDocument();
    expect(
      errors.mock.calls.filter(call => String(call[0]).includes("validateDOMNesting")),
    ).toEqual([]);
    errors.mockRestore();
  });
});

describe("reduced motion lands on the same final state", () => {
  afterEach(() => {
    setReduceMotionSwitch(false);
    __resetReduceMotionForTests();
  });

  const snapshot = () => {
    const { container, unmount } = render(
      <>
        <Tracker stage="planning" />
        <ul>
          <QueueRow
            row={row()}
            selected
            touch={false}
            index={3}
            onOpen={vi.fn()}
            onMarkRead={vi.fn()}
            onCopyLink={vi.fn()}
          />
        </ul>
      </>,
    );
    const text = container.textContent;
    const pressed = container.querySelector("[aria-current='true']") !== null;
    unmount();
    return { text, pressed };
  };

  it("for the tracker and a selected, unread row", () => {
    const moving = snapshot();
    setReduceMotionSwitch(true);
    const still = snapshot();
    expect(still).toEqual(moving);
    expect(still.text).toContain("Building");
  });
});

describe("QueueList", () => {
  const base = {
    isLoading: false,
    isFetching: false,
    isError: false,
    onRetry: vi.fn(),
    filtered: false,
    onClearFilters: vi.fn(),
    onSeeAll: vi.fn(),
    touch: false,
    held: false,
    onRelease: vi.fn(),
    onOpen: vi.fn(),
    onMarkRead: vi.fn(),
    onCopyLink: vi.fn(),
  };

  it("keeps Needs you visible and empty when nothing needs you", () => {
    render(
      <QueueList
        {...base}
        view="for-you"
        data={{ sections: { needsYou: [], yourIdeas: [row()], watching: [], recentlyShipped: [] } }}
      />,
    );
    expect(screen.getByText(en.roadmapV2.empty.needsYou)).toBeInTheDocument();
    expect(screen.getByText("Your ideas · 1")).toBeInTheDocument();
    expect(screen.queryByText(/Watching/)).toBeNull();
  });

  it("offers Clear filters when a filter matches nothing", () => {
    const onClearFilters = vi.fn();
    render(
      <QueueList
        {...base}
        filtered
        onClearFilters={onClearFilters}
        view="all"
        data={{ rows: [], total: 0 }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.filter.clear }));
    expect(onClearFilters).toHaveBeenCalled();
  });

  it("says All caught up on an empty To triage", () => {
    render(
      <QueueList
        {...base}
        view="to-triage"
        data={{ sections: { awaitingReview: [], needsLead: [], reassign: [] } }}
      />,
    );
    expect(screen.getByText(en.roadmapV2.empty.allCaughtUp)).toBeInTheDocument();
  });

  it("holds the order while held, and shows the refresh-order pill", () => {
    const a = row({ code: "OPP-1", title: "A" });
    const b = row({ code: "OPP-2", title: "B" });
    const { rerender, container } = render(
      <QueueList {...base} held view="all" data={{ rows: [a, b], total: 2 }} />,
    );
    rerender(<QueueList {...base} held view="all" data={{ rows: [b, a], total: 2 }} />);
    const codes = [...container.querySelectorAll("[data-code]")].map(el =>
      el.getAttribute("data-code"),
    );
    expect(codes).toEqual(["OPP-1", "OPP-2"]);
    expect(screen.getByRole("button", { name: en.roadmapV2.updatedPill })).toBeInTheDocument();
  });

  it("groups Leading by the one stage (US-01), Building first", () => {
    const sections = sectionsFor("leading", {
      rows: [
        row({ code: "OPP-1", ideaStage: "building" }),
        row({ code: "OPP-2", shownStage: "building", ideaStage: "building" }),
        row({ code: "OPP-4", ideaStage: "planned" }),
        row({ code: "OPP-3", shownStage: "shipped", ideaStage: "released" }),
      ],
      total: 4,
    });
    expect(sections.map(s => s.key)).toEqual(["building", "planned", "released"]);
    expect(sections[0].rows.map(r => r.code)).toEqual(["OPP-1", "OPP-2"]);
    expect(sections[0].label).toBe("Building");
    expect(sections[1].label).toBe("Planned");
  });
});

describe("filter dropdown mapping", () => {
  it("merges key by key: a missing section keeps its value, [] clears it", () => {
    const current = { stage: ["planning"], author: ["4"], starred: true };
    const next = fromDropdownState(current, { stage: [], flags: ["votedByMe"] });
    expect(next).toEqual({ author: ["4"], votedByMe: true });
  });

  it("round-trips, with month single-valued", () => {
    const state = toDropdownState({ month: "2026-12", openQuestion: true });
    expect(state.month).toEqual(["2026-12"]);
    expect(state.flags).toEqual(["openQuestion"]);
    expect(fromDropdownState({}, { month: ["2026-11", "2027-01"] }).month).toBe("2027-01");
  });
});

describe("presence", () => {
  it("replaces a person's earlier beat, drops stale ones and never lists yourself", () => {
    const now = 100_000;
    const start = applyPresence(
      [],
      { code: "OPP-1", userId: 3, name: "Ana", kind: "viewing" },
      now,
    );
    const again = applyPresence(
      start,
      { code: "OPP-1", userId: 3, name: "Ana", kind: "viewing" },
      now + 1000,
    );
    expect(again).toHaveLength(1);
    const later = applyPresence(
      again,
      { code: "OPP-1", userId: 4, name: "Ravi", kind: "typing" },
      now + 40_000,
    );
    expect(later.map(p => p.name)).toEqual(["Ravi"]);
    expect(
      applyPresence([], { code: "OPP-1", userId: 9, name: "Me", kind: "viewing" }, now, 9),
    ).toEqual([]);
  });
});

describe("sidebar entry", () => {
  const args = {
    permissions: ["view:admin:product-roadmap"],
    features: ["product_roadmap"],
    savedOrder: undefined,
  };
  it("appears only for someone with a Roadmap role", () => {
    const off = deriveNavigationItems(args).map(i => i.id);
    const on = deriveNavigationItems({ ...args, roadmapV2: true }).map(i => i.id);
    expect(off).not.toContain("roadmap-v2");
    expect(on).toContain("roadmap-v2");
    // The old entry is untouched either way.
    expect(off.includes("product-roadmap")).toBe(on.includes("product-roadmap"));
  });

  it("never appears without the board's own grant", () => {
    expect(
      deriveNavigationItems({ ...args, permissions: ["other"], roadmapV2: true }).map(i => i.id),
    ).not.toContain("roadmap-v2");
  });
});

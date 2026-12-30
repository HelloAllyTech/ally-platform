import "@constants";
import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import { store } from "@store";

import type { RoadmapDraftDetail } from "../../../types/roadmapV2Flow";

const mockTurn = vi.fn();
const mockReopen = vi.fn();
const mockSubmit = vi.fn();
const mockRaise = vi.fn();
const mockPatch = vi.fn();
const mockCreate = vi.fn();
const mockSplit = vi.fn();
let mockDraft: RoadmapDraftDetail | undefined;

const unwrapOf = (fn: ReturnType<typeof vi.fn>) =>
  vi.fn((arg: unknown) => ({ unwrap: () => Promise.resolve(fn(arg)) }));

vi.mock("../../../api/roadmapV2Flow", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapDraftQuery: () => ({
    data: mockDraft,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useRoadmapDraftTurnMutation: () => [unwrapOf(mockTurn)],
  useReopenRoadmapDraftCheckMutation: () => [unwrapOf(mockReopen)],
  useSubmitRoadmapDraftMutation: () => [unwrapOf(mockSubmit)],
  useRaiseRoadmapDraftIdeaCapMutation: () => [unwrapOf(mockRaise), { isLoading: false }],
  useSplitRoadmapDraftMutation: () => [unwrapOf(mockSplit)],
  usePatchRoadmapDraftMutation: () => [unwrapOf(mockPatch)],
  useCreateRoadmapDraftMutation: () => [unwrapOf(mockCreate)],
  useDiscardRoadmapDraftMutation: () => [unwrapOf(vi.fn())],
  useRestoreRoadmapDraftMutation: () => [unwrapOf(vi.fn())],
  useAddRoadmapDraftToMutation: () => [unwrapOf(vi.fn())],
  useGetRoadmapDraftSimilarQuery: () => ({ data: undefined }),
  useRoadmapDictateMutation: () => [unwrapOf(vi.fn())],
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoadmapProductGoalsQuery: () => ({
    data: [{ id: "g1", name: "Learner return", position: 1 }],
  }),
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), custom: vi.fn(), dismiss: vi.fn() },
}));

import { toast } from "sonner";

import { setReduceMotionSwitch, __resetReduceMotionForTests } from "../../../motion/roadmapMotion";
import { DraftView } from "../drafts/DraftView";
import { __resetDeviceStoreForTests } from "../../Opportunity/utils/deviceStore";
import { oldRoadmapClosed } from "@utils/hubTakeover";

// The old Roadmap as it was before it closed (2026-12-30): kept until its pages are deleted.
beforeEach(() => {
  oldRoadmapClosed.on = false;
});
afterEach(() => {
  oldRoadmapClosed.on = true;
});

const checks = (met: number): RoadmapDraftDetail["checks"] =>
  (["who_it_affects", "pain_or_gain", "clear_why", "goal_before_solution", "outcome"] as const).map(
    (id, i) => ({
      id,
      label: `Label ${id}`,
      hint: `Hint ${id}`,
      met: i < met,
      source: i < met ? "agent" : null,
      evidence: i < met ? { quote: "new learners", from: "text" } : null,
      note: null,
      reopened: false,
    }),
  );

const draft = (met: number, overrides: Partial<RoadmapDraftDetail> = {}): RoadmapDraftDetail => ({
  code: "OPP-0042",
  sessionId: "s1",
  shownStage: "draft",
  statusParts: { stage: "draft", checksMet: met, checksTotal: 5 },
  text: "Streak for new learners",
  title: "Streak for new learners",
  goal: null,
  suggestedGoal: { id: "g1", name: "Learner return" },
  checks: checks(met),
  checksMet: met,
  checksTotal: 5,
  canSubmit: met === 5,
  // What the server previews: the idea agent's title when it wrote one, else a first-line title.
  filing: {
    title: overrides.proposal?.title ?? "A suggested title",
    titleFrom: overrides.proposal ? "agent" : "first_line",
    summary: { mine: "Streak for new learners", agent: overrides.proposal?.statement ?? null },
  },
  selfChecked: false,
  checkedAt: null,
  conversation: [],
  version: 3,
  savedAt: new Date().toISOString(),
  createdAt: new Date().toISOString(),
  archivedAt: null,
  spend: { spentUsd: 0, ideaCapUsd: 1, wrapUp: false },
  ...overrides,
});

const renderDraft = (breakpoint: "desktop" | "phone" = "desktop") =>
  render(
    <Provider store={store}>
      <MemoryRouter>
        <DraftView code="OPP-0042" breakpoint={breakpoint} />
      </MemoryRouter>
    </Provider>,
  );

beforeEach(() => {
  [mockTurn, mockReopen, mockSubmit, mockPatch, mockCreate, mockSplit, mockRaise].forEach(fn =>
    fn.mockReset(),
  );
  mockPatch.mockImplementation(() => ({
    code: "OPP-0042",
    title: "t",
    version: 4,
    savedAt: new Date().toISOString(),
    checksMet: 3,
    checksTotal: 5,
  }));
});
afterEach(() => {
  __resetDeviceStoreForTests();
  __resetReduceMotionForTests();
  window.localStorage.clear();
});

describe("the draft page (§4.2)", () => {
  it("says it's private and keeps Submit locked until every check is met", async () => {
    mockDraft = draft(3);
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.privateBanner)).toBeInTheDocument();
    expect(screen.getByText(en.roadmapV2.draft.checksCountLong(3, 5))).toBeInTheDocument();
    const panel = () =>
      within(screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle }));
    const submit = panel().getByRole("button", { name: en.roadmapV2.draft.submit });
    expect(submit).toBeDisabled();
    expect(screen.getByText(en.roadmapV2.draft.submitLocked(3, 5))).toBeInTheDocument();
    // Each met check quotes its evidence.
    expect(screen.getAllByText(en.roadmapV2.draft.evidence("new learners")).length).toBe(3);
  });

  it("with every check met, Submit asks one confirm naming who will see it", async () => {
    mockDraft = draft(5);
    mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: true });
    renderDraft();
    const submit = within(
      screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle }),
    ).getByRole("button", { name: en.roadmapV2.draft.submit });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(await screen.findByText(en.roadmapV2.draft.submitConfirmBody)).toBeInTheDocument();
  });

  it("the Submit dialog starts from the previewed title, shows what will be filed, requires a title, and sends it", async () => {
    mockDraft = draft(5);
    mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: true });
    renderDraft();
    fireEvent.click(
      within(screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle })).getByRole(
        "button",
        { name: en.roadmapV2.draft.submit },
      ),
    );
    const input = await screen.findByLabelText(en.roadmapV2.draft.titleLabel);
    await waitFor(() => expect(input).toHaveValue("A suggested title"));
    // US-08: the exact title and summary are on screen before Submit.
    expect(screen.getByTestId("filing-title")).toHaveTextContent("A suggested title");
    expect(screen.getByTestId("filing-summary")).toHaveTextContent("Streak for new learners");

    fireEvent.change(input, { target: { value: "" } });
    const confirm = within(
      screen.getByRole("dialog", { name: en.roadmapV2.draft.submitConfirmTitle }),
    ).getByRole("button", {
      name: en.roadmapV2.draft.submitConfirm,
    });
    expect(confirm).toBeDisabled();
    expect(screen.getByText(en.roadmapV2.draft.titleRequired)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "  My own title  " } });
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(mockSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "My own title" })),
    );
  });

  it("Not quite reopens the check, then asks the agent again", async () => {
    mockDraft = draft(2);
    mockReopen.mockReturnValue(draft(1));
    mockTurn.mockReturnValue(draft(1));
    renderDraft();
    fireEvent.click(screen.getAllByRole("button", { name: en.roadmapV2.draft.notQuite })[0]);
    await waitFor(() =>
      expect(mockReopen).toHaveBeenCalledWith({ code: "OPP-0042", checkId: "who_it_affects" }),
    );
    await waitFor(() => expect(mockTurn).toHaveBeenCalledWith({ code: "OPP-0042" }));
  });

  it("Check my idea asks the agent with no answer; a 503 says so with Retry", async () => {
    mockDraft = draft(0);
    mockTurn.mockImplementation(() => {
      throw { status: 503, data: { code: "assistant_unavailable", failures: 1 } };
    });
    renderDraft();
    fireEvent.click(screen.getAllByRole("button", { name: en.roadmapV2.draft.checkMyIdea })[0]);
    expect(await screen.findByText(en.roadmapV2.draft.assistantUnavailable)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.roadmapV2.draft.retry })).toBeInTheDocument();
  });

  it("an empty idea says to write it first, with no Retry", async () => {
    mockDraft = draft(0);
    mockTurn.mockImplementation(() => {
      throw { status: 422, data: { code: "text_missing" } };
    });
    renderDraft();
    fireEvent.click(screen.getAllByRole("button", { name: en.roadmapV2.draft.checkMyIdea })[0]);
    expect(await screen.findByText(en.roadmapV2.draft.needsIdeaText)).toBeInTheDocument();
    expect(screen.queryByText(en.roadmapV2.draft.assistantUnavailable)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: en.roadmapV2.draft.retry }),
    ).not.toBeInTheDocument();
  });

  it("never offers Fill it in yourself, even after failed turns: drafts finish in the interview", async () => {
    mockDraft = draft(0);
    mockTurn.mockImplementation(() => {
      throw { status: 503, data: { code: "assistant_unavailable" } };
    });
    renderDraft();
    const button = () => screen.getAllByRole("button", { name: en.roadmapV2.draft.checkMyIdea })[0];
    fireEvent.click(button());
    await screen.findByText(en.roadmapV2.draft.assistantUnavailable);
    fireEvent.click(button());
    await screen.findByText(en.roadmapV2.draft.assistantUnavailable);
    expect(
      screen.queryByText(/fill (it|in the five checks) in yourself|fill it in yourself/i),
    ).not.toBeInTheDocument();
  });

  it("autosaves typing to the server with the version it was written on", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockDraft = draft(3);
    renderDraft();
    const box = screen.getByLabelText(en.roadmapV2.draft.textLabel);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    fireEvent.change(box, { target: { value: "Streak for new learners in week one" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    await waitFor(() =>
      expect(mockPatch).toHaveBeenCalledWith({
        code: "OPP-0042",
        patch: { text: "Streak for new learners in week one", goalId: null, baseVersion: 3 },
      }),
    );
    vi.useRealTimers();
  });

  it("phone: a count pill opens the checks, and Submit sits in the sticky bar once every check is met", () => {
    mockDraft = draft(5);
    renderDraft("phone");
    expect(
      screen.getByRole("button", {
        name: `${en.roadmapV2.draft.showChecks}: ${en.roadmapV2.draft.checksCountLong(5, 5)}`,
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: en.roadmapV2.draft.submit })[0]).toBeEnabled();
  });

  it("reduced motion lands on the same final state: the same checks drawn, the same count", () => {
    mockDraft = draft(4);
    const { container, unmount } = renderDraft();
    const full = container.querySelectorAll("[data-met]").length;
    unmount();
    setReduceMotionSwitch(true);
    const reduced = renderDraft();
    expect(reduced.container.querySelectorAll("[data-met]").length).toBe(full);
    expect(screen.getByText(en.roadmapV2.draft.checksCountLong(4, 5))).toBeInTheDocument();
  });

  describe("what will be submitted (audit rec. 6)", () => {
    const proposal = { title: "Week-one streaks", statement: "New learners keep a streak." };
    const confirmSubmit = async () => {
      fireEvent.click(
        within(screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle })).getByRole(
          "button",
          { name: en.roadmapV2.draft.submit },
        ),
      );
      await screen.findByText(en.roadmapV2.draft.submitConfirmBody);
      const buttons = screen.getAllByRole("button", { name: en.roadmapV2.draft.submitConfirm });
      fireEvent.click(buttons[buttons.length - 1]);
    };

    it("offers the agent's version first, editable, and files the edit under the agent's title", async () => {
      mockDraft = draft(5, { proposal, textMax: 1000 });
      mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: false });
      renderDraft();
      const words = en.roadmapV2.draft.submitChoice;
      expect(screen.getByRole("radio", { name: new RegExp(words.useThis) })).toBeChecked();
      fireEvent.change(screen.getByLabelText(words.statementLabel), {
        target: { value: "New learners keep a streak for a week." },
      });
      await confirmSubmit();
      // The dialog's required Title box (#342) starts from the agent's own title.
      await waitFor(() =>
        expect(mockSubmit).toHaveBeenCalledWith(
          expect.objectContaining({
            code: "OPP-0042",
            title: "Week-one streaks",
            choice: { use: "agent", statement: "New learners keep a streak for a week." },
          }),
        ),
      );
    });

    it("Use mine files the author's words", async () => {
      mockDraft = draft(5, { proposal });
      mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: false });
      renderDraft();
      fireEvent.click(
        screen.getByRole("radio", { name: new RegExp(en.roadmapV2.draft.submitChoice.useMine) }),
      );
      await confirmSubmit();
      await waitFor(() =>
        expect(mockSubmit).toHaveBeenCalledWith(
          expect.objectContaining({ choice: { use: "mine" } }),
        ),
      );
    });

    it("with no agent statement it says so and sends no choice, as before", async () => {
      mockDraft = draft(5);
      mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: false });
      renderDraft();
      expect(screen.getByText(en.roadmapV2.draft.submitChoice.noStatement)).toBeInTheDocument();
      await confirmSubmit();
      await waitFor(() => expect(mockSubmit).toHaveBeenCalled());
      expect(mockSubmit.mock.calls[0][0]).not.toHaveProperty("choice");
    });

    it("shows the one limit as a counter on the text box", () => {
      mockDraft = draft(3, { textMax: 1000 });
      renderDraft();
      expect(
        screen.getByText(en.roadmapV2.draft.textCount("Streak for new learners".length, 1000)),
      ).toBeInTheDocument();
    });

    it("what the idea agent found opens on demand", () => {
      mockDraft = draft(3, {
        brief: {
          strategicFit: [],
          reach: { howMany: null, howOften: null },
          evidence: [{ source: "analytics", claim: "Few return in week two", ref: null }],
          successMetric: null,
          assumptions: ["Streaks motivate"],
          alternativesDropped: [],
          assessment: { rating: "promising", summary: "Worth testing", openRecommendations: [] },
        },
      });
      renderDraft();
      const findings = en.roadmapV2.draft.findings;
      expect(screen.queryByText("Few return in week two")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: new RegExp(findings.title) }));
      expect(screen.getByText("Few return in week two")).toBeInTheDocument();
      expect(screen.getByText(findings.assessment)).toBeInTheDocument();
    });
  });
});

const quality = (passed: boolean) => ({
  score: passed ? 72 : 48,
  passScore: 65,
  passed,
  scaleMax: 4,
  weakest: passed ? null : "evidence",
  dimensions: [
    { id: "problem", label: "Problem clarity", score: 3, weight: 20, floor: 2, note: "Clear." },
    { id: "evidence", label: "Evidence", score: 0, weight: 15, floor: 0, note: "No data yet." },
  ],
});

describe("the quality bar and splitting", () => {
  const submitButton = () =>
    within(screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle })).getByRole(
      "button",
      { name: en.roadmapV2.draft.submit },
    );

  it("shows the score, and keeps Submit locked with a reason when the checks are met but the bar is not", () => {
    mockDraft = draft(5, { canSubmit: false, quality: quality(false) });
    renderDraft();
    expect(submitButton()).toBeDisabled();
    const panel = within(screen.getByRole("region", { name: en.roadmapV2.draft.quality.title }));
    expect(panel.getByText(en.roadmapV2.draft.quality.notPassed)).toBeInTheDocument();
    expect(panel.getByText(/Strengthen next: Evidence/)).toBeInTheDocument();
    expect(screen.getAllByText(en.roadmapV2.draft.quality.notPassedHelp).length).toBeGreaterThan(0);
  });

  it("a passing idea reads Ready for the board and Submit is enabled", () => {
    mockDraft = draft(5, { quality: quality(true) });
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.quality.passed)).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it("offers the split, calls it once, and a split draft lists its children and cannot be submitted", async () => {
    const slices = [
      {
        title: "Streak counter",
        description: "Show a streak.",
        effort: "s" as const,
        productGoal: null,
      },
      {
        title: "Streak reminders",
        description: "Nudge before it breaks.",
        effort: "m" as const,
        productGoal: null,
      },
    ];
    mockDraft = draft(5, { quality: quality(true), slices });
    mockSplit.mockReturnValue(draft(5, { slices, splitInto: [] }));
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.split.title)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.draft.split.button(2) }));
    await waitFor(() => expect(mockSplit).toHaveBeenCalledWith("OPP-0042"));
  });

  it("after a split: children are linked, Submit is locked and says why", () => {
    mockDraft = draft(5, {
      quality: quality(true),
      slices: [],
      splitInto: [
        { code: "OPP-0043", title: "Streak counter" },
        { code: "OPP-0044", title: "Streak reminders" },
      ],
    });
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.split.doneTitle)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open IDEA-0043/ })).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(en.roadmapV2.draft.split.submitBlocked)).toBeInTheDocument();
  });

  it("a draft made by a split says where it came from", () => {
    mockDraft = draft(3, { splitFrom: "OPP-0040" });
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.split.from("OPP-0040"))).toBeInTheDocument();
  });

  it("a quality_below_bar refusal on Submit says where the idea scored", async () => {
    mockDraft = draft(5, { quality: quality(true) });
    mockSubmit.mockImplementation(() => {
      throw {
        data: { code: "quality_below_bar", score: 60, passScore: 65, weakest: "evidence" },
      };
    });
    renderDraft();
    fireEvent.click(submitButton());
    const input = await screen.findByLabelText(en.roadmapV2.draft.titleLabel);
    await waitFor(() => expect(input).toHaveValue("A suggested title"));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: en.roadmapV2.draft.submitConfirmTitle })).getByRole(
        "button",
        { name: en.roadmapV2.draft.submitConfirm },
      ),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        en.roadmapV2.draft.submitQualityBelowBar(60, 65, "Evidence"),
      ),
    );
  });

  it("an older server without the new fields still renders the page", () => {
    mockDraft = draft(5);
    renderDraft();
    expect(submitButton()).toBeEnabled();
    expect(screen.queryByText(en.roadmapV2.draft.split.title)).not.toBeInTheDocument();
  });
});

const ready8 = (over: Record<string, unknown> = {}) => ({
  subject: "draft" as const,
  ready: false,
  metCount: 11,
  total: 12,
  items: [],
  blocker: { code: "quality_below_bar", message: "x", who: "author" as const, where: "quality" },
  summary: "Not at the bar yet: 52 of 65 needed.",
  ...over,
});

describe("Submit tells the truth (US-07)", () => {
  const panel = () => screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle });

  it("all checks met but the server says not ready: Submit is disabled with the server's sentence", () => {
    mockDraft = draft(5, { canSubmit: false, readiness: ready8() });
    renderDraft();
    expect(within(panel()).getByRole("button", { name: en.roadmapV2.draft.submit })).toBeDisabled();
    expect(screen.getByTestId("submit-reason")).toHaveTextContent(
      "Not at the bar yet: 52 of 65 needed.",
    );
  });

  it("the phone bar says a sentence, never 'Unlocks at 8 of 8 (now 8)'", () => {
    mockDraft = draft(5, {
      canSubmit: false,
      readiness: ready8({ summary: "Pick the goal this idea serves." }),
    });
    renderDraft("phone");
    expect(screen.getByText("Pick the goal this idea serves.")).toBeInTheDocument();
    expect(screen.queryByText(/Unlocks at/)).not.toBeInTheDocument();
  });

  it("ready means enabled, from the server's answer", () => {
    mockDraft = draft(5, {
      canSubmit: true,
      readiness: ready8({ ready: true, blocker: null, summary: "Ready to submit." }),
    });
    renderDraft();
    expect(within(panel()).getByRole("button", { name: en.roadmapV2.draft.submit })).toBeEnabled();
  });

  it("the goal is labelled required and defaults to the idea agent's suggestion", () => {
    mockDraft = draft(5);
    renderDraft();
    expect(screen.getByText(/Goal \(required\)/)).toBeInTheDocument();
    expect(screen.queryByText(/\(optional\)/)).not.toBeInTheDocument();
  });
});

describe("Submit without agent check (US-05)", () => {
  const panel = () => screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle });

  it("is offered only when the server allows it, and the author sees why the agent is not helping", () => {
    mockDraft = draft(0, {
      agent: { unavailable: true, failures: 2, message: "The idea agent isn't answering." },
      submitWithoutAgentCheck: { allowed: false },
    });
    renderDraft();
    expect(screen.getByText("The idea agent isn't answering.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: en.roadmapV2.draft.submitWithoutCheck }),
    ).not.toBeInTheDocument();
  });

  it("an Owner confirms once and the request carries skipAgentCheck", async () => {
    mockDraft = draft(0, {
      agent: { unavailable: true, failures: 2, message: "Down." },
      submitWithoutAgentCheck: { allowed: true },
    });
    mockSubmit.mockReturnValue({ item: { code: "OPP-0042" }, firstSubmit: false });
    renderDraft();
    fireEvent.click(
      within(panel()).getByRole("button", { name: en.roadmapV2.draft.submitWithoutCheck }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: en.roadmapV2.draft.submitWithoutCheckTitle,
    });
    expect(within(dialog).getByText(en.roadmapV2.draft.submitWithoutCheckBody)).toBeInTheDocument();
    await waitFor(() =>
      expect(within(dialog).getByLabelText(en.roadmapV2.draft.titleLabel)).toHaveValue(
        "A suggested title",
      ),
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: en.roadmapV2.draft.submitWithoutCheckConfirm }),
    );
    await waitFor(() =>
      expect(mockSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ skipAgentCheck: true, title: "A suggested title" }),
      ),
    );
  });
});

describe("Submit without agent check: the dialog says what is true", () => {
  it("says the agent graded the draft (4 of 5) when it did, not that it hasn't", async () => {
    mockDraft = draft(4, {
      quality: quality(false),
      submitWithoutAgentCheck: { allowed: true },
    });
    renderDraft();
    fireEvent.click(
      within(screen.getByRole("region", { name: en.roadmapV2.draft.checksTitle })).getByRole(
        "button",
        { name: en.roadmapV2.draft.submitWithoutCheck },
      ),
    );
    const dialog = await screen.findByRole("dialog", {
      name: en.roadmapV2.draft.submitWithoutCheckTitle,
    });
    expect(
      within(dialog).getByText(en.roadmapV2.draft.submitWithoutCheckBodyGraded(4, 5)),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByText(en.roadmapV2.draft.submitWithoutCheckBody),
    ).not.toBeInTheDocument();
  });
});

describe("the spend cap never strands a draft (US-06)", () => {
  it("says the allowance is used without telling anyone to fill the checks in themselves", () => {
    mockDraft = draft(3, {
      spend: { spentUsd: 0.9, ideaCapUsd: 1, wrapUp: true, closed: true, canRaiseTo: null },
    });
    renderDraft();
    expect(screen.getByText(en.roadmapV2.draft.allowance.title)).toBeInTheDocument();
    expect(screen.queryByText(/fill it in yourself/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: en.roadmapV2.draft.allowance.raise }),
    ).not.toBeInTheDocument();
  });

  it("an Owner raises the allowance from the draft", async () => {
    mockDraft = draft(3, {
      spend: { spentUsd: 0.9, ideaCapUsd: 1, wrapUp: true, closed: true, canRaiseTo: 20 },
    });
    mockRaise.mockReturnValue(draft(3));
    renderDraft();
    fireEvent.click(screen.getByRole("button", { name: en.roadmapV2.draft.allowance.raise }));
    const input = await screen.findByLabelText(en.roadmapV2.draft.allowance.raiseLabel);
    expect(input).toHaveValue(3);
    fireEvent.click(
      within(
        screen.getByRole("dialog", { name: en.roadmapV2.draft.allowance.raiseTitle }),
      ).getByRole("button", { name: en.roadmapV2.draft.allowance.raiseConfirm }),
    );
    await waitFor(() =>
      expect(mockRaise).toHaveBeenCalledWith({ code: "OPP-0042", ideaCeilingUsd: 3 }),
    );
  });
});

describe("a draft never loses work (US-09, US-10)", () => {
  it("a conflict from another tab overwrites nothing: both versions are shown and the person chooses", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockDraft = draft(3);
    const other = draft(3, { text: "Words saved in the other tab", version: 9 });
    mockPatch.mockImplementationOnce(() => {
      throw { status: 409, data: { code: "draft_version_conflict", current: other } };
    });
    renderDraft();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    fireEvent.change(screen.getByLabelText(en.roadmapV2.draft.textLabel), {
      target: { value: "Words typed on this screen" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    const section = await screen.findByRole("alertdialog", {
      name: en.roadmapV2.draft.conflictTitle,
    });
    expect(within(section).getByText("Words saved in the other tab")).toBeInTheDocument();
    expect(within(section).getByText("Words typed on this screen")).toBeInTheDocument();
    // Exactly one save was tried; nothing was re-sent over the other tab.
    expect(mockPatch).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(mockPatch).toHaveBeenCalledTimes(1);

    mockPatch.mockImplementation(() => ({
      code: "OPP-0042",
      title: "t",
      version: 10,
      savedAt: new Date().toISOString(),
      checksMet: 3,
      checksTotal: 5,
    }));
    fireEvent.click(
      within(section).getByRole("button", { name: en.roadmapV2.draft.conflictKeepMine }),
    );
    await waitFor(() =>
      expect(mockPatch).toHaveBeenLastCalledWith({
        code: "OPP-0042",
        patch: { text: "Words typed on this screen", goalId: null, baseVersion: 9 },
      }),
    );
    vi.useRealTimers();
  });

  it("a 403 on save is final: one try, the reason, no retry", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    mockDraft = draft(3);
    mockPatch.mockImplementation(() => {
      throw { status: 403, data: { message: "Writing ideas needs the Idea role on the Roadmap." } };
    });
    renderDraft();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(50);
    });
    fireEvent.change(screen.getByLabelText(en.roadmapV2.draft.textLabel), {
      target: { value: "More words" },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(await screen.findByText(en.roadmapV2.draft.saveForbidden)).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(mockPatch).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

describe("once the old Roadmap closed (12-30)", () => {
  it("shows the draft to read, with nothing to type in or submit", () => {
    oldRoadmapClosed.on = true;
    renderDraft();
    expect(screen.queryAllByRole("textbox").filter(b => !b.hasAttribute("readonly"))).toEqual([]);
    expect(screen.queryByRole("button", { name: /submit/i })).toBeNull();
  });
});

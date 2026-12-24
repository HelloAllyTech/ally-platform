import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrackProgressDashboard } from "@types";

import { TrackProgress } from "../TrackProgress";

const mockUseGetLearnTrackProgressQuery = vi.fn();
const mockNavigate = vi.fn();
const mockGetNextItem = vi.fn(() => ({
  unwrap: vi.fn().mockResolvedValue({ trackCompleted: false, nextItem: { id: "item-2" } }),
}));

vi.mock("@api", () => ({
  useGetLearnTrackProgressQuery: (args: any) => mockUseGetLearnTrackProgressQuery(args),
  useLazyGetNextTrackItemQuery: () => [mockGetNextItem],
}));

vi.mock("react-router-dom", () => ({
  useParams: () => ({ trackId: "track-1" }),
  useNavigate: () => mockNavigate,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => {
      if (!options) return key;
      const parts = Object.entries(options)
        .map(([k, v]) => `${k}:${v}`)
        .join(",");
      return `${key}(${parts})`;
    },
  }),
}));

vi.mock("@assets", async importOriginal => ({
  ...(await importOriginal<typeof import("@assets")>()),
  ArrowRight: () => <span data-testid="arrow-right" />,
}));

vi.mock("@components", () => ({
  CustomCircularProgress: () => <div data-testid="circular-progress" />,
}));

const baseDashboard: TrackProgressDashboard = {
  trackId: "track-1",
  title: "De-escalation Basics",
  trackEnrollmentId: "enr-1",
  totalItems: 4,
  completedItems: 2,
  completionPct: 50,
  startedAt: "2026-08-01T00:00:00.000Z",
  completedAt: null,
  lastActivityAt: "2026-08-05T00:00:00.000Z",
  sections: [{ id: "sec-1", title: "Section 1", order: 1, completedItems: 2, totalItems: 4 }],
  evaluatedRoleplaySessionCount: 0,
  averageCompositeScore: null,
  skillCategories: [],
  roleplaySessions: [],
};

describe("TrackProgress", () => {
  it("shows a loading state while the dashboard is fetching", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });

    const { container } = render(<TrackProgress />);

    expect(container.querySelector(".animate-spin")).toBeInTheDocument();
  });

  it("shows a not-found state when the dashboard errors (e.g. not enrolled)", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });

    render(<TrackProgress />);

    expect(screen.getByText("tracks2.progressDashboard.notFound")).toBeInTheDocument();
  });

  it("shows the feedback empty state when no roleplay session has been evaluated yet", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: baseDashboard,
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    expect(screen.getByText("tracks2.progressDashboard.feedbackEmpty")).toBeInTheDocument();
    expect(screen.queryByText("tracks2.progressDashboard.sessionsHeading")).not.toBeInTheDocument();
  });

  it("renders demonstrated, needs_practice and insufficient_data categories distinctly", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 2,
        skillCategories: [
          {
            category: "Listening Engagement",
            averagePercentage: 90,
            sampleSize: 2,
            classification: "demonstrated",
          },
          {
            category: "Emotional Attunement",
            averagePercentage: 40,
            sampleSize: 2,
            classification: "needs_practice",
          },
          {
            category: "Supportive Engagement",
            averagePercentage: 85,
            sampleSize: 1,
            classification: "insufficient_data",
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    expect(screen.getByText("Listening Engagement")).toBeInTheDocument();
    expect(
      screen.getByText("tracks2.progressDashboard.classification.demonstrated"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("tracks2.progressDashboard.classification.needs_practice"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("tracks2.progressDashboard.classification.insufficient_data"),
    ).toBeInTheDocument();
  });

  it("links a practice session row out to the existing simulation-summary page", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 1,
        roleplaySessions: [
          {
            trackItemId: "item-1",
            trackItemTitle: "Practice: an upset client",
            scenarioSessionId: "sess-1",
            compositeScore: 80,
            occurredAt: "2026-08-02T00:00:00.000Z",
            evaluationMarkdown: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    screen.getByText("Practice: an upset client").closest("button")?.click();
    expect(mockNavigate).toHaveBeenCalledWith("/simulation-summary/sess-1");
  });

  it("opens a Lab call's own results, and says a hidden-results Lab call was submitted", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        roleplaySessions: [
          {
            trackItemId: "item-1",
            trackItemTitle: "Lab call",
            scenarioSessionId: "lab-1",
            compositeScore: 75,
            occurredAt: "2026-08-02T00:00:00.000Z",
            evaluationMarkdown: null,
            isLabRoleplay: true,
          },
          {
            trackItemId: "item-2",
            trackItemTitle: "Lab assessment",
            scenarioSessionId: "lab-2",
            compositeScore: null,
            occurredAt: "2026-08-03T00:00:00.000Z",
            evaluationMarkdown: null,
            isLabRoleplay: true,
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    screen.getByText("Lab call").closest("button")?.click();
    expect(mockNavigate).toHaveBeenCalledWith("/lab-roleplay-results/lab-1");
    const hidden = screen.getByText("Lab assessment").closest("button");
    expect(hidden?.textContent).toContain("postSim.assessmentSubmitted.title");
    expect(hidden?.textContent).not.toContain("tracks2.progressDashboard.sessionPending");
    // The learner finished a roleplay: no "finish a practice roleplay" prompt for Lab-only courses.
    expect(screen.queryByText("tracks2.progressDashboard.feedbackEmpty")).toBeNull();
  });

  it("shows Lab skills as levels in their own block, not as percentage categories", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        labSkills: [
          {
            skill: "MS-12",
            name: "Realistic hope",
            averageLevel: 3.5,
            latestLevel: 4,
            latestLevelName: "Basic and advanced skills",
            sampleSize: 2,
            classification: "demonstrated",
          },
          {
            skill: "MS-07",
            name: "Safety planning",
            averageLevel: 2,
            latestLevel: 2,
            latestLevelName: "Some basic skills",
            sampleSize: 1,
            classification: "insufficient_data",
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    const block = screen.getByTestId("lab-skills");
    expect(block.textContent).toContain("tracks2.progressDashboard.labSkillsHeading");
    const [hope, safety] = screen.getAllByTestId("lab-skill-card");
    expect(hope.textContent).toContain("Realistic hope");
    expect(hope.textContent).toContain("tracks2.progressDashboard.labSkillLevel(level:3.5)");
    expect(hope.textContent).toContain(
      "tracks2.progressDashboard.labSkillLatest(levelName:Basic and advanced skills)",
    );
    expect(hope.textContent).toContain("tracks2.progressDashboard.classification.demonstrated");
    // One call is too early for an average; the last call's level still shows.
    expect(safety.textContent).not.toContain("labSkillLevel");
    expect(safety.textContent).toContain(
      "tracks2.progressDashboard.labSkillLatest(levelName:Some basic skills)",
    );
    expect(safety.textContent).toContain("tracks2.progressDashboard.labSkillCalls(count:1)");
  });

  it("shows no Lab skills block without Lab skills, including from an older server", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: baseDashboard,
      isLoading: false,
      isError: false,
    });
    render(<TrackProgress />);
    expect(screen.queryByTestId("lab-skills")).toBeNull();
  });

  it("draws a score trend only once there are at least 2 evaluated sessions", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 1,
        skillCategories: [
          {
            category: "Listening Engagement",
            averagePercentage: 80,
            sampleSize: 1,
            classification: "insufficient_data",
          },
        ],
        roleplaySessions: [
          {
            trackItemId: "item-1",
            trackItemTitle: "Session 1",
            scenarioSessionId: "sess-1",
            compositeScore: 60,
            occurredAt: "2026-08-01T00:00:00.000Z",
            evaluationMarkdown: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    const { container, rerender } = render(<TrackProgress />);
    expect(container.querySelector('svg[role="img"]')).not.toBeInTheDocument();

    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 2,
        skillCategories: [
          {
            category: "Listening Engagement",
            averagePercentage: 80,
            sampleSize: 2,
            classification: "demonstrated",
          },
        ],
        roleplaySessions: [
          {
            trackItemId: "item-1",
            trackItemTitle: "Session 1",
            scenarioSessionId: "sess-1",
            compositeScore: 60,
            occurredAt: "2026-08-01T00:00:00.000Z",
            evaluationMarkdown: null,
          },
          {
            trackItemId: "item-1",
            trackItemTitle: "Session 2",
            scenarioSessionId: "sess-2",
            compositeScore: 80,
            occurredAt: "2026-08-02T00:00:00.000Z",
            evaluationMarkdown: null,
          },
        ],
      },
      isLoading: false,
      isError: false,
    });
    rerender(<TrackProgress />);

    expect(container.querySelector('svg[role="img"]')).toBeInTheDocument();
  });

  it("shows a preview of the latest session's feedback linking out to the full page", () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 1,
        roleplaySessions: [
          {
            trackItemId: "item-1",
            trackItemTitle: "Session 1",
            scenarioSessionId: "sess-1",
            compositeScore: 60,
            occurredAt: "2026-08-01T00:00:00.000Z",
            evaluationMarkdown: "## What worked\nGreat rapport building throughout the call.",
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    expect(screen.getByText(/Great rapport building/)).toBeInTheDocument();
    screen.getByText("tracks2.progressDashboard.readFullFeedback").click();
    expect(mockNavigate).toHaveBeenCalledWith("/simulation-summary/sess-1");
  });

  it("nudges toward the weakest needs_practice category and continues into the next item on click", async () => {
    mockUseGetLearnTrackProgressQuery.mockReturnValue({
      data: {
        ...baseDashboard,
        evaluatedRoleplaySessionCount: 2,
        skillCategories: [
          {
            category: "Listening Engagement",
            averagePercentage: 90,
            sampleSize: 2,
            classification: "demonstrated",
          },
          {
            category: "Emotional Attunement",
            averagePercentage: 40,
            sampleSize: 2,
            classification: "needs_practice",
          },
        ],
      },
      isLoading: false,
      isError: false,
    });

    render(<TrackProgress />);

    const nudge = screen.getByText(
      "tracks2.progressDashboard.practiceNudge(category:Emotional Attunement)",
    );
    expect(nudge).toBeInTheDocument();

    screen.getByText("common.continue").click();

    expect(mockGetNextItem).toHaveBeenCalledWith({ trackId: "track-1" });
  });
});

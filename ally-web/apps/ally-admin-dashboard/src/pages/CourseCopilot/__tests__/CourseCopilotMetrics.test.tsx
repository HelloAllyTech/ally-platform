import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

import { CourseCopilotMetrics } from "../CourseCopilotMetrics";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  InlineNotification: ({ title }: any) => <div role="alert">{title}</div>,
  SkeletonText: () => <div>Loading…</div>,
}));

let result: any;
const calls: any[] = [];
vi.mock("@api", () => ({
  useGetCourseCopilotMetricsQuery: (arg: unknown) => {
    calls.push(arg);
    return result;
  },
}));

const cohort = (over = {}) => ({
  courses: 0,
  started: 0,
  completed: 0,
  completionPct: null,
  medianDaysToComplete: null,
  ...over,
});

const metrics = (over: Record<string, unknown> = {}) => ({
  windowDays: 30,
  from: "2026-11-06T00:00:00Z",
  to: "2026-12-06T00:00:00Z",
  includeTestOrgs: false,
  funnel: { started: 20, briefComplete: 15, approved: 8, built: 7, published: 5, withLearners: 2 },
  publishedWithin7Days: 4,
  publishTimeKnown: 3,
  speed: {
    medianMinutesToBrief: 6,
    medianMinutesToApproval: 15,
    medianMinutesToBuilt: 25,
    medianHoursToPublish: 30,
  },
  effort: {
    medianTrainerMessages: 7,
    medianInterviewQuestions: 5,
    avgCostPerSessionUsd: 0.5,
    costPerPublishedCourseUsd: 2,
    totalCostUsd: 10,
  },
  quality: {
    generatedItems: 40,
    keptItems: 30,
    editedItems: 8,
    deletedItems: 2,
    buildJobs: 50,
    failedJobs: 5,
    quizzes: 10,
    disputedQuizzes: 1,
    publishedSessions: 4,
    publishedWithWarnings: 2,
  },
  learners: {
    copilot: cohort({
      courses: 2,
      started: 12,
      completed: 6,
      completionPct: 50,
      medianDaysToComplete: 3,
    }),
    handBuilt: cohort({ courses: 9, started: 3, completed: 1 }),
  },
  adoption: { coursesCreated: 10, coursesViaCopilot: 5, trainers: 4, repeatTrainers: 1 },
  ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <CourseCopilotMetrics />
    </MemoryRouter>,
  );

describe("CourseCopilotMetrics", () => {
  const s = en.courseCopilotMetrics;

  beforeEach(() => {
    calls.length = 0;
    result = { data: metrics(), isLoading: false, isFetching: false, isError: false };
  });

  it("shows the headline, funnel, quality and learner numbers", () => {
    renderPage();
    const headline = screen.getByTestId("metrics-headline");
    expect(within(headline).getByText("20")).toBeTruthy();
    expect(within(headline).getByText(s.headline.ofStarted("25%"))).toBeTruthy();
    expect(within(headline).getByText("30.0 h")).toBeTruthy();
    expect(within(headline).getByText(s.headline.timeKnown(3, 5))).toBeTruthy();
    expect(within(headline).getByText("$2.00")).toBeTruthy();

    const funnel = screen.getByTestId("metrics-funnel");
    expect(within(funnel).getByText(s.funnel.approved)).toBeTruthy();
    expect(within(funnel).getByText("(40%)")).toBeTruthy();

    const quality = screen.getByTestId("metrics-quality");
    expect(within(quality).getByText("75%")).toBeTruthy();
    expect(within(quality).getByText(s.quality.of(30, 40))).toBeTruthy();

    const learners = screen.getByTestId("metrics-learners");
    expect(within(learners).getByText("50%")).toBeTruthy();
    // Below the floor: no rate.
    expect(within(learners).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("asks for 30 days without test organisations, then follows the controls", () => {
    renderPage();
    expect(calls.at(-1)).toEqual({ days: 30, includeTestOrgs: false });
    fireEvent.click(screen.getByText(s.window(90)));
    expect(calls.at(-1)).toEqual({ days: 90, includeTestOrgs: false });
    fireEvent.click(screen.getByLabelText(s.includeTest));
    expect(calls.at(-1)).toEqual({ days: 90, includeTestOrgs: true });
  });

  it("hides the publish-time note when every time is known", () => {
    result = {
      data: metrics({ publishTimeKnown: 5 }),
      isLoading: false,
      isFetching: false,
      isError: false,
    };
    renderPage();
    expect(screen.queryByText(s.headline.timeKnown(5, 5))).toBeNull();
  });

  it("says so when there are no sessions, and when loading fails", () => {
    result = {
      data: metrics({
        funnel: {
          started: 0,
          briefComplete: 0,
          approved: 0,
          built: 0,
          published: 0,
          withLearners: 0,
        },
      }),
      isLoading: false,
      isFetching: false,
      isError: false,
    };
    const { unmount } = renderPage();
    expect(screen.getByText(s.empty)).toBeTruthy();
    unmount();

    result = { data: undefined, isLoading: false, isFetching: false, isError: true };
    renderPage();
    expect(screen.getByRole("alert").textContent).toBe(s.loadFailed);
  });
});

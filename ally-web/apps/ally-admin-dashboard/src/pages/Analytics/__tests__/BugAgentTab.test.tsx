import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BugHunterV2Metrics } from "@types";

let state: { data?: BugHunterV2Metrics; isLoading: boolean; isError: boolean } = {
  isLoading: false,
  isError: false,
};

// The tab calls one hook; a partial mock of `@api` pulls the store in circularly here.
vi.mock("@api", () => ({
  useGetBugHunterV2MetricsQuery: () => ({ ...state, refetch: vi.fn() }),
}));

// Legacy charts need a real layout engine; these tests are about the tab's numbers and states.
vi.mock("@ally-ui-mono/design-system/charts", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ColumnChart: () => <div data-testid="chart" />,
}));

import { BugAgentTab } from "../tabs/BugAgentTab";

const zero = {
  fixMerged: 0,
  closedByBugHunter: 0,
  closedAfterReview: 0,
  waitingOnPerson: 0,
  stillOpen: 0,
};

const metrics = (over: Partial<BugHunterV2Metrics> = {}): BugHunterV2Metrics => ({
  computedAt: "2026-12-07T06:00:00.000Z",
  since: "2026-11-23T06:00:00.000Z",
  totals: { ...zero, fixMerged: 4, closedByBugHunter: 12, waitingOnPerson: 6, checked: 37 },
  prs: {
    opened: 8,
    merged: 4,
    closedUnmerged: 1,
    open: 3,
    openedByBugHunter: 6,
    openedOnRequest: 2,
  },
  weeks: [{ week: "2026-11-30", ...zero, fixMerged: 4, checked: 20, prsOpened: 8, costUsd: 12.5 }],
  sources: [{ source: "reported", ...zero, fixMerged: 1, checked: 2 }],
  verdicts: {
    judged: 10,
    diagnosis: { correct: 8, wrong: 1, notABug: 1 },
    fix: { worked: 5, neededEdits: 2, wrong: 1, none: 2 },
  },
  staffReports: {
    count: 2,
    medianStartSeconds: 17,
    medianResultMinutes: 23,
    items: [
      { id: 38, outcome: "stillOpen", startSeconds: null, resultMinutes: null, prNumber: null },
      { id: 37, outcome: "fixMerged", startSeconds: 17, resultMinutes: 23, prNumber: 436 },
    ],
  },
  needsYou: {
    count: 6,
    oldestDays: 9.2,
    buckets: { underOneDay: 1, oneToThree: 2, threeToSeven: 1, overSeven: 2 },
  },
  cost: { totalUsd: 30, runs: 40, perRunUsd: 0.75, perFixUsd: 7.5 },
  ...over,
});

describe("BugAgentTab", () => {
  beforeEach(() => {
    state = { isLoading: false, isError: false };
  });

  it("shows the headline numbers", () => {
    state.data = metrics();
    render(<BugAgentTab />);
    const tile = (label: string) =>
      screen.getByText(label).closest(".analytics-kpi") as HTMLElement;
    expect(tile("Pull requests merged")).toHaveTextContent("80%"); // 4 of 5 decided
    expect(tile("Diagnosis right")).toHaveTextContent("89%"); // 8 of 9 right or wrong
    expect(tile("Staff report → first result")).toHaveTextContent("23 min");
    expect(tile("Staff report → work starts")).toHaveTextContent("17 s");
    expect(tile("Oldest waiting on a person")).toHaveTextContent("9 days");
    expect(tile("Cost per merged fix")).toHaveTextContent("$7.5");
  });

  it("lists staff reports newest first, with ones not started yet", () => {
    state.data = metrics();
    render(<BugAgentTab />);
    const rows = within(screen.getByTestId("bug-agent-staff-table")).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("#38");
    expect(rows[1]).toHaveTextContent("Not started");
    expect(rows[2]).toHaveTextContent("#436");
  });

  it("says when nothing waits on a person", () => {
    state.data = metrics({
      needsYou: {
        count: 0,
        oldestDays: null,
        buckets: { underOneDay: 0, oneToThree: 0, threeToSeven: 0, overSeven: 0 },
      },
    });
    render(<BugAgentTab />);
    expect(screen.getByText("None waiting")).toBeInTheDocument();
    expect(screen.getByText("Nothing is waiting on a person")).toBeInTheDocument();
  });

  it("names what is not measured yet", () => {
    state.data = metrics();
    render(<BugAgentTab />);
    expect(screen.getByTestId("bug-agent-not-tracked")).toHaveTextContent("stays fixed");
  });
});

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { copy } from "../copy";

const h = vi.hoisted(() => ({ runs: { current: { runs: [] as unknown[] } } }));

vi.mock("@api", () => ({
  useGetPmAgentRunsQuery: () => ({ data: h.runs.current, isLoading: false, isError: false }),
}));

import { RecentRuns } from "../RecentRuns";

describe("a run explains itself (US-47)", () => {
  it("shows the funnel in plain words and never the raw stop reason", () => {
    h.runs.current = {
      runs: [
        {
          id: "r1",
          status: "completed",
          trigger: "manual",
          startedAt: "2026-11-24T04:00:00Z",
          cardsCreated: 0,
          stopReasonText: "The run finished and found nothing new worth proposing.",
          funnel: {
            lanes: [{ lane: "analytics", outcome: "ok", candidates: 2, discarded: 0 }],
            proposed: 2,
            afterChecks: 0,
            afterCritic: null,
            created: 0,
            dropped: [{ reason: "Already on the roadmap", count: 2 }],
            summary:
              "The run finished and found nothing new worth proposing. The lanes proposed 2 candidates; 0 passed the checks.",
          },
        },
      ],
    };
    render(<RecentRuns />);
    expect(screen.getByText(/found nothing new worth proposing/)).toBeInTheDocument();
    expect(screen.getByText("Already on the roadmap (2)")).toBeInTheDocument();
    expect(screen.getByText("analytics: 2")).toBeInTheDocument();
    expect(screen.queryByText(/no_candidates/)).not.toBeInTheDocument();
  });
});

describe("copy", () => {
  it("header count is the open cards, not open minus needs-you (US-55)", () => {
    expect(copy.today(2, 2)).toBe("Today · 2 to review · 2 needs you");
  });

  it("Run now limits say when to come back (US-47)", () => {
    expect(copy.runNotStarted("cooldown", "2026-11-28T10:30:00Z")).toMatch(/Try again after/);
    expect(copy.runNotStarted("daily_limit")).toMatch(/3 times today/);
  });

  it("has no Slack setting any more (US-54) and dismiss is Withdraw (US-46)", () => {
    expect(JSON.stringify(copy)).not.toMatch(/Slack/);
    expect(copy.dismiss).toBe("Withdraw");
  });
});

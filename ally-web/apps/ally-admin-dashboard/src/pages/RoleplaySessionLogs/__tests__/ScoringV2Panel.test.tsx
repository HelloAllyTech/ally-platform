import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ScoringV2 } from "@types";

import { ScoringV2Panel } from "../ScoringV2Panel";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

const judged: ScoringV2 = {
  status: "scored",
  score: 40,
  percent: 57,
  v1Score: 90,
  behaviourPoints: 40,
  eventsScore: 0,
  shouldDoAvailable: 70,
  judgeModel: "gpt-5.4-mini",
  judgeRuns: 3,
  error: null,
  judgedAt: "2026-12-14T09:46:00.000Z",
  rows: [
    {
      category: "SHOULD_DO",
      verdict: "yes",
      points: 50,
      behaviours: [
        { name: "Reflects feelings", verdict: "yes", reason: "Named her exhaustion.", lines: [2] },
      ],
    },
    {
      category: "SHOULD_NOT_DO",
      verdict: "yes",
      points: -10,
      behaviours: [
        {
          name: "Gives advice",
          verdict: "yes",
          reason: "Told her to find a care home.",
          lines: [4],
          votes: { yes: 2, no: 1, unclear: 0 },
        },
      ],
    },
  ],
  lines: {
    2: { speaker: "helper", text: "You sound worn out." },
    4: { speaker: "helper", text: "You should find a care home." },
  },
};

describe("ScoringV2Panel", () => {
  it("puts the v2 score beside the real one, with each behaviour and the line it rests on", () => {
    render(<ScoringV2Panel scoringV2={judged} learnerScore={90} />);
    expect(screen.getByTestId("scoring-v2-score").textContent).toBe("40");
    expect(screen.getByText("57%")).toBeTruthy();
    expect(screen.getByText("Helpful behaviours")).toBeTruthy();
    expect(screen.getByText("Unhelpful behaviours")).toBeTruthy();
    expect(screen.getByText("Told her to find a care home.")).toBeTruthy();
    expect(screen.getByText(/You should find a care home/)).toBeTruthy();
    expect(screen.getByText(/judges: 2 seen · 1 not seen/)).toBeTruthy();
    expect(screen.getAllByTestId("scoring-v2-behaviour")).toHaveLength(2);
  });

  it("says when a session has not been judged, or could not be", () => {
    const { rerender } = render(<ScoringV2Panel scoringV2={null} learnerScore={70} />);
    expect(screen.getByText(/Not judged yet/)).toBeTruthy();
    rerender(
      <ScoringV2Panel
        scoringV2={{ ...judged, status: "failed", error: "model timed out" }}
        learnerScore={70}
      />,
    );
    expect(screen.getByText(/could not score this session: model timed out/)).toBeTruthy();
  });
});

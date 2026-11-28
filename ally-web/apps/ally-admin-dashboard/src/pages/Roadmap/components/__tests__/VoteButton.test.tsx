import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { RoadmapOpportunityStage, RoadmapOpportunityType } from "@types";

import { VoteButton } from "../VoteButton";

vi.mock("@api", () => ({
  useGetRoadmapBreadthQuery: () => ({ data: undefined }),
}));

const opportunity = (myVotes: number, stage = RoadmapOpportunityStage.PRIORITISED) =>
  ({ id: "opp-1", stage, type: RoadmapOpportunityType.IDEA, myVotes }) as never;

describe("VoteButton follows the server capability when given one (US-16)", () => {
  it("opens on a stage the legacy rule would lock, when the server allows voting", () => {
    render(
      <VoteButton
        opportunity={opportunity(1)}
        budget={{ available: 5 }}
        onSetVotes={vi.fn()}
        canAdd
        canRemove
      />,
    );
    expect(screen.getByRole("button", { name: /add a vote/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /remove a vote/i })).toBeEnabled();
  });

  it("withdraw only: remove works, add is closed with the reason", () => {
    render(
      <VoteButton
        opportunity={opportunity(2, RoadmapOpportunityStage.NEW)}
        budget={{ available: 5 }}
        onSetVotes={vi.fn()}
        canAdd={false}
        canRemove
        withdrawOnlyHint="take them back"
      />,
    );
    expect(screen.getByRole("button", { name: /add a vote/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /add a vote/i })).toHaveAttribute(
      "title",
      "take them back",
    );
    expect(screen.getByRole("button", { name: /remove a vote/i })).toBeEnabled();
  });

  it("locks with the given reason when the server allows neither", () => {
    render(
      <VoteButton
        opportunity={opportunity(2, RoadmapOpportunityStage.NEW)}
        budget={{ available: 5 }}
        onSetVotes={vi.fn()}
        canAdd={false}
        canRemove={false}
        lockedReason="closed now"
      />,
    );
    expect(screen.getByRole("img", { name: /closed now/ })).toBeInTheDocument();
  });
});

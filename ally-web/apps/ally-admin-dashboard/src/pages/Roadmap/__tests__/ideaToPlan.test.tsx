import "@constants";
import React from "react";

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { RoadmapItemRow, RoadmapPlanWaits } from "@types";

import { PlanWaits } from "../components/PlanWaits";
import { AuthorQuestionTag } from "../session/AuthorQuestionTag";
import { whyHereLine } from "../utils/copy";
import { whyRanksLine } from "../utils/whyRanks";

const row = (
  code: string,
  shownStage: string,
  queueRank: number | null = null,
  statusParts: Record<string, unknown> = {},
): RoadmapItemRow => ({
  id: `uuid-${code}`,
  code,
  title: code,
  shownStage: shownStage as RoadmapItemRow["shownStage"],
  statusParts,
  author: { id: 1, name: "Ravi", role: "idea" },
  votes: 0,
  queueRank,
  votedByMe: false,
  starred: false,
  unread: false,
  updatedAt: "",
  stageSince: "",
});

describe("whyRanksLine", () => {
  it("reads the server's object as one line", () => {
    expect(
      whyRanksLine({
        queueRank: 4,
        compositeScore: 12,
        votes: 12,
        voters: 3,
        goalsHelped: 2,
        goalsAssessed: 3,
        starred: true,
        rating: "strong",
      }),
    ).toBe(
      "#4 before building · 12 votes from 3 people · helps 2 of 3 goals · starred by an Owner",
    );
  });

  it("says nothing it has no facts for, and keeps plain text", () => {
    expect(whyRanksLine({ queueRank: null, votes: 0, voters: 0, goalsAssessed: 0 })).toBe("");
    expect(whyRanksLine("Top of the list")).toBe("Top of the list");
    expect(whyRanksLine(null)).toBe("");
  });
});

describe("why-here lines for the new notices", () => {
  it("words a question for the author, plan ready, an answer and what moved", () => {
    expect(
      whyHereLine({
        kind: "agentQuestion",
        phase: "plan",
        questionPreview: "Who hits it?",
        forAuthor: true,
      }),
    ).toBe("Plan agent asks you: Who hits it?");
    expect(whyHereLine({ kind: "notice", notice: "planReady", since: "" })).toBe(
      "The plan is ready to read",
    );
    expect(
      whyHereLine({
        kind: "notice",
        notice: "questionAnswered",
        since: "",
        by: { id: 1, name: "Ravi", role: "idea" },
      }),
    ).toBe("Ravi answered the agent's question");
    expect(whyHereLine({ kind: "notice", notice: "planOffered", since: "" })).toBe(
      "Expand it into a plan yourself, or ask the product owner",
    );
    expect(
      whyHereLine({
        kind: "notice",
        notice: "planHandedOver",
        since: "",
        by: { id: 1, name: "Ravi", role: "idea" },
      }),
    ).toBe("Ravi handed you the plan interview");
    expect(whyHereLine({ kind: "notice", notice: "planHandedOver", since: "" })).toBe(
      "A plan interview is waiting for an Owner",
    );
    expect(whyHereLine({ kind: "progress", notice: "planClosed" })).toBe("Plan is ready");
    expect(whyHereLine({ kind: "progress" })).toBe("Moved since you last looked");
  });
});

describe("AuthorQuestionTag", () => {
  it("names the author on their question only", () => {
    const item = { author: { id: 1, name: "Ravi", role: "idea" as const } };
    const { rerender } = render(<AuthorQuestionTag question={{ forAuthor: true }} item={item} />);
    expect(screen.getByText("For Ravi, who wrote the idea")).toBeTruthy();
    rerender(<AuthorQuestionTag question={{}} item={item} />);
    expect(screen.queryByText(/who wrote the idea/)).toBeNull();
  });
});

describe("PlanWaits", () => {
  const waits: RoadmapPlanWaits = {
    acceptedUnplannedNow: 187,
    planningNow: 2,
    submittedToPlanning: { n: 3, medianMs: 2 * 86_400_000, p75Ms: 3 * 86_400_000 },
    planningToClosed: { n: 0, medianMs: null, p75Ms: null },
    authorLooked: { closed: 4, opened: 3 },
  };

  it("shows the waits after review, and nothing from an older server", () => {
    const { container, rerender } = render(<PlanWaits waits={waits} />);
    expect(screen.getByText("Waits after review")).toBeTruthy();
    expect(screen.getByText("187")).toBeTruthy();
    expect(screen.getByText("3 of 4")).toBeTruthy();
    rerender(<PlanWaits />);
    expect(container.textContent).toBe("");
  });
});

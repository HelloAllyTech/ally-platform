import { describe, expect, it } from "vitest";

import { cardIdeaStage, freshnessAge, relativeTime, stepIndex } from "../format";
import { deriveStatusKind } from "../statePanels";
import { stateOf } from "./fixtures";

describe("format", () => {
  it("renders relative times", () => {
    const now = Date.parse("2026-11-17T12:00:00Z");
    expect(relativeTime("2026-11-15T12:00:00Z", now)).toBe("2d ago");
    expect(relativeTime("2026-11-17T09:00:00Z", now)).toBe("3h ago");
    expect(relativeTime("2026-11-17T12:00:20Z", now)).toBe("just now");
  });
  it("flags evidence older than a week as stale", () => {
    expect(freshnessAge(10)?.stale).toBe(true);
    expect(freshnessAge(2)).toEqual({ label: "2 days ago", stale: false });
  });
  it("maps statuses and the Roadmap's one stage (US-01) to Filing and the five stage steps", () => {
    expect(stepIndex("queued")).toBe(0);
    expect(stepIndex("needs_attention")).toBe(0);
    // The server's one stage word: Drafted, Planning, Planned, Building, Released.
    expect(stepIndex("filed", { ideaStage: "drafted" })).toBe(1);
    expect(stepIndex("filed", { ideaStage: "planning" })).toBe(2);
    expect(stepIndex("filed", { ideaStage: "planned" })).toBe(3);
    expect(stepIndex("filed", { ideaStage: "building" })).toBe(4);
    expect(stepIndex("filed", { ideaStage: "released" })).toBe(5);
    expect(stepIndex("released")).toBe(5);
    // A backend without ideaStage: the finer stage, then the opportunity stage, still read.
    expect(stepIndex("filed", { stage: "new", shownStage: "submitted" })).toBe(1);
    expect(stepIndex("filed", { stage: "new", shownStage: "accepted" })).toBe(2);
    expect(stepIndex("filed", { stage: "new" })).toBe(1);
    expect(stepIndex("filed", { stage: "prioritised" })).toBe(2);
    // Not pursued, handed off, legacy: no stepper.
    expect(stepIndex("roadmap_archived")).toBe(-1);
    expect(stepIndex("withdrawn")).toBe(-1);
    expect(stepIndex("pr_open")).toBe(-1);
    expect(stepIndex("handed_off")).toBe(-1);
  });
  it("reads the card's stage word from ideaStage first", () => {
    expect(cardIdeaStage({ ideaStage: "planned", shownStage: "planning" })).toBe("planned");
    expect(cardIdeaStage({ shownStage: "closed" })).toBe("not_pursuing");
    expect(cardIdeaStage(null)).toBeNull();
  });
  it("picks one status to show", () => {
    expect(deriveStatusKind(stateOf({ agentState: "budget_exhausted" }))).toBe("budget_exhausted");
    expect(deriveStatusKind(stateOf({ lastRun: { status: "failed" } }))).toBe("run_failed");
    expect(deriveStatusKind(stateOf())).toBe("none");
  });
});

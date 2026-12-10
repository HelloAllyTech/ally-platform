import { describe, expect, it } from "vitest";

import {
  assessmentBehaviourRows,
  assessmentEventEntries,
  assessmentSummary,
  mergeMappedEvents,
  timerForDuration,
} from "../agentBuilderAssessment";

const value = {
  behaviours: [
    {
      id: "b1",
      name: "Asks directly",
      category: "SHOULD_DO" as const,
      score: 15,
      moment: "She jokes",
      created: true,
    },
    {
      id: "b2",
      name: "Rushes to reassure",
      category: "SHOULD_NOT_DO" as const,
      score: -10,
      moment: "She jokes",
      created: false,
    },
  ],
  events: [{ id: "e1", name: "Risk disclosure", reason: "fits" }],
  linkedToCompetency: true,
};

describe("agentBuilderAssessment", () => {
  it("makes one scored row per behaviour", () => {
    const rows = assessmentBehaviourRows(value);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      category: "SHOULD_DO",
      score: 15,
      behaviors: [{ id: "b1", name: "Asks directly" }],
    });
    expect(rows[1].stateInstructions.every(s => s.instruction === "")).toBe(true);
  });

  it("sets the timer a little over the planned length, within the form's range", () => {
    expect(timerForDuration(10)).toBe("00:12:00");
    expect(timerForDuration(20)).toBe("00:24:00");
    expect(timerForDuration(2)).toBe("00:05:00");
    expect(timerForDuration(110)).toBe("02:00:00");
    expect(timerForDuration(undefined)).toBeNull();
  });

  it("adds events with the table's defaults, keeping ones already mapped", () => {
    const entries = assessmentEventEntries(value.events);
    expect(entries[0]).toMatchObject({ id: "e1", feedbackStatus: false, score: 0 });
    const merged = mergeMappedEvents([{ eventId: "e1", name: "old" }] as any[], entries as any[]);
    expect(merged).toHaveLength(1);
    expect(merged[0].name).toBe("old");
  });

  it("summarises the scoring for the feed", () => {
    expect(assessmentSummary(value)).toBe(
      "Scoring: 1 should-do and 1 should-not-do behaviours (1 new to the library), 1 event",
    );
  });
});

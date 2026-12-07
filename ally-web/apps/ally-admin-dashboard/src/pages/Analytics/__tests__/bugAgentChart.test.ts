import { describe, expect, it } from "vitest";

import type { BugHunterV2Metrics } from "@types";

import {
  buildSourceOutcomes,
  buildWeeklyCost,
  buildWeeklyOutcomes,
  diagnosisRightRate,
  formatDays,
  formatMinutes,
  formatSeconds,
  OUTCOME_LABELS,
  OUTCOME_SCALE,
  prMergeRate,
  sourceLabel,
  weekLabel,
} from "../bugAgentChart";

const counts = {
  fixMerged: 2,
  closedByBugHunter: 3,
  closedAfterReview: 1,
  waitingOnPerson: 4,
  stillOpen: 0,
};

describe("bugAgentChart", () => {
  it("stacks each week into one point per outcome, labelled by its Monday", () => {
    const weeks = [{ week: "2026-11-30", checked: 10, prsOpened: 2, costUsd: 3.5, ...counts }];
    const points = buildWeeklyOutcomes(weeks as BugHunterV2Metrics["weeks"]);
    expect(points).toHaveLength(5);
    expect(points.every(p => p.key === "30 Nov")).toBe(true);
    expect(points.find(p => p.group === OUTCOME_LABELS.waitingOnPerson)?.value).toBe(4);
    expect(buildWeeklyCost(weeks as BugHunterV2Metrics["weeks"])).toEqual([
      { group: "Spend", key: "30 Nov", value: 3.5 },
    ]);
  });

  it("gives every outcome a colour", () => {
    for (const label of Object.values(OUTCOME_LABELS)) expect(OUTCOME_SCALE[label]).toBeTruthy();
  });

  it("names known sources and passes unknown ones through", () => {
    expect(sourceLabel("reported")).toBe("Staff reports");
    expect(sourceLabel("something_new")).toBe("something_new");
    const points = buildSourceOutcomes([{ source: "error_log", checked: 10, ...counts }]);
    expect(points[0].key).toBe("Production errors");
  });

  it("leaves open PRs out of the merge rate", () => {
    const prs = {
      opened: 10,
      merged: 3,
      closedUnmerged: 1,
      open: 6,
      openedByBugHunter: 8,
      openedOnRequest: 2,
    };
    expect(prMergeRate(prs)).toBe(75);
    expect(prMergeRate({ ...prs, merged: 0, closedUnmerged: 0 })).toBeNull();
  });

  it("leaves not-a-bug verdicts out of the diagnosis rate", () => {
    const v = {
      judged: 4,
      diagnosis: { correct: 3, wrong: 1, notABug: 6 },
      fix: { worked: 0, neededEdits: 0, wrong: 0, none: 4 },
    };
    expect(diagnosisRightRate(v)).toBe(75);
    expect(
      diagnosisRightRate({ ...v, diagnosis: { correct: 0, wrong: 0, notABug: 6 } }),
    ).toBeNull();
  });

  it("formats durations at a readable unit", () => {
    expect(formatSeconds(17)).toBe("17 s");
    expect(formatSeconds(600)).toBe("10 min");
    expect(formatSeconds(null)).toBe("—");
    expect(formatMinutes(23)).toBe("23 min");
    expect(formatMinutes(180)).toBe("3 h");
    expect(formatMinutes(60 * 72)).toBe("3 days");
    expect(formatDays(0.4)).toBe("under a day");
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(12.6)).toBe("13 days");
    expect(weekLabel("2026-12-07")).toBe("7 Dec");
  });
});

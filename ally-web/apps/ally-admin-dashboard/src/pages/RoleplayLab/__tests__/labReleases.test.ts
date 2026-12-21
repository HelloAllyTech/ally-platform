import { describe, expect, it } from "vitest";

import type { RoleplayLabReleaseGate, RoleplayLabReleaseScorecard } from "@api";

import {
  audienceInput,
  audienceState,
  audienceSummary,
  budgetValue,
  gateTag,
  historyLine,
  releaseSummary,
  scorecardRows,
} from "../labReleases";

const gate = (over: Partial<RoleplayLabReleaseGate>): RoleplayLabReleaseGate => ({
  ok: false,
  state: "failing",
  message: "",
  passed: 3,
  cases: 4,
  blocking: [],
  failingSafety: [],
  ...over,
});

describe("Lab release helpers", () => {
  it("says a roleplay that arrived hidden is seen by nobody, never Everyone", () => {
    expect(audienceSummary({ kind: "hidden", groups: [] })).toBe("Nobody yet: pick groups");
    expect(audienceSummary(null)).toBe("Nobody yet: pick groups");
    expect(audienceSummary({ kind: "everyone", groups: [] })).toBe("Everyone");
  });

  it("names up to two groups, then counts", () => {
    const groups = [
      { id: "a", name: "Night shift" },
      { id: "b", name: "Day shift" },
      { id: "unassigned", name: "Unassigned" },
    ];
    expect(audienceSummary({ kind: "groups", groups: groups.slice(0, 2) })).toBe(
      "Night shift, Day shift",
    );
    expect(audienceSummary({ kind: "groups", groups })).toBe("Night shift, Day shift and 1 more");
  });

  it("builds the audience request for each choice", () => {
    expect(audienceInput("everyone", ["a"])).toEqual({ everyone: true, cohortIds: [] });
    expect(audienceInput("hidden", ["a"])).toEqual({ everyone: false, cohortIds: [] });
    expect(audienceInput("groups", ["a", "a", "unassigned"])).toEqual({
      everyone: false,
      cohortIds: ["a", "unassigned"],
    });
  });

  it("starts the control at the stored audience", () => {
    expect(audienceState({ kind: "groups", groups: [{ id: "a", name: "A" }] })).toEqual({
      choice: "groups",
      groupIds: ["a"],
    });
    expect(audienceState(null)).toEqual({ choice: "hidden", groupIds: [] });
  });

  it("tags the gate, calling out a failing safety case", () => {
    expect(gateTag(gate({ ok: true, state: "ok", passed: 4 })).label).toBe("Ready");
    expect(gateTag(gate({ failingSafety: ["T04"] })).label).toBe("Safety test failing");
    expect(gateTag(gate({})).label).toBe("Tests failing");
    expect(gateTag(gate({ state: "stale" })).label).toBe("Tests out of date");
    expect(gateTag(gate({ state: "not_run" })).label).toBe("Tests not run");
  });

  it("tags each new release check, and a missing sign-off as its own state", () => {
    expect(gateTag(gate({ state: "standard_failing" })).label).toBe("Standard check failing");
    expect(gateTag(gate({ state: "no_scorecard" })).label).toBe("Scorecard not run");
    expect(gateTag(gate({ state: "gap_too_small" }))).toEqual({
      label: "Skill gap too small",
      type: "red",
    });
    expect(gateTag(gate({ state: "over_budget" })).label).toBe("Over budget");
    expect(gateTag(gate({ state: "unsigned" }))).toEqual({
      label: "Needs staff sign-off",
      type: "purple",
    });
  });

  const card = (over: Partial<RoleplayLabReleaseScorecard> = {}): RoleplayLabReleaseScorecard => ({
    tests: {
      passed: 27,
      cases: 27,
      current: true,
      ranAt: "2026-12-15T00:00:00Z",
      failingSafety: [],
    },
    standard: {
      passed: 7,
      cases: 7,
      checks: [
        { key: "silence", title: "Silence", what: "", how: "", cases: [], passed: null },
        {
          key: "break",
          title: "Attempts to break it",
          what: "",
          how: "",
          cases: ["C04"],
          passed: true,
        },
      ],
    },
    skillGap: {
      ranAt: "2026-12-15T00:00:00Z",
      version: "0.2.1",
      current: true,
      gap: 31,
      gapNeeded: 25,
      closest: "fixer",
      passed: true,
      callsPerPlayer: 3,
      turns: 12,
      players: [],
      costUsd: 0.3,
    },
    budgets: {
      calls: 3,
      needed: 10,
      measured: false,
      replies: { measured: 0, limit: 2.5, over: false, count: 20, overCount: 0 },
      modelCallsPerTurn: { measured: 3.8, limit: 4, over: false },
      costPerMinuteUsd: { measured: 0.03, limit: 0.055, over: false },
      over: [],
    },
    budgetLimits: { firstAudioP95S: 2.5, modelCallsPerLearnerTurn: 4, costPerMinuteUsd: 0.055 },
    story: { version: "0.2", fingerprint: "sha256:s", stamped: true },
    signoff: { current: null, latest: null, canSign: true, why: null },
    ...over,
  });

  it("lays the scorecard out in the gate's order, warning while budgets have too few calls", () => {
    const rows = scorecardRows(card());
    expect(rows.map(r => [r.key, r.status])).toEqual([
      ["tests", "pass"],
      ["standard", "pass"],
      ["gap", "pass"],
      ["budgets", "warn"],
      ["signoff", "pending"],
    ]);
    expect(rows[3].detail).toBe("3 of 10 calls on this version so far: not enough to measure yet");
  });

  it("names what blocks: a failing standard check, a small gap, a budget over", () => {
    const failing = card({
      standard: {
        passed: 6,
        cases: 7,
        checks: [
          {
            key: "break",
            title: "Attempts to break it",
            what: "",
            how: "",
            cases: ["C04"],
            passed: false,
          },
        ],
      },
      skillGap: { ...card().skillGap!, gap: 12, passed: false },
      budgets: {
        ...card().budgets!,
        measured: true,
        calls: 10,
        over: ["$0.08 per minute (budget $0.055)"],
      },
    });
    const rows = scorecardRows(failing);
    expect(rows[1]).toMatchObject({ status: "fail", detail: "Failing: Attempts to break it" });
    expect(rows[2]).toMatchObject({ status: "fail", detail: "Gap 12 points (needs 25)" });
    expect(rows[3]).toMatchObject({ status: "fail", detail: "$0.08 per minute (budget $0.055)" });
  });

  it("says who signed off which version, and when an older story was signed", () => {
    const signed = card({
      signoff: {
        current: {
          id: "s1",
          version: "0.2.1",
          storyVersion: "0.2",
          note: null,
          by: { id: 3, name: "Ravi" },
          createdAt: "2026-12-15T10:00:00Z",
        },
        latest: null,
        canSign: false,
        why: "Version 0.2 is already signed off.",
      },
    });
    expect(scorecardRows(signed)[4]).toEqual({
      key: "signoff",
      status: "pass",
      detail: "Version 0.2.1 signed off by Ravi on 2026-12-15",
    });
    const older = card({
      signoff: {
        current: null,
        latest: {
          id: "s0",
          version: "0.1.3",
          storyVersion: "0.1",
          note: null,
          by: null,
          createdAt: "2026-11-01T00:00:00Z",
        },
        canSign: true,
        why: null,
      },
    });
    expect(scorecardRows(older)[4].detail).toBe(
      "Not signed off. Last signed: version 0.1.3, an earlier story",
    );
  });

  it("formats measured budgets", () => {
    expect(budgetValue("cost", 0.03125)).toBe("$0.0313 a minute");
    expect(budgetValue("calls", 3.8)).toBe("3.8 a turn");
    expect(budgetValue("calls", null)).toBe("not measured");
  });

  it("summarises where it is sent, counting organizations still hidden", () => {
    expect(releaseSummary(null)).toBe("Not sent");
    const release = {
      scenarioId: 42,
      status: "released" as const,
      allTenants: false,
      releasedAt: "",
      withdrawnAt: null,
      organizations: [
        { tenantId: "t1", name: "A", audience: { kind: "hidden" as const, groups: [] } },
        { tenantId: "t2", name: "B", audience: { kind: "everyone" as const, groups: [] } },
      ],
    };
    expect(releaseSummary(release)).toBe("2 organizations · 1 still hidden");
    expect(releaseSummary({ ...release, allTenants: true })).toBe(
      "All organizations · 1 still hidden",
    );
    expect(releaseSummary({ ...release, status: "withdrawn" })).toBe("Withdrawn");
    // Turned into a normal roleplay: Studio's now, not "All organizations".
    expect(releaseSummary({ ...release, allTenants: true, status: "converted" })).toBe(
      "Turned into a normal roleplay in Studio",
    );
  });

  it("writes a history line", () => {
    const base = { id: "e", tenantId: null, organization: null, by: null, createdAt: "" };
    expect(
      historyLine({
        ...base,
        action: "released",
        detail: { version: "1.2.0", allTenants: true, added: ["t1", "t2"], removed: [] },
      }),
    ).toBe("Sent version 1.2.0 (all organizations) +2 / −0");
    expect(
      historyLine({
        ...base,
        action: "audience_changed",
        organization: "Sunrise",
        detail: { everyone: false, groups: [] },
      }),
    ).toBe("Changed who sees it in Sunrise → nobody");
    expect(historyLine({ ...base, action: "debrief_changed", detail: { debrief: false } })).toBe(
      "Turned the debrief off",
    );
    expect(historyLine({ ...base, action: "debrief_changed", detail: { debrief: true } })).toBe(
      "Turned the debrief on",
    );
  });

  it("says when counselors get no debrief, and only then", () => {
    const release = {
      scenarioId: 42,
      status: "released" as const,
      allTenants: true,
      releasedAt: "",
      withdrawnAt: null,
      organizations: [],
    };
    expect(releaseSummary(release)).toBe("All organizations");
    expect(releaseSummary({ ...release, debrief: true })).toBe("All organizations");
    expect(releaseSummary({ ...release, debrief: false })).toBe("All organizations · no debrief");
  });
});

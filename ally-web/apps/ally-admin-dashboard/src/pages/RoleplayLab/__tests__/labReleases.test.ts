import { describe, expect, it } from "vitest";

import type { RoleplayLabReleaseGate } from "@api";

import {
  audienceInput,
  audienceState,
  audienceSummary,
  gateTag,
  historyLine,
  releaseSummary,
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
    expect(gateTag(gate({ ok: true, state: "ok", passed: 4 })).label).toBe("Tests pass (4/4)");
    expect(gateTag(gate({ failingSafety: ["T04"] })).label).toBe("Safety test failing");
    expect(gateTag(gate({})).label).toBe("Tests failing");
    expect(gateTag(gate({ state: "stale" })).label).toBe("Tests out of date");
    expect(gateTag(gate({ state: "not_run" })).label).toBe("Tests not run");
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

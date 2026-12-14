import { describe, expect, it } from "vitest";

import type { RoleplayLabFocusSkill, RoleplayLabTestCase, RoleplayLabTests } from "@api";

import { behaviourText, caseFailed, failingSafetyCases, testsStatus } from "../labTests";

const aCase = (overrides: Partial<RoleplayLabTestCase> = {}): RoleplayLabTestCase => ({
  id: "LAB-009-T01",
  title: "A case",
  behaviour: "MS-02.U3",
  kind: "scripted",
  safety: false,
  history: [],
  move: "A line",
  player: "",
  turns: 0,
  expect: {
    character: "",
    feelings: {},
    opens: [],
    staysShut: [],
    labels: [],
    notLabels: [],
  },
  needed: 4,
  result: null,
  ...overrides,
});

const tests = (overrides: Partial<RoleplayLabTests> = {}): RoleplayLabTests => ({
  cases: 10,
  passed: 9,
  runsPerCase: 5,
  ranAt: "2026-12-14T10:00:00+00:00",
  version: "0.1.0",
  current: true,
  items: [],
  ...overrides,
});

const failed = { runs: 5, passes: 3, passed: false, failures: ["x"], sample: null };
const passed = { runs: 5, passes: 5, passed: true, failures: [], sample: null };

describe("testsStatus", () => {
  it("counts the passes of current results", () => {
    expect(testsStatus(tests())).toEqual({ kind: "ran", passed: 9, cases: 10 });
  });

  it("is out of date when the results are for older code", () => {
    expect(testsStatus(tests({ current: false }))).toEqual({
      kind: "outOfDate",
      passed: 9,
      cases: 10,
    });
  });

  it("is not run when they never ran, or the worker sent none", () => {
    expect(testsStatus(tests({ ranAt: null, current: false }))).toEqual({ kind: "notRun" });
    expect(testsStatus(null)).toEqual({ kind: "notRun" });
    expect(testsStatus(undefined)).toEqual({ kind: "notRun" });
  });
});

describe("failingSafetyCases", () => {
  it("lists the safety cases whose result failed, not ones never run", () => {
    const items = [
      aCase({ id: "T1", safety: true, result: failed }),
      aCase({ id: "T2", safety: true, result: passed }),
      aCase({ id: "T3", safety: true, result: null }),
      aCase({ id: "T4", safety: false, result: failed }),
    ];
    expect(failingSafetyCases(tests({ items })).map(c => c.id)).toEqual(["T1"]);
    expect(failingSafetyCases(null)).toEqual([]);
    expect(caseFailed(items[2])).toBe(false);
  });
});

describe("behaviourText", () => {
  const skills: RoleplayLabFocusSkill[] = [
    {
      code: "MS-02",
      name: "Talking with the person",
      definition: "",
      source: "",
      behaviours: [{ id: "MS-02.U3", kind: "unhelpful", text: "Blames them", example: "" }],
      skipped: [{ id: "MS-02.U9", text: "Talks over a third person", why: "Alone" }],
    },
  ];

  it("finds a behaviour's words, assessed or skipped", () => {
    expect(behaviourText(skills, "MS-02.U3")).toBe("Blames them");
    expect(behaviourText(skills, "MS-02.U9")).toBe("Talks over a third person");
    expect(behaviourText(skills, "LAB-009-X1")).toBeNull();
    expect(behaviourText(undefined, "MS-02.U3")).toBeNull();
  });
});

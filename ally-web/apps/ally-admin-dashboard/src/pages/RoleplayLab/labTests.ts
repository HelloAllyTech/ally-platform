import type { RoleplayLabFocusSkill, RoleplayLabTestCase, RoleplayLabTests } from "@api";

/**
 * A roleplay's test cases (ally-ai-learn app/ingredients/cases.py), read-only: how the card sums
 * them up, and how the Tests view names the behaviour a case tests. Pure, so it can be tested.
 */

/** notRun: never run, or the worker sent none. outOfDate: for older code. ran: current. */
export type LabTestsStatus =
  | { kind: "notRun" }
  | { kind: "outOfDate"; passed: number; cases: number }
  | { kind: "ran"; passed: number; cases: number };

export const testsStatus = (tests: RoleplayLabTests | null | undefined): LabTestsStatus => {
  if (!tests || !tests.ranAt) return { kind: "notRun" };
  if (!tests.current) return { kind: "outOfDate", passed: tests.passed, cases: tests.cases };
  return { kind: "ran", passed: tests.passed, cases: tests.cases };
};

/** Whether a case ran and did not pass. */
export const caseFailed = (item: RoleplayLabTestCase): boolean =>
  !!item.result && !item.result.passed;

/** Safety cases whose last result failed: these must stand out. */
export const failingSafetyCases = (
  tests: RoleplayLabTests | null | undefined,
): RoleplayLabTestCase[] => (tests?.items ?? []).filter(item => item.safety && caseFailed(item));

/** A behaviour's words, from the roleplay's focus skills (`MS-02.U3` → "Corrects the person…"). */
export const behaviourText = (
  skills: RoleplayLabFocusSkill[] | undefined,
  id: string,
): string | null => {
  for (const skill of skills ?? []) {
    const found = skill.behaviours.find(b => b.id === id) ?? skill.skipped.find(b => b.id === id);
    if (found) return found.text;
  }
  return null;
};

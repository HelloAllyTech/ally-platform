import { describe, expect, it } from "vitest";

import {
  briefToRoleplay,
  conversationWithNotes,
  isLabEngine,
  labContainerFromSearch,
  labContainerOf,
  labResultsRoute,
  labRoleplayRoute,
  sessionResultsRoute,
  startRefusal,
} from "../labRoleplay";

describe("Lab roleplay helpers", () => {
  it("reads a counselor's brief as the shared screens' roleplay", () => {
    expect(
      briefToRoleplay({
        scenarioId: 42,
        code: "LAB-001",
        title: "Priya, the night before a test",
        summary: "A student who can't sleep.",
        setting: "phone",
        focusSkills: [{ code: "MS-02", name: "Reflecting feelings", definition: "d" }],
        playState: "available",
        portrait: true,
        coach: { onAtStart: true },
      }),
    ).toEqual({
      id: "42",
      code: "LAB-001",
      title: "Priya, the night before a test",
      brief: "A student who can't sleep.",
      portrait: true,
      focusSkills: [{ code: "MS-02", name: "Reflecting feelings", definition: "d" }],
    });
  });

  it("keeps the server's words for a refused start", () => {
    expect(startRefusal({ data: { message: "This roleplay is being updated." } })).toBe(
      "This roleplay is being updated.",
    );
    expect(startRefusal({ data: { message: ["a", "b"] } })).toBe("a b");
    expect(startRefusal(new Error("x"))).toBeNull();
  });

  it("builds the routes, carrying the course item", () => {
    expect(labRoleplayRoute(42)).toBe("/lab-roleplay/42");
    expect(labRoleplayRoute(42, "tip-1")).toBe("/lab-roleplay/42?trackItemProgressId=tip-1");
    expect(labResultsRoute("ss-1")).toBe("/lab-roleplay-results/ss-1");
  });

  it("carries a case or pathway item too, and never an empty id", () => {
    expect(labRoleplayRoute(42, { caseSessionItemId: "csi-1" })).toBe(
      "/lab-roleplay/42?caseSessionItemId=csi-1",
    );
    expect(
      labRoleplayRoute(42, { scenarioPathSessionItemId: "psi-1", trackItemProgressId: "" }),
    ).toBe("/lab-roleplay/42?scenarioPathSessionItemId=psi-1");
    expect(labContainerOf({ trackItemProgressId: null, caseSessionItemId: "c" })).toEqual({
      caseSessionItemId: "c",
    });
    expect(labContainerFromSearch(new URLSearchParams("trackItemProgressId=t&other=x"))).toEqual({
      trackItemProgressId: "t",
    });
  });

  it("sends a Lab session's results to the Lab screen, any other to the summary", () => {
    expect(sessionResultsRoute("ss-1", true)).toBe("/lab-roleplay-results/ss-1");
    expect(sessionResultsRoute("ss-1", false)).toBe("/simulation-summary/ss-1");
    expect(isLabEngine("ROLEPLAY_LAB")).toBe(true);
    expect(isLabEngine("SIMULATION")).toBe(false);
    expect(isLabEngine(undefined)).toBe(false);
  });

  it("places each coach note after the lines before it", () => {
    const lines = [
      { t: 1, text: "Hi" },
      { t: 5, text: "Hey" },
    ];
    const notes = [
      { t: 9, text: "late" },
      { t: 2, text: "Try a reflection" },
    ];
    expect(
      conversationWithNotes(lines, notes).map(item =>
        item.kind === "line" ? item.line.text : `note:${item.note.text}`,
      ),
    ).toEqual(["Hi", "note:Try a reflection", "Hey", "note:late"]);
  });
});

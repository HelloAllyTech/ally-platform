import { describe, expect, it } from "vitest";

import type { RoleplayLabRoleplay } from "@api";

import {
  callShortcut,
  characterName,
  clockElapsedMs,
  clockEnd,
  clockLive,
  clockPause,
  clockResume,
  formatElapsed,
  IDLE_CLOCK,
  initialsOf,
  overviewSkills,
} from "../labCall";

describe("names", () => {
  it("takes the character's name from the roleplay's title", () => {
    expect(characterName("Priya, the night before a mock test")).toBe("Priya");
    expect(characterName("A quiet caller")).toBe("A quiet caller");
    expect(characterName(", odd")).toBe(", odd");
  });

  it("makes up to two initials", () => {
    expect(initialsOf("Priya")).toBe("P");
    expect(initialsOf("asha rao singh")).toBe("AR");
    expect(initialsOf("  ")).toBe("");
  });
});

describe("the call clock", () => {
  it("shows minutes and seconds, and hours past an hour", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(65_400)).toBe("01:05");
    expect(formatElapsed(3_723_000)).toBe("1:02:03");
    expect(formatElapsed(-5)).toBe("00:00");
  });

  it("counts from when the character joined, and stops while paused", () => {
    expect(clockElapsedMs(IDLE_CLOCK, 10_000)).toBe(0);
    let clock = clockLive(1_000);
    expect(clockElapsedMs(clock, 11_000)).toBe(10_000);

    clock = clockPause(clock, 11_000);
    expect(clockElapsedMs(clock, 50_000)).toBe(10_000);
    // Pausing twice changes nothing.
    expect(clockPause(clock, 20_000)).toBe(clock);

    clock = clockResume(clock, 41_000);
    expect(clockElapsedMs(clock, 46_000)).toBe(15_000);
    expect(clockResume(clock, 50_000)).toBe(clock);

    clock = clockEnd(clock, 51_000);
    expect(clockElapsedMs(clock, 99_000)).toBe(20_000);
    expect(clockEnd(clock, 60_000)).toBe(clock);
  });

  it("ends a paused call at the time it was paused, and ignores a call that never went live", () => {
    const ended = clockEnd(clockPause(clockLive(0), 5_000), 9_000);
    expect(clockElapsedMs(ended, 20_000)).toBe(5_000);
    expect(clockEnd(IDLE_CLOCK, 9_000)).toBe(IDLE_CLOCK);
    expect(clockPause(IDLE_CLOCK, 9_000)).toBe(IDLE_CLOCK);
  });
});

describe("callShortcut", () => {
  const key = (k: string, more: Partial<KeyboardEvent> = {}) =>
    callShortcut({
      key: k,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      repeat: false,
      target: document.body,
      ...more,
    });

  it("mutes with M, pauses with P and opens the transcript with T", () => {
    expect(key("m")).toBe("mute");
    expect(key("P")).toBe("pause");
    expect(key("t")).toBe("transcript");
    expect(key("x")).toBeNull();
  });

  it("never fires with a modifier, a held key or while typing", () => {
    expect(key("m", { ctrlKey: true })).toBeNull();
    expect(key("m", { metaKey: true })).toBeNull();
    expect(key("m", { altKey: true })).toBeNull();
    expect(key("m", { repeat: true })).toBeNull();
    for (const tag of ["input", "textarea", "select"]) {
      expect(key("m", { target: document.createElement(tag) })).toBeNull();
    }
    const box = document.createElement("div");
    box.setAttribute("role", "textbox");
    expect(key("p", { target: box })).toBeNull();
  });
});

describe("overviewSkills", () => {
  const base = {
    id: "p",
    version: "1",
    title: "Priya",
    summary: "",
    focus: [{ skill: "MS-02", skip: {} }],
    languages: ["en"],
    cast: [],
    budgets: {},
  } as unknown as RoleplayLabRoleplay;

  it("lists each focus skill's helpful behaviours, basic first, never the unhelpful ones", () => {
    const roleplay = {
      ...base,
      focusSkills: [
        {
          code: "MS-02",
          name: "Talking with the person",
          definition: "Listening and asking.",
          behaviours: [
            { id: "MS-02.A1", kind: "advanced", text: "Names the feeling under the words" },
            { id: "MS-02.U1", kind: "unhelpful", text: "Blames them" },
            { id: "MS-02.B1", kind: "basic", text: "Asks open questions" },
          ],
          levels: [],
          skipped: [],
        },
      ],
    } as unknown as RoleplayLabRoleplay;
    expect(overviewSkills(roleplay)).toEqual([
      {
        code: "MS-02",
        name: "Talking with the person",
        definition: "Listening and asking.",
        aimFor: ["Asks open questions", "Names the feeling under the words"],
      },
    ]);
  });

  it("falls back to the codes an older worker sends", () => {
    expect(overviewSkills(base)).toEqual([
      { code: "MS-02", name: "MS-02", definition: "", aimFor: [] },
    ]);
  });
});

import { describe, expect, it } from "vitest";

import {
  DEFAULT_QUIET_HOURS,
  NIGHT_HOURS,
  followUpsView,
  howItGoes,
  languagesOf,
  minutesUntilOpen,
  quietWindowsOf,
  textFor,
  whenItGoes,
} from "../followUps/followUpsTiming";

/** The lever's value as the config snapshot sends it (`followUpsLever` in ally-be). */
const lever = (over: Record<string, unknown> = {}) => ({
  on: true,
  delayHours: 24,
  text: "Checking in.",
  textHi: null,
  textHiLatn: null,
  templateName: null,
  quietStart: null,
  quietEnd: null,
  nightMode: true,
  checkIns: [{ id: "next_day", after: "session", delayHours: 24, text: { en: "Checking in." } }],
  ...over,
});

describe("follow-ups preview: reading the lever (Good Bots phase 5)", () => {
  it("is off when the lever is off, empty or unreadable", () => {
    expect(followUpsView(null).on).toBe(false);
    expect(followUpsView("nonsense").on).toBe(false);
    expect(followUpsView(lever({ on: false, checkIns: [] })).on).toBe(false);
    expect(followUpsView(lever({ checkIns: [] })).on).toBe(false);
  });

  it("lists the check-ins in the order they go out, with their own quiet hours and night mode", () => {
    const view = followUpsView(
      lever({
        quietStart: "22:30",
        quietEnd: "06:00",
        nightMode: false,
        checkIns: [
          { id: "later", delayHours: 48, text: { en: "Two days on." }, templateName: "check_in" },
          { id: "soon", delayHours: 2, text: { hi: "नमस्ते" } },
        ],
      }),
    );
    expect(view.on).toBe(true);
    expect(view.checkIns.map(c => c.id)).toEqual(["soon", "later"]);
    expect(view.checkIns[1].templateName).toBe("check_in");
    expect(view.quietHours).toEqual({ start: "22:30", end: "06:00" });
    expect(view.nightMode).toBe(false);
    expect(languagesOf(view.checkIns)).toEqual(["en", "hi"]);
  });

  it("shows the text a person writing in a language gets: theirs, else English, else the first", () => {
    const checkIn = { text: { en: "Hi", "hi-latn": "Namaste" } };
    expect(textFor(checkIn, "hi-latn")).toEqual({ text: "Namaste", language: "hi-latn" });
    expect(textFor(checkIn, "hi")).toEqual({ text: "Hi", language: "en" });
    expect(textFor({ text: { hi: "नमस्ते" } }, "en")).toEqual({ text: "नमस्ते", language: "hi" });
    expect(textFor({ text: {} }, "en")).toEqual({ text: "", language: null });
  });
});

describe("follow-ups preview: when a check-in goes (Good Bots phase 5)", () => {
  it("waits out a window that crosses midnight, and one that doesn't; equal ends mean none", () => {
    expect(minutesUntilOpen(21 * 60 + 30, DEFAULT_QUIET_HOURS)).toBe(10 * 60 + 30);
    expect(minutesUntilOpen(7 * 60, DEFAULT_QUIET_HOURS)).toBe(60);
    expect(minutesUntilOpen(12 * 60, DEFAULT_QUIET_HOURS)).toBe(0);
    expect(minutesUntilOpen(13 * 60 + 15, { start: "13:00", end: "14:00" })).toBe(45);
    expect(minutesUntilOpen(13 * 60, { start: "13:00", end: "13:00" })).toBe(0);
  });

  it("waits out the follow-ups' own quiet hours, else the good bot's, else 21:00 to 08:00, then night mode", () => {
    const own = followUpsView(lever({ quietStart: "23:00", quietEnd: "06:00" }));
    expect(quietWindowsOf(own, { start: "20:00", end: "09:00" })).toEqual([
      { start: "23:00", end: "06:00" },
      NIGHT_HOURS,
    ]);
    const none = followUpsView(lever({ nightMode: false }));
    expect(quietWindowsOf(none, { start: "20:00", end: "09:00" })).toEqual([
      { start: "20:00", end: "09:00" },
    ]);
    expect(quietWindowsOf(none, null)).toEqual([DEFAULT_QUIET_HOURS]);
  });

  it("goes a day later at the same time when that is outside quiet hours", () => {
    expect(whenItGoes("18:00", 24, [DEFAULT_QUIET_HOURS, NIGHT_HOURS])).toEqual({
      day: 1,
      at: "18:00",
      moved: false,
      hoursAfter: 24,
    });
  });

  it("is held back to the end of quiet hours, then checked against night mode too", () => {
    // 22:00 the next day is quiet until 08:00 the day after.
    expect(whenItGoes("22:00", 24, [DEFAULT_QUIET_HOURS, NIGHT_HOURS])).toEqual({
      day: 2,
      at: "08:00",
      moved: true,
      hoursAfter: 34,
    });
    // Own quiet hours end at 06:00, but night mode holds it until 07:00.
    expect(whenItGoes("20:00", 4, [{ start: "23:00", end: "06:00" }, NIGHT_HOURS])).toEqual({
      day: 1,
      at: "07:00",
      moved: true,
      hoursAfter: 11,
    });
  });

  it("goes as written inside the 24-hour window, else as its template, else not at all", () => {
    expect(howItGoes({ templateName: null }, 23.5)).toBe("text");
    expect(howItGoes({ templateName: "check_in" }, 24)).toBe("template");
    expect(howItGoes({ templateName: null }, 34)).toBe("skipped");
  });
});

import { afterEach, describe, expect, it } from "vitest";

import { contextParts } from "../bugs/bugModel";
import { eventWhen, interviewCopy, shortDate, shortDateTime } from "../copy";

/**
 * 12-11 prod test: one moment just after midnight in India read "10 Dec" in one place and "11 Dec"
 * in another. Every Hub date chip goes through `shortDate`, in the viewer's own time zone.
 */
const ORIGINAL_TZ = process.env.TZ;
const inZone = (tz: string) => {
  process.env.TZ = tz;
};
afterEach(() => {
  process.env.TZ = ORIGINAL_TZ;
});

// 00:20 on 11 Dec in India, 18:50 on 10 Dec in UTC.
const JUST_AFTER_MIDNIGHT_IST = "2026-12-10T18:50:00Z";

describe("Hub date chips use the viewer's own time zone", () => {
  it("reads the India day for a viewer in India, never the UTC day", () => {
    inZone("Asia/Kolkata");
    expect(shortDate(JUST_AFTER_MIDNIGHT_IST)).toBe("11 Dec");
    expect(shortDateTime(JUST_AFTER_MIDNIGHT_IST)).toBe("11 Dec 00:20");
  });

  it("reads the UTC day for a viewer in UTC", () => {
    inZone("UTC");
    expect(shortDate(JUST_AFTER_MIDNIGHT_IST)).toBe("10 Dec");
    expect(shortDateTime(JUST_AFTER_MIDNIGHT_IST)).toBe("10 Dec 18:50");
  });

  it("gives the same day wherever the Hub shows it: history, sent line and bug report", () => {
    inZone("Asia/Kolkata");
    const now = new Date("2026-12-20T06:00:00Z");
    expect(eventWhen(JUST_AFTER_MIDNIGHT_IST, now)).toBe("11 Dec");
    expect(interviewCopy.sentIdea(JUST_AFTER_MIDNIGHT_IST, now)).toBe(
      "11 Dec, 00:20 · you sent this idea",
    );
    expect(eventWhen(JUST_AFTER_MIDNIGHT_IST, new Date("2026-12-11T10:00:00Z"))).toBe(
      "Today 00:20",
    );
    expect(contextParts({ clientTimestamp: JUST_AFTER_MIDNIGHT_IST })).toEqual([
      "Admin web",
      "11 Dec 00:20",
    ]);
  });

  it("keeps a missing or bad date off the chip", () => {
    expect(shortDate(null)).toBeNull();
    expect(shortDate("not a date")).toBeNull();
    expect(shortDateTime(undefined)).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { errorText } from "../BotPageApp";
import { BotPageApiError } from "../api";
import { pickCopy } from "../copy";

// FX21 (TA-25): "Please wait 478 min" read as a broken page. An hour or more is said in hours,
// and the daily limit says it is the daily limit.
describe("throttle text", () => {
  const en = pickCopy("en");
  it("a short wait stays in minutes", () => {
    expect(errorText(en, new BotPageApiError("BOT_PAGE_THROTTLED", 429, 120))).toContain("2 min");
  });
  it("an hour or more is in hours", () => {
    expect(errorText(en, new BotPageApiError("BOT_PAGE_THROTTLED", 429, 3 * 3600))).toContain(
      "about 3 hours",
    );
  });
  it("the daily limit names itself, in hours", () => {
    const text = errorText(
      en,
      new BotPageApiError("BOT_PAGE_THROTTLED", 429, 478 * 60, { window: "day" }),
    );
    expect(text).toContain("today's message limit");
    expect(text).toContain("about 8 hours");
    expect(text).not.toMatch(/478/);
  });
  it("Hindi too", () => {
    const text = errorText(
      pickCopy("hi"),
      new BotPageApiError("BOT_PAGE_THROTTLED", 429, 478 * 60, { window: "day" }),
    );
    expect(text).toContain("8 घंटे");
  });
});

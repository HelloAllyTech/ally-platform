import { describe, expect, it } from "vitest";
import { errorText } from "../BotPageApp";
import { BotPageApiError } from "../api";
import { pickCopy } from "../copy";

// FX21 (TA-25): "Please wait 478 min" read as a broken page. Over an hour is said in hours.
describe("throttle text", () => {
  const en = pickCopy("en");
  const throttled = (seconds: number) => new BotPageApiError("BOT_PAGE_THROTTLED", 429, seconds);
  it("a short wait stays in minutes", () => {
    expect(errorText(en, throttled(120))).toContain("try again in 2 minutes");
  });
  it("an hour is still in minutes", () => {
    expect(errorText(en, throttled(3600))).toContain("in 60 minutes");
  });
  it("the daily limit's long wait is in hours, never 478 min", () => {
    const text = errorText(en, throttled(478 * 60));
    expect(text).toContain("try again in 8 hours");
    expect(text).not.toMatch(/478/);
  });
  it("Hindi too", () => {
    const text = errorText(pickCopy("hi"), throttled(478 * 60));
    expect(text).toContain("कृपया 8 घंटे में फिर");
    expect(text).not.toMatch(/478/);
  });
});

import { describe, expect, it } from "vitest";

import { feedbackPayload, formatRunLength } from "../labRuns";

describe("formatRunLength", () => {
  it.each([
    [0, "0:00"],
    [65.4, "1:05"],
    [3600, "60:00"],
    [null, "—"],
    [-1, "—"],
  ])("%p → %p", (seconds, expected) => {
    expect(formatRunLength(seconds)).toBe(expected);
  });
});

describe("feedbackPayload", () => {
  it("needs a rating or some text", () => {
    expect(feedbackPayload({ rating: null, whatWorked: " ", whatToChange: "" })).toBeNull();
  });

  it("sends only what was given, trimmed", () => {
    expect(feedbackPayload({ rating: 3, whatWorked: "", whatToChange: " Slower " })).toEqual({
      rating: 3,
      whatToChange: "Slower",
    });
    expect(feedbackPayload({ rating: null, whatWorked: "Real", whatToChange: "" })).toEqual({
      whatWorked: "Real",
    });
  });
});

import { describe, expect, it } from "vitest";

import { interviewSettled } from "@api/productHubInterview";

// The interview is the only read polled while a pass runs, so it is what notices the pass settle
// and has the idea (and its Opportunity) re-read (owner, 12-10).
describe("interviewSettled", () => {
  const v = (working: boolean, ideaState = "in_interview") => ({ working, ideaState });

  it("is true when a running pass finishes", () => {
    expect(interviewSettled(v(true), v(false))).toBe(true);
  });

  it("is true when the idea changes state, even mid-pass", () => {
    expect(interviewSettled(v(true), v(true, "opportunity"))).toBe(true);
  });

  it("is false on the first read, while a pass keeps running, and when nothing changed", () => {
    expect(interviewSettled(undefined, v(false))).toBe(false);
    expect(interviewSettled(v(true), v(true))).toBe(false);
    expect(interviewSettled(v(false), v(false))).toBe(false);
    expect(interviewSettled(v(false), v(true))).toBe(false);
  });
});

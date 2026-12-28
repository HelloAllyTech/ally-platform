import { describe, expect, it } from "vitest";
import { waitingQuestion } from "../waitingQuestion";

const ask = { role: "assistant", question: { id: "q1" } };

describe("waitingQuestion", () => {
  it("is the newest unanswered question nobody wrote past", () => {
    expect(waitingQuestion([{ role: "user" }, ask])).toBe(ask);
    expect(waitingQuestion([ask, { role: "assistant" }])).toBe(ask);
  });

  it("is gone once the person wrote anything after it, or answered it", () => {
    expect(waitingQuestion([ask, { role: "user" }, { role: "assistant" }])).toBeUndefined();
    expect(waitingQuestion([{ ...ask, answeredWith: "a" }])).toBeUndefined();
    expect(waitingQuestion([{ role: "user" }])).toBeUndefined();
  });
});

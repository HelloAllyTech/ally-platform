import { describe, expect, it, vi } from "vitest";

import { DEFAULT_STRIP, lineNext, type StripState } from "../ProgressStrip";

vi.mock("@api", () => ({ useGetChatbotDocumentsQuery: () => ({ data: [] }) }));

// purpose, knowledge, answers, safety, testing, goLive
const states = (...s: StripState[]) => s;

describe("the step the header progress line names", () => {
  it("names the step that stops the bot going live, before an optional one", () => {
    expect(
      lineNext(DEFAULT_STRIP, states("done", "todo", "todo", "blocks", "todo", "blocks"), false),
    ).toBe("safety");
  });

  it("names no step once every go-live item is in", () => {
    expect(
      lineNext(DEFAULT_STRIP, states("done", "todo", "todo", "done", "done", "todo"), true),
    ).toBeNull();
  });

  it("names the first open step while the checklist is not read yet", () => {
    expect(
      lineNext(DEFAULT_STRIP, states("done", "todo", "todo", "todo", "todo", "todo"), false),
    ).toBe("knowledge");
  });
});

import { describe, expect, it } from "vitest";

import { en } from "@constants";
import type { AssistantCopilotFeedItem } from "@types";

import { activityLabel, suggestedReplies } from "../activity";
import { firstLink, linkHost } from "../useAddKnowledge";

const A = en.assistantCopilot.activity;
const S = en.assistantCopilot.suggest;

const reply = (over: Partial<AssistantCopilotFeedItem> = {}): AssistantCopilotFeedItem => ({
  id: "m1",
  role: "assistant",
  content: "Done.",
  ...over,
});

describe("activityLabel (the status line)", () => {
  it("says what the copilot is doing in the builder's words", () => {
    expect(activityLabel(null)).toBe(A.thinking);
    expect(activityLabel("offer_try_it")).toBe(A.testing);
    expect(activityLabel("read_conversations")).toBe(A.readingChats);
    expect(activityLabel("set_reply_length")).toBe(A.changing);
  });

  it("never shows a tool's own name", () => {
    expect(activityLabel("something_new")).toBe(A.working);
  });
});

describe("suggestedReplies", () => {
  it("offers to try a change", () => {
    const labels = suggestedReplies(reply({ changes: [{ eventId: "e" } as never] })).map(
      s => s.label,
    );
    expect(labels).toEqual([S.tryUpset, S.shorter]);
  });

  it("offers nothing while a card waits for an answer", () => {
    expect(
      suggestedReplies(reply({ question: { id: "q", prompt: "?", options: [] } as never })),
    ).toEqual([]);
    expect(suggestedReplies(reply({ confirmations: [{ id: "c" } as never] }))).toEqual([]);
  });

  it("offers nothing while streaming, after an error, or for the builder's own message", () => {
    expect(suggestedReplies(reply({ isStreaming: true }))).toEqual([]);
    expect(suggestedReplies(reply({ error: "x" }))).toEqual([]);
    expect(suggestedReplies(reply({ role: "user" }))).toEqual([]);
  });

  it("sends the label as the message", () => {
    const [first] = suggestedReplies(reply());
    expect(first).toEqual({ label: S.whatNext, message: S.whatNext });
  });
});

describe("links in a draft", () => {
  it("finds the first web address, without trailing punctuation", () => {
    expect(firstLink("see https://www.example.org/help, thanks")).toBe(
      "https://www.example.org/help",
    );
    expect(firstLink("no link here")).toBeNull();
  });

  it("names a link by its host", () => {
    expect(linkHost("https://www.example.org/help")).toBe("example.org");
  });
});

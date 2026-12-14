import { describe, expect, it } from "vitest";

import {
  claudeCodeCommand,
  connectSnippet,
  feedbackPayload,
  formatRunLength,
  repoEnvLines,
} from "../labRuns";

const URL = "https://api.example.test/api/v1/roleplay-lab/mcp";

describe("Connect Claude Code snippets", () => {
  it("builds the one-line Claude Code command", () => {
    expect(claudeCodeCommand(URL, "rlk_abc")).toBe(
      `claude mcp add --scope user --transport http roleplay-lab ${URL} --header "Authorization: Bearer rlk_abc"`,
    );
  });

  it("builds the env lines ally-ai-learn's .mcp.json reads", () => {
    expect(repoEnvLines(URL, "rlk_abc")).toBe(
      `export ALLY_ROLEPLAY_LAB_URL=${URL}\nexport ALLY_ROLEPLAY_LAB_KEY=rlk_abc`,
    );
  });

  it("picks the snippet for the target", () => {
    expect(connectSnippet("claude-code", URL, "k")).toContain("claude mcp add");
    expect(connectSnippet("repo", URL, "k")).toContain("ALLY_ROLEPLAY_LAB_KEY=k");
  });
});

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

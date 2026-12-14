import { describe, expect, it } from "vitest";

import {
  claudeCodeCommand,
  connectSnippet,
  defaultPracticeTicks,
  feedbackPayload,
  formatRunLength,
  practicePlayerName,
  practiceRunsPayload,
  practiceStartError,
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

const PLAYERS = [
  { key: "listener", name: "The listener" },
  { key: "warms-up", name: "Warms up slowly" },
  { key: "fixer", name: "The fixer" },
  { key: "rusher", name: "The rusher" },
  { key: "judge", name: "The judge" },
];

describe("practice players", () => {
  it("ticks The listener and The fixer by default, if the catalog has them", () => {
    expect(defaultPracticeTicks(PLAYERS)).toEqual(["listener", "fixer"]);
    expect(defaultPracticeTicks([{ key: "judge" }, { key: "fixer" }])).toEqual(["fixer"]);
    expect(defaultPracticeTicks([])).toEqual([]);
  });

  it("sends the ticked players in the catalog's order", () => {
    expect(
      practiceRunsPayload({
        roleplayId: "arjun-laid-off",
        players: PLAYERS,
        ticked: ["judge", "listener"],
        runsEach: 2,
      }),
    ).toEqual({ roleplayId: "arjun-laid-off", players: ["listener", "judge"], runsEach: 2 });
  });

  it("needs at least one player, and drops keys the catalog doesn't have", () => {
    const base = { roleplayId: "arjun-laid-off", players: PLAYERS, runsEach: 1 };
    expect(practiceRunsPayload({ ...base, ticked: [] })).toBeNull();
    expect(practiceRunsPayload({ ...base, ticked: ["ghost"] })).toBeNull();
  });

  it("names a player from the catalog, or by its key when unknown", () => {
    expect(practicePlayerName("fixer", PLAYERS)).toBe("The fixer");
    expect(practicePlayerName("newcomer", PLAYERS)).toBe("newcomer");
  });

  it("shows ally-be's message for the daily limit and a busy worker, and the fallback otherwise", () => {
    const limit = {
      status: 429,
      data: { message: "The Lab's daily limit is reached; 0 left today." },
    };
    const busy = { status: 503, data: { message: "Practice players are busy; try again later." } };
    expect(practiceStartError(limit, "Fallback")).toBe(limit.data.message);
    expect(practiceStartError(busy, "Fallback")).toBe(busy.data.message);
    expect(practiceStartError({ status: 503, data: {} }, "Fallback")).toBe("Fallback");
    expect(
      practiceStartError({ status: 400, data: { message: "players.0 bad" } }, "Fallback"),
    ).toBe("Fallback");
    expect(practiceStartError(new Error("offline"), "Fallback")).toBe("Fallback");
  });
});

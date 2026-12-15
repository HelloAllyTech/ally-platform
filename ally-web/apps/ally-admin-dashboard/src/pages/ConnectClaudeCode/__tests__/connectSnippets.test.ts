import { describe, expect, it } from "vitest";

import { FeatureToggleKey } from "../../../constants/featureToggles";
import {
  ALLY_MCP_FEATURES,
  claudeCodeCommand,
  cloudLines,
  connectSnippet,
  shellLines,
} from "../connectSnippets";

const URL = "https://api.example.test/api/v1/ally-mcp/mcp";

describe("connectSnippets", () => {
  it("adds one user-scoped HTTP server named ally", () => {
    expect(claudeCodeCommand(URL, "amk_x")).toBe(
      `claude mcp add --scope user --transport http ally ${URL} --header "Authorization: Bearer amk_x"`,
    );
  });

  it("exports the two variables ally-platform's .mcp.json reads", () => {
    expect(shellLines(URL, "amk_x")).toBe(`export ALLY_MCP_URL=${URL}\nexport ALLY_MCP_KEY=amk_x`);
  });

  it("gives a cloud environment the same two variables without export", () => {
    expect(cloudLines(URL, "amk_x")).toBe(`ALLY_MCP_URL=${URL}\nALLY_MCP_KEY=amk_x`);
  });

  it("picks the snippet for each target", () => {
    expect(connectSnippet("claude-code", URL, "k")).toBe(claudeCodeCommand(URL, "k"));
    expect(connectSnippet("repo", URL, "k")).toBe(shellLines(URL, "k"));
    expect(connectSnippet("cloud", URL, "k")).toBe(cloudLines(URL, "k"));
  });

  it("opens the page for any one of the four tool sets' toggles", () => {
    expect(ALLY_MCP_FEATURES).toEqual([
      FeatureToggleKey.CONTEXT_LIBRARY,
      FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
      FeatureToggleKey.ROLEPLAY_LAB,
      FeatureToggleKey.BLOG,
    ]);
  });
});

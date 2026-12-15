// Direct path, not the @constants barrel: the Sidebar reads ALLY_MCP_FEATURES at load time, and
// several of its suites mock the barrel wholesale.
import { FeatureToggleKey } from "../../constants/featureToggles";

/**
 * Pure helpers for Connect Claude Code, so their exact output is unit-tested: a wrong flag in a
 * setup line is someone stuck at step 2.
 */

/**
 * The MCP server's name in Claude Code on a laptop (user scope). ally-platform's root `.mcp.json`
 * calls its cloud-session copy `ally-cloud`: a repo's server overrides a user-scope one of the same
 * name, even with its variables unset, which would break this one at the monorepo root.
 */
export const ALLY_MCP_SERVER_NAME = "ally";

/** Shown in every snippet until a key has been created in this visit. */
export const KEY_PLACEHOLDER = "<your key>";

export type AllyConnectTarget = "claude-code" | "cloud";

export const ALLY_CONNECT_TARGETS: AllyConnectTarget[] = ["claude-code", "cloud"];

/**
 * The toggles that open this page: any one of the tool sets' own. ally-be decides, per tool set,
 * what a key may carry; this only keeps the menu item from people who could make no key at all.
 */
export const ALLY_MCP_FEATURES: string[] = [
  FeatureToggleKey.CONTEXT_LIBRARY,
  FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
  FeatureToggleKey.ROLEPLAY_LAB,
  FeatureToggleKey.BLOG,
];

/** One command, run once in any terminal. `--scope user` makes it work in every folder. */
export const claudeCodeCommand = (url: string, key: string): string =>
  `claude mcp add --scope user --transport http ${ALLY_MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${key}"`;

/**
 * For a cloud environment's Environment variables box (no `export`, one per line); the root
 * `.mcp.json`'s `ally-cloud` server reads them.
 */
export const cloudLines = (url: string, key: string): string =>
  [`ALLY_MCP_URL=${url}`, `ALLY_MCP_KEY=${key}`].join("\n");

export const connectSnippet = (target: AllyConnectTarget, url: string, key: string): string => {
  if (target === "claude-code") return claudeCodeCommand(url, key);
  return cloudLines(url, key);
};

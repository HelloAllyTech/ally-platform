/**
 * Pure helpers for the Lab's runs, feedback and Claude Code panel, so their exact output is
 * unit-tested: a wrong flag in a setup command is someone stuck at step 2.
 */

import { getErrorMessage } from "@utils/errorMessage";

/** The MCP server's name in Claude Code, and in ally-ai-learn's `.mcp.json`. */
export const LAB_MCP_SERVER_NAME = "roleplay-lab";

/** Shown in every snippet until a key has been created in this visit. */
export const KEY_PLACEHOLDER = "<your key>";

export type LabConnectTarget = "claude-code" | "repo";

export const LAB_CONNECT_TARGETS: LabConnectTarget[] = ["claude-code", "repo"];

/** One command, run once in any terminal. `--scope user` makes it work in every folder. */
export const claudeCodeCommand = (url: string, key: string): string =>
  `claude mcp add --scope user --transport http ${LAB_MCP_SERVER_NAME} ${url} --header "Authorization: Bearer ${key}"`;

/** For people working in `ally-ai-learn`, whose `.mcp.json` reads these two variables. */
export const repoEnvLines = (url: string, key: string): string =>
  [`export ALLY_ROLEPLAY_LAB_URL=${url}`, `export ALLY_ROLEPLAY_LAB_KEY=${key}`].join("\n");

export const connectSnippet = (target: LabConnectTarget, url: string, key: string): string =>
  target === "claude-code" ? claudeCodeCommand(url, key) : repoEnvLines(url, key);

/** `4:05` for a run's length; a dash when it never ended. */
export const formatRunLength = (seconds: number | null | undefined): string => {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, "0")}`;
};

/** What a person may save as feedback: at least one of the three, text trimmed. */
export const feedbackPayload = (input: {
  rating: number | null;
  whatWorked: string;
  whatToChange: string;
}): { rating?: number; whatWorked?: string; whatToChange?: string } | null => {
  const whatWorked = input.whatWorked.trim();
  const whatToChange = input.whatToChange.trim();
  if (input.rating === null && !whatWorked && !whatToChange) return null;
  return {
    ...(input.rating !== null ? { rating: input.rating } : {}),
    ...(whatWorked ? { whatWorked } : {}),
    ...(whatToChange ? { whatToChange } : {}),
  };
};

/** Ticked when the practice players dialog opens: one patient player and one who rushes to fix. */
export const DEFAULT_PRACTICE_PLAYERS = ["listener", "fixer"];

/** The default ticks among the players the catalog offers. */
export const defaultPracticeTicks = (players: { key: string }[]): string[] =>
  players.filter(player => DEFAULT_PRACTICE_PLAYERS.includes(player.key)).map(p => p.key);

/** The body for starting practice runs: ticked players in the catalog's order, or null if none. */
export const practiceRunsPayload = (input: {
  roleplayId: string;
  players: { key: string }[];
  ticked: string[];
  runsEach: number;
}): { roleplayId: string; players: string[]; runsEach: number } | null => {
  const players = input.players.map(p => p.key).filter(key => input.ticked.includes(key));
  if (players.length === 0) return null;
  return { roleplayId: input.roleplayId, players, runsEach: input.runsEach };
};

/** A practice player's name from the catalog, or its key when the catalog doesn't know it. */
export const practicePlayerName = (key: string, players: { key: string; name: string }[]) =>
  players.find(player => player.key === key)?.name ?? key;

/**
 * What to say when practice runs didn't start: ally-be's own message for the daily limit (429)
 * or a busy or unreachable worker (503), and `fallback` for anything else.
 */
export const practiceStartError = (error: unknown, fallback: string): string => {
  const status =
    typeof error === "object" && error !== null && "status" in error ? error.status : null;
  return status === 429 || status === 503 ? getErrorMessage(error, fallback) : fallback;
};

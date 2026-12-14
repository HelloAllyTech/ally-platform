/**
 * The Roleplay Lab's codes, run references and limits
 * (ally-ai-learn/docs/roleplay-lab.md → Runs and feedback).
 *
 * A roleplay's code (`LAB-001`) lives in its manifest in ally-ai-learn and
 * never changes. Every run gets a number from one sequence, so its reference
 * (`LAB-001-R12`) is unique on its own and says which roleplay it was. Staff
 * see both in the Lab tab and use them with Claude Code.
 */

export const ROLEPLAY_LAB_CODE_PATTERN = /^LAB-\d{3}$/;

/** `LAB-001-R12`, `R12` or `12`: what a person might type for a run. */
const RUN_REF_PATTERN = /^(?:(LAB-\d{3})-)?R?(\d{1,9})$/i;

export function runRef(code: string | null | undefined, runNumber: number) {
  return code ? `${code}-R${runNumber}` : `R${runNumber}`;
}

/** The run number in a reference, and the code when it names one; else null. */
export function parseRunRef(
  input: string,
): { code: string | null; runNumber: number } | null {
  const match = RUN_REF_PATTERN.exec((input ?? '').trim());
  if (!match) return null;
  const runNumber = Number(match[2]);
  if (!Number.isSafeInteger(runNumber) || runNumber < 1) return null;
  return { code: match[1]?.toUpperCase() ?? null, runNumber };
}

export const ROLEPLAY_LAB_LIMITS = {
  /** Feedback text boxes. */
  FEEDBACK_TEXT_MAX: 4_000,
  /** A comment on selected words, and how much of the selection it keeps as its quote. */
  COMMENT_TEXT_MAX: 2_000,
  QUOTE_CHARS_MAX: 2_000,
  /** What one run log may hold, after the worker has already cut it to fit. */
  TRANSCRIPT_LINES_MAX: 2_000,
  ACTIVITY_ENTRIES_MAX: 3_000,
  LINE_CHARS_MAX: 4_000,
  /** Runs per page in the Lab tab and the MCP. */
  RUNS_PAGE_MAX: 100,
  RUNS_PAGE_DEFAULT: 30,
  /** Feedback entries (and, separately, comments) the MCP returns in one call. */
  FEEDBACK_PAGE_MAX: 200,
  /**
   * The most characters one MCP answer holds. Claude Code keeps about 25,000
   * tokens of a tool's answer and drops the rest without saying so, so answers
   * stay well under that: conversations are paged, a long run detail leaves
   * out its activity (saying where to read it), and any other answer that
   * would not fit asks for a smaller one.
   */
  MCP_ANSWER_CHARS_MAX: 50_000,
  /** Whole conversations `read_lab_conversations` returns per answer, and the refs it takes. */
  CONVERSATIONS_PAGE_DEFAULT: 10,
  CONVERSATIONS_PAGE_MAX: 25,
  CONVERSATION_REFS_MAX: 50,
  /**
   * Practice runs: AI counselors playing a roleplay by text. Every turn costs
   * model calls on both sides, so the Lab starts a bounded number a day (UTC,
   * across all staff) and a few per request; the worker queues at most 15 per
   * request and refuses more while it is busy.
   */
  PRACTICE_RUNS_PER_DAY: 60,
  PRACTICE_RUNS_EACH_MAX: 3,
  PRACTICE_RUNS_PER_REQUEST_MAX: 15,
  /** One request names each of the worker's five players at most once. */
  PRACTICE_PLAYERS_MAX: 5,
  /** Counselor turns in one practice run. */
  PRACTICE_TURNS_MIN: 4,
  PRACTICE_TURNS_MAX: 20,
  PRACTICE_TURNS_DEFAULT: 12,
} as const;

/**
 * A practice run's room name. It has no LiveKit room; the name is the second
 * lock on its log, as a voice run's room is (`practice-<roleplayId>-<8 hex>`).
 */
export const ROLEPLAY_LAB_PRACTICE_ROOM_PREFIX = 'practice-';

/** A practice player's key in the worker's catalog, e.g. `listener` or `warms-up`. */
export const PRACTICE_PLAYER_KEY_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

/**
 * Whose runs a list, a search or a sum covers: the runs people played, the
 * runs practice players played, or both. The MCP reads people's by default, so
 * practice runs never move a number Claude Code reads unless it asks.
 */
export const ROLEPLAY_LAB_PLAYERS = ['people', 'practice', 'all'] as const;
export type RoleplayLabPlayers = (typeof ROLEPLAY_LAB_PLAYERS)[number];

/** Keys a coding agent uses on the Lab's MCP. Only the sha256 is stored. */
export const ROLEPLAY_LAB_KEY_PREFIX = 'rlk_';
/** Redis key prefix for the MCP per-key rate counter. */
export const ROLEPLAY_LAB_MCP_RATE_PREFIX = 'roleplay-lab:mcp:rate:';
/** MCP requests per key per minute. */
export const ROLEPLAY_LAB_MCP_RATE_PER_MINUTE = 60;

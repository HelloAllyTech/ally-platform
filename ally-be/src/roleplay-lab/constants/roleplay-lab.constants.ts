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

/** A roleplay's id in the worker's registry (`priya-exam-anxiety`): its package name. */
export const ROLEPLAY_LAB_ROLEPLAY_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ROLEPLAY_LAB_ROLEPLAY_ID_MAX = 80;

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
  /** Voice changes a roleplay's voice panel shows, newest first. */
  VOICE_HISTORY_MAX: 20,
  /** What a staff member may have a voice preview say. */
  VOICE_PREVIEW_TEXT_MAX: 300,
  /**
   * The most a voice's provider config may take in the dispatch. The dispatch
   * and the room's metadata stay small: oversized dispatch metadata has broken
   * worker joins before, so a bigger config plays the code default instead.
   */
  VOICE_CONFIG_CHARS_MAX: 2_000,
  /** The largest portrait relayed from the worker (a 512x512 webp is ~50 KB). */
  PORTRAIT_BYTES_MAX: 2_000_000,
} as const;

/** What a voice preview says when the staff member gives no text. */
export const ROLEPLAY_LAB_VOICE_PREVIEW_TEXT =
  "Hello... sorry, is this the helpline? I wasn't sure whether to call.";

/** Portraits change only with a deploy; the admin keeps one per roleplay for an hour. */
export const ROLEPLAY_LAB_PORTRAIT_CACHE_CONTROL = 'private, max-age=3600';

/** Keys a coding agent uses on the Lab's MCP. Only the sha256 is stored. */
export const ROLEPLAY_LAB_KEY_PREFIX = 'rlk_';
/** Redis key prefix for the MCP per-key rate counter. */
export const ROLEPLAY_LAB_MCP_RATE_PREFIX = 'roleplay-lab:mcp:rate:';
/** MCP requests per key per minute. */
export const ROLEPLAY_LAB_MCP_RATE_PER_MINUTE = 60;

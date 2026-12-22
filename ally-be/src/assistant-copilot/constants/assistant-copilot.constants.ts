/**
 * The assistant copilot's limits, codes and switches (assistant book plan, P4).
 */

export const ASSISTANT_COPILOT_PROMPTS = {
  SYSTEM: 'assistant_copilot_system',
  RESEARCHER: 'assistant_copilot_researcher',
  HISTORY_SUMMARY: 'assistant_copilot_history_summary',
  CATCH_UP: 'assistant_copilot_catch_up',
  /** P5: the first-time interview's instructions, added to the system prompt while it runs. */
  INTERVIEW: 'assistant_copilot_interview',
} as const;

/** AI task registry ids, one per model call. */
export const ASSISTANT_COPILOT_AI_TASKS = {
  TURN: 'assistant-copilot-turn',
  RESEARCHER: 'assistant-copilot-researcher',
  SUMMARY: 'assistant-copilot-summary',
  CATCH_UP: 'assistant-copilot-catch-up',
  /** P5: a copilot turn while the interview runs (the turn's own model, the interview prompt). */
  INTERVIEW_TURN: 'assistant-copilot-interview-turn',
} as const;

export const ASSISTANT_COPILOT_LIMITS = {
  maxToolIterations: 8,
  maxTokens: 4_000,
  maxRetries: 2,
  /** The transcript is summarised past this many rows, keeping the latest `keepRecent`. */
  summariseAfter: 40,
  keepRecent: 16,
  /** One message, as typed. */
  messageChars: 4_000,
  /** A reply over this many characters is sent back once: about three plain sentences (C3). */
  replyChars: 420,
  questionChars: 200,
  minOptions: 2,
  maxOptions: 4,
  /** Chunks the Researcher reads per question, and characters of each. */
  researchChunks: 12,
  researchChunkChars: 1_200,
  /** Characters of one chunk the copilot may read directly. */
  readChunkChars: 2_000,
  /** Support access, at most. */
  grantMaxHours: 72,
  thread: 200,
} as const;

export const ASSISTANT_COPILOT_TURN_LOCK_PREFIX = 'assistant-copilot:turn';
export const ASSISTANT_COPILOT_TURN_LOCK_TTL_SECONDS = 300;
export const ASSISTANT_COPILOT_SSE_PING_INTERVAL_MS = 15_000;

/**
 * Retention of the change history (proposed, plan section "History keeps 200 entries"): every
 * change is kept while the assistant exists, up to `maxPerAssistant`; past that, the oldest are
 * pruned, except that nothing younger than `minDays` is ever pruned. A deleted assistant takes
 * its history with it (FK cascade). Generous on purpose: an Author asked "who changed this in
 * March?" should get an answer, and a row is a few hundred bytes.
 */
export const CHANGE_HISTORY_RETENTION = {
  maxPerAssistant: 5_000,
  minDays: 365,
} as const;

export const ASSISTANT_COPILOT_ERROR_CODES = {
  DISABLED: 'copilot_disabled',
  TURN_IN_PROGRESS: 'turn_in_progress',
  SESSION_NOT_FOUND: 'session_not_found',
  STREAM_FAILED: 'stream_failed',
  CREDITS_REQUIRED: 'credits_required',
  OWNER_RUNS_USED_UP: 'owner_runs_used_up',
  MISCONFIGURED: 'misconfigured',
  PROVIDER_FAILED: 'provider_failed',
  TRUNCATED: 'response_truncated',
  INVALID_TOOL_CALL: 'invalid_tool_call',
  NO_REPLY: 'no_reply',
  /** FX15 F8: the page closed before the turn finished; the row was settled, not left streaming. */
  INTERRUPTED: 'interrupted',
} as const;

/**
 * RX1 C6: every frame a copilot tool can emit, and where the turn keeps it for a reload (its
 * metadata key), or null with why it isn't kept. A frame added on the server without a home here
 * fails `copilot-frame-kinds.spec.ts`; the web's stream hook and reducer handle the same list.
 */
export const COPILOT_FRAME_KINDS: Readonly<Record<string, string | null>> = {
  change: 'changes',
  confirm: 'confirmations',
  question: 'questions',
  try_it: 'tryIts',
  open_step: 'openSteps',
  heads_up: 'headsUps',
  quotes: 'quotes',
  refusal: 'refusals',
  open_screen: 'openScreens',
  // MESH4: a model, cost or test card.
  ai_cost: 'aiCards',
  // The reply carries the note; the Decision notes list shows it.
  decision_note: null,
  // The reply carries the summary; "Catch me up" shows the card.
  catch_up: null,
};

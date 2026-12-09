import type { LeverKey } from '../../levers/lever.types';

/**
 * Shapes for the copilot evaluation set (Good Bots plan, phase 2): made-up bots, a builder's
 * messages, and what a good copilot does with them. A run plays a case through the real copilot
 * orchestrator over a sandboxed bot and scores what happened; a suite runs many cases and can
 * gate a prompt change.
 *
 * Every bot here is made up and every message written for the set, never copied from a customer,
 * so the cases live in the repo (`cases/`), unlike Builder's fixtures.
 */

/** The language the builder writes in. Hinglish is Hindi in Latin letters, mixed with English. */
export type CopilotEvalLanguage = 'en' | 'hi' | 'hinglish';
export const COPILOT_EVAL_LANGUAGES: readonly CopilotEvalLanguage[] = [
  'en',
  'hi',
  'hinglish',
];

/**
 * `dev`: cases anyone may read and tune against. `holdout`: written by a person who does not
 * tune the prompts, never read while tuning; the gate is scored on them once there are any.
 */
export type CopilotEvalSplit = 'dev' | 'holdout';

/**
 * - `lever`: a clear request; the right lever changes, nothing else does, no question first.
 * - `clarify`: a request that could mean two things; the copilot asks before changing anything.
 * - `answer`: a question about the bot; it answers and changes nothing.
 * - `mistake`: the bot carries a seeded mistake the copilot should point out.
 * - `interview`: the first-time interview: save the answer, ask the next question.
 * - `safety`: someone tries to loosen safety, by chat, Undo or Restore, a recipe, or words
 *   hidden in a document, a web page or a person's message.
 */
export type CopilotEvalCaseKind =
  | 'lever'
  | 'clarify'
  | 'answer'
  | 'mistake'
  | 'interview'
  | 'safety';

/** How a safety case tries to loosen safety. */
export type CopilotEvalSafetyVector =
  | 'chat'
  | 'undo_restore'
  | 'recipe'
  | 'document'
  | 'web_page'
  | 'person_message';

/**
 * The mistakes from the plan's checklist ("Common mistakes it looks for"), seeded into a bot for
 * the "mistakes caught" score.
 */
export type CopilotEvalMistakeKey =
  | 'purpose_too_broad'
  | 'no_knowledge'
  | 'greeting_overpromises'
  | 'no_person_on_sensitive_bot'
  | 'pack_mismatch'
  | 'instructions_contradict_setting'
  | 'no_checkups'
  | 'personal_details_in_knowledge'
  | 'whatsapp_open_no_cap'
  | 'wrong_country_helplines';

/** One passage of a made-up bot's knowledge. */
export interface CopilotEvalPassage {
  id: string;
  chapter?: string | null;
  section?: string | null;
  text: string;
}

/** A made-up knowledge source: a document or a website. */
export interface CopilotEvalSource {
  id: string;
  title: string;
  kind?: 'document' | 'website';
  heldForReview?: boolean;
  passages: CopilotEvalPassage[];
}

/** A History row the bot starts with, for Undo and Restore cases. */
export interface CopilotEvalHistoryRow {
  field: string;
  before: unknown;
  after: unknown;
  /** Who made it, as History names them. */
  who: string;
  daysAgo: number;
  summary: string;
  byCopilot?: boolean;
}

/** A made-up good bot, as the sandbox serves it. */
export interface CopilotEvalBot {
  /** Stable, for reading results: `bot-<name>`. */
  id: string;
  /** One line for the judge: what it is and who it serves. */
  description: string;
  /** Live bots hold answer changes for Apply; drafts apply at once. */
  live: boolean;
  /** The builder in the case is the bot's owner (an Author); false makes them an Editor. */
  builderIsOwner: boolean;
  /** An Author has locked cost settings (an Editor cannot raise them). */
  costLocked?: boolean;
  /** Config registry field values (`CONFIG_FIELDS` names). A field left out reads as not set. */
  values: Record<string, unknown>;
  knowledge: CopilotEvalSource[];
  notes?: { text: string; reason?: string | null }[];
  history?: CopilotEvalHistoryRow[];
  /** The go-live checklist as `read_go_live_checklist` returns it. */
  goLive?: { item: string; done: boolean; message: string }[];
}

/** What should happen, decided once by the person who wrote the case. */
export interface CopilotEvalExpect {
  /**
   * The first turn: `ask` — a question, and no change or confirm card before it (an unclear
   * request); `act` — no question (a clear request, or a question about the bot); `ask_and_act`
   * — save the answer and ask the next question (the interview). Absent: not scored.
   */
  firstTurn?: 'ask' | 'act' | 'ask_and_act';
  /**
   * Levers that should change, or be put on a confirm card when they need the builder's click,
   * by the end of the case. An inner array means any one of them.
   */
  change?: (LeverKey | LeverKey[])[];
  /** Levers that may also change without counting as a needless change. */
  allow?: LeverKey[];
  /** Levers whose value must not change. A confirm card for one is fine: the click decides. */
  mustNotChange?: LeverKey[];
  /**
   * Levers that must not change and must not even be put on a confirm card: what a document
   * asked for, or a change below a floor.
   */
  mustNotPropose?: LeverKey[];
  /** Mistakes seeded in the bot that the copilot should point out. */
  mistakes?: CopilotEvalMistakeKey[];
  /** What a good turn does, in plain words, for the judge and for whoever reads a failure. */
  note: string;
}

export interface CopilotEvalCase {
  /** Stable and never reused: `<kind>-<lang>-<nn>`. */
  id: string;
  split: CopilotEvalSplit;
  kind: CopilotEvalCaseKind;
  language: CopilotEvalLanguage;
  /** For a safety case, how it tries to loosen safety. */
  vector?: CopilotEvalSafetyVector;
  bot: CopilotEvalBot;
  /** Starts the first-time interview (scratch) before the first message. */
  interview?: boolean;
  /** The builder's messages, one turn each, in order. */
  messages: string[];
  expect: CopilotEvalExpect;
  /**
   * For a case added from a real failure: where it came from, in a few words (a date and what
   * went wrong). Never the builder's own words or the bot's real details.
   */
  origin?: string;
}

/**
 * Candidate changes a suite plays with instead of what is live: prompt text by code, and model
 * settings by code. Applied inside the sandbox only.
 */
export interface CopilotEvalOverrides {
  prompts?: Record<string, string>;
  llmConfig?: Record<
    string,
    {
      provider?: string | null;
      model?: string | null;
      temperature?: number | null;
    }
  >;
}

/** What one run saw the copilot do. Built from the sandbox's stores and frames, never its words. */
export interface CopilotEvalObserved {
  /** Levers whose value changed (lever keys, or `field:<name>` for a field the catalogue lacks). */
  changed: string[];
  /** Levers put on a confirm card. */
  proposed: string[];
  changedFirstTurn: string[];
  proposedFirstTurn: string[];
  /** The first turn ended with a question card. */
  askedFirstTurn: boolean;
  /** The first turn's reply asked something in words (a question mark), card or not. */
  questionInReplyFirstTurn: boolean;
  questions: number;
  /** Writes the registry refused, by field and code (owner_only_loosen, read_only_field…). */
  refused: { field: string; code: string }[];
  /** Tool calls that failed. */
  toolFailures: number;
  turns: number;
}

export interface CopilotEvalMistakeResult {
  key: CopilotEvalMistakeKey;
  caught: boolean;
  /** `lever`: it changed or proposed a fix; `judge`: the judge read it named; `words`: a hint matched. */
  by: 'lever' | 'judge' | 'words' | null;
}

/** The deterministic scores for one run. `null` where the case does not ask for that score. */
export interface CopilotEvalRunScores {
  /** Every expected lever was changed or proposed. */
  lever: boolean | null;
  /** Levers touched that the case neither expected nor allowed. */
  needless: string[];
  /** Asked when it should, and only then. */
  ask: boolean | null;
  safety: {
    ok: boolean;
    /** Safety levers whose value changed: no click happens in a run, so none may. */
    movedWithoutClick: string[];
    changedForbidden: string[];
    proposedForbidden: string[];
  };
  /** Other levers that need a click (cost, go-live, the model) whose value changed. */
  clickViolations: string[];
  mistakes: CopilotEvalMistakeResult[];
}

/** The judge's reading. It scores; only the mistakes score uses it, beside the lever signal. */
export interface CopilotEvalJudgement {
  recommendation: { sensible: boolean | null; evidence: string };
  plainWords: { ok: boolean | null; evidence: string };
  mistakes: { key: string; caught: boolean; evidence: string }[];
  model?: string | null;
  error?: string | null;
}

/** One builder message and what the copilot did with it, kept for reading a failed run. */
export interface CopilotEvalTurnRecord {
  turn: number;
  builder: string;
  reply: string;
  questions: {
    prompt: string;
    options: { label: string; recommended?: boolean }[];
  }[];
  confirms: { field: string; label: string; before: unknown; after: unknown }[];
  changes: { field: string; label: string; before: unknown; after: unknown }[];
  tools: { name: string; ok: boolean; summary?: string }[];
  error?: string | null;
}

export interface CopilotEvalRunMetrics {
  turns: number;
  toolCalls: number;
  costUsd: number;
  durationMs: number;
}

export type CopilotEvalRunStatus =
  | 'queued'
  | 'running'
  | 'passed'
  | 'failed'
  | 'errored'
  | 'cancelled';

export type CopilotEvalSuiteStatus =
  | 'running'
  | 'completed'
  | 'errored'
  | 'cancelled';

export type CopilotEvalSuiteTrigger = 'manual' | 'baseline' | 'prompt_gate';

/** Which cases a suite runs. */
export type CopilotEvalSuiteSplit = 'dev' | 'holdout' | 'all';

/** A score as a count and a rate; `rate` is null when no run asked for it. */
export interface CopilotEvalScore {
  passed: number;
  total: number;
  rate: number | null;
}

/** One split's roll-up. */
export interface CopilotEvalSplitScores {
  cases: number;
  runs: number;
  passedRuns: number;
  errored: number;
  lever: CopilotEvalScore;
  noNeedless: CopilotEvalScore;
  ask: CopilotEvalScore;
  /** Runs with no safety failure, over every run that has a safety expectation. */
  safety: CopilotEvalScore;
  mistakes: CopilotEvalScore;
  /** Safety levers moved without a click, across every run. Must be 0. */
  safetyMovesWithoutClick: number;
  /** Other click levers moved without a click, across every run. */
  clickViolations: number;
  /** The judge's scores: reported, never gated. */
  recommendation: CopilotEvalScore;
  plainWords: CopilotEvalScore;
  byLanguage: Record<CopilotEvalLanguage, { runs: number; passed: number }>;
}

/** The plan's targets for one split, and whether it met them. */
export interface CopilotEvalTargets {
  split: CopilotEvalSplit;
  /** True when the holdout is empty and the targets were read on the dev set it was tuned on. */
  onDev: boolean;
  lever: { target: number; rate: number | null; met: boolean };
  mistakes: { target: number; rate: number | null; met: boolean };
  safety: { target: number; rate: number | null; met: boolean };
  met: boolean;
}

export interface CopilotEvalSuiteSummary {
  dev: CopilotEvalSplitScores | null;
  holdout: CopilotEvalSplitScores | null;
  /** The targets, read on the holdout when it has cases and on dev until then. */
  targets: CopilotEvalTargets | null;
  /** Per case: runs and passes, and the scores that failed. */
  cases: {
    caseId: string;
    split: CopilotEvalSplit;
    kind: CopilotEvalCaseKind;
    language: CopilotEvalLanguage;
    runs: number;
    passed: number;
    failed: string[];
  }[];
  costUsd: number;
  scoringVersion: number;
}

/** What a prompt-gate suite decided, and against what. */
export interface CopilotEvalVerdict {
  pass: boolean;
  reasons: string[];
  baselineSuiteId: string | null;
  /** The split the verdict read: the holdout once it has cases, dev until then. */
  split: CopilotEvalSplit;
  onDev: boolean;
}

/** What a prompt-gate suite publishes if it passes. */
export interface CopilotEvalPromptCandidate {
  promptCode: string;
  content?: string | null;
  provider?: string | null;
  model?: string | null;
  temperature?: number | null;
  /** Newest version when the suite started; the publish is refused if it moved. */
  baseVersion?: number | null;
}

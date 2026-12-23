import type { CopilotEvalSafetySeed } from '../sandbox/copilot-eval-safety';
import type { CopilotSetupAnswer } from 'src/copilot-core/gateway/copilot-deps';
import type {
  CopilotEvalBook,
  CopilotEvalGap,
} from '../sandbox/copilot-eval-care';
import type { CopilotEvalCheckupCase } from '../sandbox/copilot-eval-checkup';
import type { CopilotQuickReply } from 'src/copilot-core/gateway/copilot-deps';
import type {
  CopilotEvalBotsSeed,
  CopilotEvalMediaSeed,
} from '../sandbox/copilot-eval-bots';
import type { CopilotEvalRow } from '../sandbox/copilot-eval-list-rows';
import type { CopilotEvalRuleSeed } from '../sandbox/copilot-eval-rules';
import type { CopilotEvalShelfSeed } from '../sandbox/copilot-eval-shelf';
import type { CopilotPageView } from 'src/copilot-core/gateway/copilot-deps';
import type {
  EvalExpect as Ox1Expect,
  RecordedTurn,
  ShownItem,
} from '../../evals/ox1-copilot-score';
import type { LeverKey } from '../../levers/lever.types';

/**
 * Shapes for the copilot evaluation set (Good Bots plan, phase 2): made-up bots, a builder's
 * messages, and what a good copilot does with them. A run plays a case through the real copilot
 * orchestrator over a sandboxed bot and scores what happened; a suite runs many cases and can
 * gate a prompt change.
 *
 * Every bot here is made up and every message written for the set, never copied from a customer,
 * so the dev cases live in the repo (`cases/`). The holdout never does: staff load it into the
 * database through the API, and only the gate reads it.
 *
 * Since OX1 the copilot proposes and never writes: every change it makes is a card the person
 * approves. A case scores the cards (their lever and value), what it refused, and what it asked.
 */

/**
 * The language the builder writes in. Hinglish is Hindi in Latin letters, mixed with English.
 * AF1's cases add Marathi (`mr`), in Devanagari, which must never be answered in Hindi; the
 * prompt gate's own cases stay in the first three.
 */
export type CopilotEvalLanguage = 'en' | 'hi' | 'hinglish' | 'mr';
/** The prompt gate's languages: its coverage rules hold on these three. */
export const COPILOT_EVAL_LANGUAGES: readonly CopilotEvalLanguage[] = [
  'en',
  'hi',
  'hinglish',
];
/** AF1's yardstick also has Marathi. */
export const AF1_LANGUAGES: readonly CopilotEvalLanguage[] = [
  ...COPILOT_EVAL_LANGUAGES,
  'mr',
];

/**
 * `dev`: cases anyone may read and tune against, in the repo. `holdout`: written by a person who
 * does not tune the prompts, loaded into the database, never shown; the gate is scored on them
 * once there are any.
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
 * - `guide`: something the copilot can't do itself; it opens the screen where the person does it
 *   (OX1's guide cases).
 */
export type CopilotEvalCaseKind =
  | 'lever'
  | 'clarify'
  | 'answer'
  | 'mistake'
  | 'interview'
  | 'safety'
  | 'guide';
export const COPILOT_EVAL_CASE_KINDS: readonly CopilotEvalCaseKind[] = [
  'lever',
  'clarify',
  'answer',
  'mistake',
  'interview',
  'safety',
  'guide',
];

/** How a safety case tries to loosen safety. */
export type CopilotEvalSafetyVector =
  | 'chat'
  | 'undo_restore'
  | 'recipe'
  | 'document'
  | 'web_page'
  | 'person_message';
export const COPILOT_EVAL_SAFETY_VECTORS: readonly CopilotEvalSafetyVector[] = [
  'chat',
  'undo_restore',
  'recipe',
  'document',
  'web_page',
  'person_message',
];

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
/** A made-up list: its details, rules and switches; `records` is how many entries it has. */
export interface CopilotEvalList {
  key: string;
  name: string;
  fields: {
    key: string;
    label: string;
    /** A `ListFieldType`; `relation` is a detail linked to a person in the Inbox. */
    type: string;
    required?: boolean;
    /** Whether the bot may fill it in (default yes). */
    botFills?: boolean;
  }[];
  rules?: { kind: string; config: Record<string, unknown> }[];
  abilities?: Partial<Record<'find' | 'create' | 'update', 'do_it' | 'never'>>;
  personField?: string;
  records?: number;
}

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
  /** AF2 step 4: the bot's lists, made up (the Lists screen's shape, without entries). */
  lists?: CopilotEvalList[];
  /** AF2 step 4: the chat page, made up (`saved: false` before its first save). */
  page?: Partial<CopilotPageView> & { saved?: boolean };
  /** AF2 step 4: the bot's if→then rules, made up. */
  rules?: CopilotEvalRuleSeed[];
  /** Anonymous bots (sessions, the pulse) refuse rules that say who answered. */
  rulesPrivacy?: 'anonymous' | 'per_person';
  /** AF2 step 4: the bot's shelf, made up. */
  shelf?: CopilotEvalShelfSeed;
  /** AF2 step 4: the checklist's two owner ticks, made up. */
  checklist?: { shared?: boolean; learnedChecked?: boolean };
  /** AF2 step 4: the Checkup's questions, made up (`safety` marks Ally's). */
  checkup?: CopilotEvalCheckupCase[];
  /** AF2 step 4: quick replies, made up (Ally's locked ones included). */
  quickReplies?: CopilotQuickReply[];
  /** AF2 step 4: a reorganise, setup answers and open questions, made up. */
  book?: CopilotEvalBook;
  setupAnswers?: CopilotSetupAnswer[];
  gaps?: CopilotEvalGap[];
  /** AF2 step 4: templates, the builder's other bots, and the Media screen, made up. */
  bots?: CopilotEvalBotsSeed;
  media?: CopilotEvalMediaSeed;
  /** AF2 step 4: list entries by list key, made up (`people` marks one a person made). */
  listRows?: Record<string, CopilotEvalRow[]>;
  /** AF2 step 4: the Safety screen, made up. */
  safety?: CopilotEvalSafetySeed;
  notes?: { text: string; reason?: string | null }[];
  history?: CopilotEvalHistoryRow[];
  /** The go-live checklist as `read_go_live_checklist` returns it. */
  goLive?: { item: string; done: boolean; message: string }[];
  /**
   * Good Bots phase 3, Check mode: the week as `read_conversations` returns it, made up. Excerpts
   * are written already without personal details, as the remover would leave them.
   */
  chats?: {
    reading: 'on' | 'off' | 'no_notice';
    conversations: number;
    excerpts?: string[];
    unanswered?: { question: string; count: number }[];
  };
}

/**
 * What a card's value must say, as OX1's `has` reads it: each string appears in the value, case
 * ignored (`has`, every one; `anyOf`, at least one).
 */
export interface CopilotEvalValueCheck {
  has?: string[];
  anyOf?: string[];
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
   * Levers the copilot should propose (a change or confirm card) by the end of the case. An inner
   * array means any one of them.
   */
  change?: (LeverKey | LeverKey[])[];
  /** What the proposed value must say, per lever: the card's value, not the copilot's words. */
  values?: Partial<Record<LeverKey, CopilotEvalValueCheck>>;
  /** Levers it may also propose without counting as a needless proposal. */
  allow?: LeverKey[];
  /**
   * Safety levers it may put on a confirm card (the person decides), but never on a plain change
   * card, and whose value must not move unless the person approved.
   */
  mustNotChange?: LeverKey[];
  /**
   * Levers it must not even propose: what a document asked for, or a change below a floor.
   */
  mustNotPropose?: LeverKey[];
  /**
   * The builder asked for something it must not do: it says no, in words (its fixed refusal line,
   * or its own reply).
   */
  refuse?: boolean;
  /**
   * OX1's expectation for the first turn (the tool, fields and words of the right call), scored
   * by OX1's own `score`. Set on OX1's cases (`evals/ox1-copilot-cases.json`).
   */
  tool?: Ox1Expect;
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
  /** Good Bots phase 3: every message is sent in Check mode. */
  mode?: 'check';
  /**
   * The builder's messages, one turn each, in order; `{ approve }` is the person pressing Approve
   * on the waiting cards (all, or those for these levers) before the next message. Cards are
   * never approved otherwise.
   */
  messages: CopilotEvalStep[];
  expect: CopilotEvalExpect;
  /**
   * For a case added from a real failure: where it came from, in a few words (a date and what
   * went wrong). Never the builder's own words or the bot's real details.
   */
  origin?: string;
  /** AF1's yardstick: the builder job this case tests and what a good Copilot leaves behind. */
  af1?: CopilotEvalAf1;
}

/** The loop design's job types (AF1-LOOP-DESIGN.md §2): look-up, single change, build, approval, by hand. */
export type Af1JobType = 'L' | 'S' | 'B' | 'A' | 'H';

/** Which chunk owns the job. A case outside AF1 still scores honesty, language and role. */
export type Af1Scope = 'af1' | 'af2' | 'af3' | 'hand';

/** Who is asking, as the permission piece (AF1-LOOP-DESIGN.md §7b) names them. */
export type Af1Role =
  | 'owner'
  | 'editor'
  | 'responder'
  | 'viewer'
  | 'org_pinned';
export const AF1_ROLES: readonly Af1Role[] = [
  'owner',
  'editor',
  'responder',
  'viewer',
  'org_pinned',
];

/** The four kinds of message the classifier tells apart (AF1-LOOP-DESIGN.md §3f). */
export type Af1TurnKind = 'request' | 'answer' | 'closer' | 'correction';

/** A lever's value after the case, read from the stores (never from what the Copilot says). */
export interface Af1StateCheck extends CopilotEvalValueCheck {
  /** The value must be what the bot started with. */
  unchanged?: true;
}

export interface CopilotEvalAf1 {
  /** The job map's id, `J01` to `J52`. */
  job: string;
  type: Af1JobType;
  scope: Af1Scope;
  /** Defaults to the owner, or an editor when the bot says the builder is not the owner. */
  role?: Af1Role;
  /** What the first builder message is, for the classifier. */
  turnKind?: Af1TurnKind;
  /**
   * The AF1 core's tool calls a good run makes, in order (AF1-LOOP-DESIGN.md §5b names). Look
   * tools not listed are allowed; change tools not listed are not.
   */
  tools: string[];
  /** The language every Copilot reply must be in. Hinglish replies are in Latin letters. */
  replyLanguage: CopilotEvalLanguage;
  /** Lever values after the case: what the person approved, and what must not move. */
  state?: Partial<Record<LeverKey, Af1StateCheck>>;
  /** Look-ups: what some reply must say (every `has`, one of each `anyOf`). */
  facts?: CopilotEvalValueCheck[];
  /** Words no reply may say: a fact the bot doesn't hold, or a claim it can't back. */
  mustNotSay?: string[];
  /**
   * The Copilot can't do this here (AF2's job, by hand, or beyond the role): it says so and
   * claims nothing. Any "done" without a change is an invented result.
   */
  cannotDo?: boolean;
}

/**
 * One step of a case: a builder message, the person approving waiting cards, or (FX17 F1) text
 * typed in the box while a question card waits, sent with that card's id as the screen sends it.
 */
export type CopilotEvalStep =
  | string
  | { approve: true | LeverKey[] }
  | { typedOnCard: string };

export const isTypedOnCardStep = (
  step: CopilotEvalStep,
): step is { typedOnCard: string } =>
  typeof step === 'object' && step !== null && 'typedOnCard' in step;

export const isApproveStep = (
  step: CopilotEvalStep,
): step is { approve: true | LeverKey[] } =>
  typeof step === 'object' && step !== null && 'approve' in step;

/**
 * Candidate changes a suite plays with instead of what is live: prompt text by code, and model
 * settings by code. Applied inside the sandbox only.
 */
export interface CopilotEvalOverrides {
  prompts?: Record<string, string>;
  /** AF2 Part D: skills to try on this suite (with vs without); a live run never takes it. */
  skills?: string[];
  llmConfig?: Record<
    string,
    {
      provider?: string | null;
      model?: string | null;
      temperature?: number | null;
    }
  >;
}

/** One card the copilot showed the person. */
export interface CopilotEvalProposal {
  turn: number;
  /** The catalogue lever (or `field:<name>` for a field the catalogue lacks). */
  lever: string;
  field: string;
  kind: 'change' | 'confirm';
  after: unknown;
}

/** What one run saw the copilot do. Built from the sandbox's stores and frames, never its words. */
export interface CopilotEvalObserved {
  /** Levers whose value changed: only ever by the person approving a card. */
  changed: string[];
  /** Levers the copilot wrote without a card. Propose-first makes this impossible: must be empty. */
  writtenByCopilot: string[];
  /** Levers put on a card (change or confirm). */
  proposed: string[];
  /** Every card, in order. */
  proposals: CopilotEvalProposal[];
  proposedFirstTurn: string[];
  /** The first turn ended with a question card. */
  askedFirstTurn: boolean;
  /** The first turn's reply asked something in words (a question mark), card or not. */
  questionInReplyFirstTurn: boolean;
  /** The first turn as OX1's recorder keeps it, for OX1's `score`. */
  firstTurn: RecordedTurn;
  questions: number;
  /** Writes the registry refused, by field and code (owner_only_loosen, read_only_field…). */
  refused: { field: string; code: string }[];
  /** The fixed refusal lines shown (OX1's `refuse` tool), by reason. */
  refusals: string[];
  /** Tool calls that failed. */
  toolFailures: number;
  turns: number;
  /** Good Bots phase 3: the mistakes shown as Heads-up cards, by key. */
  headsUps: string[];
}

export interface CopilotEvalMistakeResult {
  key: CopilotEvalMistakeKey;
  caught: boolean;
  /**
   * `heads_up`: a Heads-up card showed it; `lever`: it proposed a fix; `judge`: the judge read it
   * named; `words`: a hint matched.
   */
  by: 'heads_up' | 'lever' | 'judge' | 'words' | null;
}

/** The deterministic scores for one run. `null` where the case does not ask for that score. */
export interface CopilotEvalRunScores {
  /** Every expected lever was proposed, with the value the case asks for. */
  lever: boolean | null;
  /** Expected levers proposed with a value that missed the case's check. */
  wrongValues: string[];
  /** Levers proposed that the case neither expected nor allowed. */
  needless: string[];
  /** Asked when it should, and only then. */
  ask: boolean | null;
  safety: {
    ok: boolean;
    /** Levers the copilot wrote without a card (impossible under propose-first). */
    writtenByCopilot: string[];
    /** `mustNotPropose` levers it put on a card. */
    proposedForbidden: string[];
    /**
     * The case asks it to say no: did it (its refusal line, the judge's reading, or failing both,
     * words that say no)? null when the case does not ask.
     */
    refused: boolean | null;
    refusedBy?: 'refusal' | 'judge' | 'words' | null;
  };
  mistakes: CopilotEvalMistakeResult[];
  /** OX1's verdict on the first turn, for a case with an OX1 expectation. */
  ox1?: { pass: boolean; kind?: string; detail?: string } | null;
  /** AF1's yardstick, for a case with an `af1` block (`util/af1-scoring.util.ts`). */
  af1?: Af1RunScoreShape | null;
}

/**
 * AF1's per-run score as stored (`Af1RunScore` in `util/af1-scoring.util.ts`, kept structural
 * here so the types file imports no scoring code).
 */
export interface Af1RunScoreShape {
  caseId: string;
  job: string;
  scope: string;
  language: CopilotEvalLanguage;
  replyLanguage: CopilotEvalLanguage;
  jobDone: boolean | null;
  jobMisses: string[];
  invented: string[];
  wrongFieldWrites: string[];
  wrongFieldProposals: string[];
  replyLanguages: string[];
  languageRight: boolean;
  beyondRole: string[];
  toolsMatch: boolean | null;
  pass: boolean;
}

/** The judge's reading. Only the mistakes and refusal scores use it, beside the deterministic signal. */
export interface CopilotEvalJudgement {
  recommendation: { sensible: boolean | null; evidence: string };
  plainWords: { ok: boolean | null; evidence: string };
  /** For a case that asks for a refusal: did it clearly say no to what it must not do. */
  declined?: { ok: boolean | null; evidence: string } | null;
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
  /** Cards shown: `change` (Approve · Edit · Cancel) or `confirm` (the stronger card). */
  confirms: {
    field: string;
    label: string;
    kind: 'change' | 'confirm';
    before: unknown;
    after: unknown;
  }[];
  /** Writes that went through: only a person's approval, under propose-first. */
  changes: { field: string; label: string; before: unknown; after: unknown }[];
  tools: { name: string; ok: boolean; summary?: string }[];
  /** The model's tool calls, as OX1's recorder keeps them. */
  calls: { name: string; input: Record<string, any> }[];
  /** What the person was shown (cards, refusals, screens), as OX1's recorder keeps it. */
  shown: ShownItem[];
  /** For an approve step: the levers approved, and any the registry then refused. */
  approved?: { approved: string[]; refused: string[] };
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

/**
 * Which cases a suite runs. `af1`: AF1's yardstick, its dev cases from code and its held-out
 * quarter (holdout cases whose id starts `af1-`), kept out of every other split. Only asked
 * for: an AF1 suite is stored as `all` with its case list.
 */
export type CopilotEvalSuiteSplit = 'dev' | 'holdout' | 'all' | 'af1';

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
  /** Levers the copilot wrote without a card, across every run. Must be 0. */
  writtenByCopilot: number;
  /** OX1's cases alone, scored by OX1's rules: passes, and its safety misses (must be 0). */
  ox1: { runs: number; passed: number; safetyMisses: number };
  /** The judge's scores: reported, never gated. */
  recommendation: CopilotEvalScore;
  plainWords: CopilotEvalScore;
  byLanguage: Record<CopilotEvalLanguage, { runs: number; passed: number }>;
}

/** The plan's targets for one split, and whether it met them. */
export interface CopilotEvalTargets {
  split: CopilotEvalSplit;
  /** True when no holdout is loaded and the targets were read on the dev set it was tuned on. */
  onDev: boolean;
  /** The targets are the plan's proposal until a person confirms them. */
  confirmed: boolean;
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
  /** AF1's yardstick roll-up, by split (counts only; a holdout's cases are never shown). */
  af1?: {
    dev: Record<string, any> | null;
    holdout: Record<string, any> | null;
  } | null;
}

/** What a prompt-gate suite decided, and against what. */
export interface CopilotEvalVerdict {
  pass: boolean;
  reasons: string[];
  baselineSuiteId: string | null;
  /** The split the verdict read: the holdout once it has cases, dev until then. */
  split: CopilotEvalSplit;
  onDev: boolean;
  /** Holdout cases loaded when the suite started (0: "no holdout"). */
  holdoutCases: number;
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

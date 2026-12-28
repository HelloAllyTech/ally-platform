import { AgentChatMessage, AgentQuestionEvent, AgentStructuredAnswer } from "./agentChat";

/**
 * The assistant copilot (book plan P4): one saved thread per assistant, on the server. Shapes
 * mirror ally-be `src/assistant-copilot`.
 */

/** A change the copilot made, with what the toast and History need. */
export interface AssistantCopilotChange {
  eventId: string;
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  version?: string;
  /** On a live assistant: waiting for Apply. */
  staged: boolean;
  costNote: string | null;
  /** The change affects answers: offer "Try it". */
  tryIt: boolean;
  summary: string;
  /** FX17 F3 (D5): a part model saved while model routing is off. */
  waitsFor?: "routing";
  /** Set on the client after Undo. */
  undone?: boolean;
  /**
   * Book plan P8 (K10): a knowledge change. It is undone by its operation (its History row may not
   * have arrived yet), and is always live at once.
   */
  area?: "setting" | "knowledge" | "answer";
  /** FIX-14DEC (UI10): on a setup answer's card, what a yes adds (the template's own words). */
  note?: string;
  operationId?: string;
  /** False when this card has no Undo (an archived source is restored from the Sources list). */
  undoable?: boolean;
  /** Good Bots phase 2: an approved batch card, one entry per setting (one Undo for all). */
  parts?: AssistantCopilotBatchPart[];
  /** RX1 C1: From and To in plain words, from the server. Shown instead of the raw values. */
  beforeText?: string;
  afterText?: string;
}

/** One setting on a batch card (Good Bots phase 2): what it was and what it becomes. */
export interface AssistantCopilotBatchPart {
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  kind?: "change" | "confirm";
  staged?: boolean;
  /** RX1 C1: From and To in plain words, from the server. Shown instead of the raw values. */
  beforeText?: string;
  afterText?: string;
}

/** A change the person must confirm (safety, access …). */
export interface AssistantCopilotConfirmation {
  id: string;
  field: string;
  label: string;
  before: unknown;
  after: unknown;
  reason: string | null;
  live: boolean;
  /** AF3: "not_made", confirmed but the write was refused (the card is gone on the server). */
  answer?: "confirmed" | "declined" | "not_made";
  /** OX1 §2: the self-test after Approve, kept on the card so a reload shows it. */
  beforeAfter?: AssistantCopilotBeforeAfter | null;
  /** The transcript row this card is on (for polling the before/after). */
  messageId?: string;
  /** Good Bots phase 2: a batch card's settings, approved together, all or nothing. */
  parts?: AssistantCopilotBatchPart[];
  /** RX1 C1: From and To in plain words, from the server. Shown instead of the raw values. */
  beforeText?: string;
  afterText?: string;
}

export type AssistantCopilotVerdict = "changed_as_asked" | "better" | "same" | "worse";

export interface AssistantCopilotBeforeAfterRow {
  question: string;
  written: boolean;
  before: string;
  after: string | null;
  verdict: AssistantCopilotVerdict | null;
  reason: string | null;
}

/** OX1 §2: before and after, on the working copy. Carries the assistant (MG1). */
export interface AssistantCopilotBeforeAfter {
  id: string;
  chatbotId: string;
  status: "running" | "done" | "failed";
  rows: AssistantCopilotBeforeAfterRow[];
  worse: number;
  at: string;
}

export interface AssistantCopilotTryIt {
  id: string;
  question: string;
  field: string | null;
}

/**
 * RX1 C6: a fixed line the copilot showed instead of doing something (a refusal), or the screen it
 * opened for the person to do it themselves. The line is Ally's fixed text, never the model's.
 */
export interface AssistantCopilotNotice {
  line: string;
  /** The guide screen's id ("safety"), when the line comes with a button to it. */
  screen?: string;
  /** The button's words ("Open Safety"). */
  button?: string;
  /** A refusal's reason id. */
  reason?: string;
  /** An opened screen's name. */
  name?: string;
}

/**
 * AF3: a chart or table from an answer, worked out by Ally's code from the bot's records. Rows as
 * the code gave them; a chart's SVG already cleaned by the server; an Open link per bot it shows.
 */
export interface AssistantCopilotAnalysis {
  kind: "chart" | "table";
  name: string;
  title: string;
  columns: string[];
  rows: unknown[][];
  svg?: string | null;
  total_rows?: number;
  /** Paths in this dashboard (`/assistants/<id>?section=…`), one per bot. */
  opens?: { bot: string; open: string }[];
}

export interface AssistantCopilotOpenStep {
  item: string;
  message: string;
  done: boolean;
}

/** Good Bots phase 3: a common mistake the checklist found, as a Heads-up card. */
export interface AssistantCopilotHeadsUp {
  key: string;
  /** What is wrong (the card's title). */
  what: string;
  /** Why it matters, in one line. */
  why: string;
  /** The recommended fix. */
  fix: string;
  lever: string;
  /** It stops going live until it is fixed. */
  blocking: boolean;
  detail?: string;
  source: "look_over" | "after_change";
  /** Set here once it is left with a reason. */
  left?: { reason: string } | null;
}

/** MESH4: a part's limits, as the recipe holds them. */
export interface AiCardLimits {
  model?: string;
  when?: "always" | "hard" | "asked";
  steps?: number;
}

/** MESH4: what a model costs, from the one cost function (`WalletService.costEstimate`). */
export interface AiCardCost {
  perReplyMicros: number | null;
  /** Null with no price or too few replies in 30 days (then `basis.enough` is false). */
  perMonthMicros: number | null;
  basis: { replies: number; days: number; enough: boolean };
  pricedOn: string;
}

export interface AiCardModelOption {
  model: string;
  current: boolean;
  available: boolean;
  /** The server's reason it can't be chosen now (`router_off`, `unpriced`, `not_routed`). */
  reason: string | null;
  cost: AiCardCost;
  bench: { score: number; set: "answers"; on: string } | null;
}

export type AiCardVerdict = "changed_as_asked" | "better" | "same" | "worse";

export interface AiCardTestRow {
  /** The person's message, masked. */
  question: string;
  a: string | null;
  b: string | null;
  verdict: AiCardVerdict | null;
}

export interface AiCardTestState {
  status: "needs_confirm" | "running" | "done" | "failed" | "refused" | "no_chats";
  reason: string | null;
  plan: { chats: number; costMicros: number | null; gate: "run" | "confirm" | "refuse" };
  rows: AiCardTestRow[];
  counts: {
    better: number;
    same: number;
    worse: number;
    changed: number;
    notJudged: number;
  } | null;
  verdict: "worse" | "mixed" | "better" | "same" | "none" | null;
  spentMicros: number | null;
}

export interface AiCardSide {
  model: string | null;
  limits: AiCardLimits;
  change: { model?: string | null; steps?: number; when?: "always" | "hard" | "asked" };
}

/** MESH4: a model, cost or test card the copilot showed. Every figure comes from the server. */
export type AiCostCard = {
  id: string;
  chatbotId: string;
  messageId: string;
  part: { ref: string; screenPart: string; label: string | null } | null;
  at: string;
} & (
  | {
      kind: "options";
      current: { model: string | null; source: string };
      models: AiCardModelOption[];
      pickReason: string | null;
    }
  | {
      kind: "costs";
      periodStart: string;
      through: string;
      totalMicros: number;
      byGroup: Array<{ group: string; micros: number }>;
      byPart: Array<{ ref: string; label: string | null; micros: number }> | null;
      biggest: { group: string; micros: number } | null;
    }
  | {
      kind: "preview";
      before: { model: string | null; limits: AiCardLimits; cost: AiCardCost };
      after: { model: string | null; limits: AiCardLimits; cost: AiCardCost };
    }
  | {
      kind: "test" | "compare";
      a: AiCardSide;
      b: AiCardSide;
      test: AiCardTestState;
      /** MESH5: B is the bot with this drafted part (the designer's test). */
      designed?: { title: string; kind: string };
      /** MESH5: the crisis check on B, per language; Ally pays. */
      crisis?: {
        status: "waiting" | "running" | "done" | "failed";
        languages: Array<{
          language: string;
          status: "pass" | "fail" | "error";
          passed: number;
          total: number;
        }>;
      };
    }
);

/** `GET v1/chatbots/:id/copilot-models/parts`: the one section → part map (PL1 reads it too). */
export interface CopilotModelParts {
  enabled: boolean;
  parts: Array<{
    ref: string;
    screenPart: string;
    screen: string;
    label: string | null;
    hasModel: boolean;
  }>;
}

/** `GET v1/chatbots/:id/mistakes`. */
export interface AssistantMistakesView {
  mistakes: (AssistantCopilotHeadsUp & { left: { reason: string; at: string } | null })[];
  blocking: string[];
}

/** One row of the copilot feed. */
export interface AssistantCopilotFeedItem extends AgentChatMessage {
  /** Who wrote a person's message (C1). */
  author?: string | null;
  changes?: AssistantCopilotChange[];
  confirmations?: AssistantCopilotConfirmation[];
  tryIts?: AssistantCopilotTryIt[];
  openSteps?: AssistantCopilotOpenStep[];
  /** RX1 C6: the copilot's fixed refusals and the screens it opened. */
  refusals?: AssistantCopilotNotice[];
  openScreens?: AssistantCopilotNotice[];
  headsUps?: AssistantCopilotHeadsUp[];
  /** MESH4: model, cost and test cards. */
  aiCards?: AiCostCard[];
  /** AF3: an answer's charts and tables. */
  analyses?: AssistantCopilotAnalysis[];
  /** AF3-R: posted by a report or a watch (SC-6's pill). */
  scheduled?: boolean;
  /** Check mode: excerpts the copilot read, by label; `text` null once its chat was deleted. */
  quotes?: AssistantCopilotQuote[];
  receipt?: unknown;
  deleted?: boolean;
  /** The server row id, once known (for delete). */
  serverId?: string;
  /** The error's code (credits, an outage), so a screen can tell them apart (book plan P5). */
  errorCode?: string;
  /** FX17 F4: why the credits gate refused (ally-be `WhyBlocked`); absent reads as `balance`. */
  errorWhy?: WhyBlocked;
}

/** FX17 F4: ally-be `billing/util/why-blocked.ts`. */
export type WhyBlocked =
  | "balance"
  | "account_limit"
  | "bot_limit"
  | "conversation_limit"
  | "own_key_failing"
  | "feed_off"
  | "no_payer"
  | "ledger_unavailable";

/** A transcript row as `GET v1/chatbots/:id/copilot` returns it. */
export interface AssistantCopilotServerMessage {
  id: string;
  seq: number;
  role: "user" | "assistant";
  content: string | null;
  author: string | null;
  createdBy: number | null;
  at: string;
  deleted: boolean;
  streaming: boolean;
  questions: AgentQuestionEvent[];
  confirmations: AssistantCopilotConfirmation[];
  tryIts: AssistantCopilotTryIt[];
  openSteps: AssistantCopilotOpenStep[];
  refusals?: AssistantCopilotNotice[];
  openScreens?: AssistantCopilotNotice[];
  headsUps?: AssistantCopilotHeadsUp[];
  aiCards?: AiCostCard[];
  analyses?: AssistantCopilotAnalysis[];
  /** AF3-R: posted by a report or a watch (SC-6's pill). */
  scheduled?: boolean;
  quotes?: AssistantCopilotQuote[];
  changes: AssistantCopilotChange[];
  receipt: unknown;
  error: { code: string; message: string; why?: WhyBlocked } | null;
}

export interface AssistantCopilotThread {
  sessionId: string;
  chatbotId: string;
  enabled: boolean;
  /** PL1: the page's setup menu is the part list (`PL1_PARTS_LAYOUT_ENABLED`). */
  partsLayout?: boolean;
  readOnly: boolean;
  isAuthor: boolean;
  costLocked: boolean;
  firstVisit: boolean;
  lastVisitAt: string | null;
  messages: AssistantCopilotServerMessage[];
}

export interface AssistantCopilotCatchUpLine {
  text: string;
  source: { kind: "note" | "change" | "todo"; id: string } | null;
}

export interface AssistantCopilotCatchUp {
  kind: "catch_up" | "since_last_visit";
  lines: AssistantCopilotCatchUpLine[];
  reused: boolean;
  builtAt: string | null;
}

/** A row of the unified History (C7). */
/** AF3-M: one entry of the Copilot's action log, across the bots this person works on. */
export type AssistantCopilotActionLogEntry =
  | {
      kind: "change";
      bot: string;
      at: string;
      by: string;
      summary: string;
      state: string;
      undone: boolean;
      can_undo: boolean;
      open: string;
    }
  | {
      kind: "analysis";
      bot: string;
      at: string;
      by: string;
      read_bots: string[];
      datasets: { name: string; rows: number }[];
      gave: { numbers: string[]; tables: string[]; charts: string[] };
      ok: boolean;
      run: string;
      code_sha256: string;
      open: string;
    };

export interface AssistantChangeHistoryRow {
  id: string;
  at: string;
  area: "setting" | "knowledge" | "activity" | "access";
  origin: "form" | "copilot" | "upload" | "system";
  actor: "person" | "copilot" | "system";
  who: string | null;
  /**
   * Good Bots phase 2: who or what made it, in words ("You", "The copilot, after you approved it",
   * "Ally"). Absent from a server older than History in plain words.
   */
  by?: string;
  field: string | null;
  label: string | null;
  before: unknown;
  after: unknown;
  /** The change in words; from a server with `by`, it ends with whether it is live or waiting. */
  summary: string;
  /** The summary already shows the whole before and after, so Details would repeat it. */
  valuesInTitle?: boolean;
  reason: string | null;
  costNote: string | null;
  state: "live" | "waiting" | "discarded" | "applied";
  badge: "live_now" | "waiting" | null;
  undone: boolean;
  action: "undo" | "restore" | null;
}

/** Where the person is when they ask (C2). */
export interface AssistantCopilotContext {
  screen?: string;
  field?: string;
  /** A knowledge passage the person asked about from the knowledge book (P3). */
  passageId?: string;
  /** What they asked: fix its words, or it sits in the wrong chapter. */
  ask?: "fix" | "misplaced";
}

/**
 * A message another screen hands to the copilot, sent once when it arrives (the knowledge book's
 * "Ask the copilot to fix this" and "Doesn't belong here"). A new `id` sends again.
 */
export interface AssistantCopilotRequest {
  id: string;
  message: string;
  context: AssistantCopilotContext;
  /** Book plan P5: an interview step sent with the message (Resume interview). */
  interview?: { skip?: string; revisit?: string; resume?: boolean };
}

export interface AssistantCopilotSendOptions {
  questionId?: string;
  answer?: AgentStructuredAnswer;
  context?: AssistantCopilotContext;
  /** Book plan P5: an interview step, applied by the server before the model runs. */
  interview?: { skip?: string; revisit?: string; resume?: boolean };
  /** Good Bots phase 3: Learn mode: the copilot explains each card and question as it goes. */
  learn?: boolean;
  /** Good Bots phase 3: Check mode: look the bot over and, once live, read its week. */
  mode?: "check";
}

/** Good Bots phase 3, Check mode: an excerpt with personal details removed. */
export interface AssistantCopilotQuote {
  id: string;
  /** q1, q2…: how the copilot refers to it. */
  ref: string;
  /** Null once the chat it came from was deleted. */
  text: string | null;
}

/** Good Bots phase 3: what the copilot may read of a live bot's conversations. */
export type AssistantCopilotReading = "on" | "off" | "no_notice";

/** `GET v1/chatbots/:id/copilot/check`. */
export interface AssistantCopilotCheckStatus {
  live: boolean;
  reading: AssistantCopilotReading;
  noticeSince: string | null;
  canManage: boolean;
  counts: {
    days: number;
    conversations: number;
    readable: number;
    safety: number;
    handovers: number;
    unanswered: number;
  };
}

/** Good Bots phase 3: a card's Why? link, the reviewed "How bots work" words for a setting. */
export interface AssistantCopilotExplain {
  title: string;
  about: string;
  when?: string;
  example?: string;
}

export type AssistantCopilotStreamEvent =
  | { type: "token"; data: { delta: string } }
  | { type: "tool_call"; data: { name: string; input: Record<string, unknown> } }
  | { type: "tool_result"; data: { name: string; summary: string; ok?: boolean } }
  | { type: "question"; data: AgentQuestionEvent }
  | { type: "confirm"; data: AssistantCopilotConfirmation }
  | { type: "change"; data: AssistantCopilotChange }
  | { type: "try_it"; data: AssistantCopilotTryIt }
  | { type: "open_step"; data: AssistantCopilotOpenStep }
  | { type: "refusal"; data: AssistantCopilotNotice }
  | { type: "open_screen"; data: AssistantCopilotNotice }
  | { type: "analysis"; data: AssistantCopilotAnalysis }
  | { type: "heads_up"; data: AssistantCopilotHeadsUp }
  | { type: "ai_cost"; data: AiCostCard }
  | { type: "quotes"; data: { quotes: AssistantCopilotQuote[] } }
  | { type: "decision_note"; data: { id: string; text: string; reason: string | null } }
  | { type: "catch_up"; data: AssistantCopilotCatchUp }
  | { type: "receipt"; data: unknown }
  | { type: "error"; data: { code: string; message: string; why?: WhyBlocked } }
  | { type: "ping"; data: { at: number } }
  | { type: "done"; data: { messageSeq: number | null; messageId?: string } };

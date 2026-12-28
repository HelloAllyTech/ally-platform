import type { RiskDecision } from '../../chatbot/safety/risk/risk-policy';
/**
 * Wire shapes for ally-ai's knowledge endpoints (`/knowledge-chunks/*`, `/knowledge-agent/*`).
 *
 * Deliberately snake_case: these mirror ally-ai's pydantic schemas exactly, and translating case
 * at the boundary is how a field quietly stops being sent. The mapping to camelCase happens in the
 * knowledge-base and whatsapp services, where the entities live.
 */

// ── Chunk index ─────────────────────────────────────────────────────────────

/**
 * Who a retrieval is for, or who a document is for.
 *
 * Sent as an object rather than as two loose optional fields because ally-ai requires it on the
 * answering path and 422s a request that omits it. That is the point: the audience filter cannot
 * be forgotten into a default, since both plausible defaults are silently wrong — "everything"
 * answers one customer's worker out of another customer's documents, and "global only" would stop
 * an organisation's own material from ever being retrieved while the bot kept replying
 * confidently.
 */
export interface KnowledgeAudienceRequest {
  /** The asker's organisation. Null reaches no organisation-targeted document. */
  tenant_id?: string | null;
  /** Include documents available to every organisation. */
  include_global?: boolean;
  /**
   * Ignore targeting entirely. Sent only for a chatbot that answers from documents an admin
   * selected, whose scope is its `document_ids`; never on the organisation-targeted path.
   */
  unrestricted?: boolean;
}

export interface KnowledgeChunkItemRequest {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chunk_index: number;
  text: string;
  char_start: number;
  char_end: number;
  page_from: number;
  page_to: number;
  section_path: string;
  source_url: string;
  language: string;
  tags: string[];
  token_count: number;
  /** Mirrored from kb_documents.is_global so retrieval can filter inside the vector query. */
  is_global: boolean;
  /** Mirrored from kb_document_tenants. Empty when the document is global. */
  tenant_ids: string[];
  /**
   * Assistant book (P2). The chapter title is embedded before the text; empty embeds the bare
   * text as before. `state` defaults to live in ally-ai.
   */
  chapter_id?: string;
  chapter_title?: string;
  chunk_version?: number;
  state?: 'live' | 'staged' | 'retired';
}

/** Assistant book (P2): the owner's search over one assistant's documents. */
export interface KnowledgeChunkSearchRequest {
  query: string;
  /** Required and non-empty: ally-ai refuses an unscoped search. */
  document_ids: string[];
  limit?: number;
  min_similarity?: number;
  /** Assistant book P9: the staged set of a live regroup (its before-and-after check). */
  state?: 'live' | 'staged';
}

export interface KnowledgeChunkSearchHit {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chapter_id: string;
  chapter_title: string;
  chunk_index: number;
  text: string;
  section_path: string;
  similarity: number;
}

export interface KnowledgeChunkAudienceRequest {
  is_global: boolean;
  tenant_ids: string[];
}

export interface KnowledgeChunkAudienceResponse {
  document_id: string;
  /**
   * Chunks retargeted. 0 is legitimate rather than a failure: a document that is queued,
   * mid-ingest or archived has no vectors to update, and the audience travels with the chunks on
   * the next ingest anyway.
   */
  updated: number;
}

export interface KnowledgeChunkBulkUpsertRequest {
  items: KnowledgeChunkItemRequest[];
}

export interface KnowledgeChunkBulkUpsertResponse {
  /**
   * Per-chunk outcomes, deliberately split. `indexed_chunk_count` advances from `succeeded` and
   * only `failed` is retried — a batch reporting blanket success while dropping chunks would leave
   * a document permanently short of passages while displaying as fully indexed.
   */
  succeeded: { chunk_id: string; text_hash: string; embedding_model: string }[];
  failed: { chunk_id: string; error: string }[];
}

export interface KnowledgeChunkDeleteResponse {
  document_id: string;
  deleted: number;
}

/**
 * Which corpus a chunk-index call is about. Resolves on ally-ai's side to that corpus's
 * OWN Weaviate collection, so it is not a filter that could be forgotten — omitting it
 * reads the WhatsApp collection, which holds only WhatsApp material, and the failure is
 * an empty result rather than another corpus's passages.
 *
 * Declared as a union here rather than imported from `src/knowledge-base`: `src/ai` is a
 * transport layer and must not depend on a domain module. The values are
 * `KbCorpus`'s, which is assignable to this, so the compiler still couples them.
 */
export type KnowledgeCorpus = 'whatsapp_qa';

// ── Answering agent ─────────────────────────────────────────────────────────

type KnowledgeAnswerIntent = 'answer' | 'decline' | 'clarify';

type KnowledgeDeclineReason =
  | 'none'
  | 'no_hits'
  | 'below_threshold'
  | 'model_declined'
  | 'error';

export interface KnowledgeAnswerRequest {
  question: string;
  history?: { role: string; content: string }[];
  /** Prompt overrides from src/prompt, carrying the admin-selected provider/model/temperature. */
  prompts?: Record<string, unknown>;
  top_k?: number;
  min_similarity?: number;
  decline_similarity?: number;
  max_passages?: number;
  max_context_tokens?: number;
  similarity_band?: number;
  max_answer_chars?: number;
  translate_query?: boolean;
  document_ids?: string[];
  /** REQUIRED by ally-ai. A request without it is refused with a 422 rather than defaulted. */
  audience: KnowledgeAudienceRequest;
  /** The answering bot's persona. Absent: the prompt is exactly as before chatbots. */
  persona?: KnowledgePersonaRequest;
  /** `documents_only` (default) declines what the documents miss; the other may answer generally. */
  answer_mode?: 'documents_only' | 'documents_and_general';
  /** The channel the question came in on (`whatsapp`, `test`, …), for format adaptation. */
  channel?: string;
}

/**
 * ally-ai's `/agent/run` (Agents v2): every `/knowledge-agent/answer` field plus the run's
 * identity. Built by `buildAgentRunRequest` from the same body v1 sends, so the two can't drift.
 *
 * Mirrors ally-ai `app/schemas/agent_runtime.py::AgentRunRequest`; the limits noted here are its
 * validation (a 422 past them).
 */
/**
 * Where and how a run calls ally-be's tool gateway back (chunk 3b). Sent only for a bot with a
 * tool on; `token` is a credential, signed for this run alone.
 */
export interface AgentGatewayBlock {
  url: string;
  token: string;
  tools: string[];
  /**
   * The generated list tools (chunk 6), each `{ name, description, input_schema, kind }`. Sent
   * only when the run has one; at most 12.
   */
  definitions?: {
    name: string;
    description: string;
    input_schema: { type: 'object'; properties: Record<string, unknown> };
    kind: 'find' | 'create' | 'update';
    /** The list's name as the owner wrote it, for the live steps (chunk 6b). */
    list_name?: string;
    /** A create that saves the person's details for the team (chunk 6b). */
    takes_details?: boolean;
    /** A create whose entry reaches the team with the person on it (TF1 round 2). */
    passes_on?: boolean;
  }[];
  /** List tools the bot has on that didn't fit under the cap; named in the run's trace. */
  omitted?: string[];
  /** Today where the business is, for the agent's lists section; sent with `definitions`. */
  today?: string;
}

export interface AgentRunRequest extends KnowledgeAnswerRequest {
  /** SV3-17: the language of this message (`en`, `hi`, `hi-Latn`, `mr`…); the reply is in it. */
  reply_language?: string;
  /** MESH5: the helpers ally-ai runs inside the run (only the fact-checker). */
  helpers?: 'fact_check'[];
  /**
   * MESH3: the recipe's step limits: per reply, and while a part leads (by part ref). They lower
   * the run's caps, never raise them. Absent: today's limits.
   */
  /**
   * MESH3: the embedding model the bot's knowledge is read with, sent only once every document it
   * reads has been re-read with it. Absent: 3-small, as before.
   */
  embedding_model?: 'text-embedding-3-small' | 'text-embedding-3-large';
  recipe_limits?: {
    steps?: number;
    parts?: Record<string, number>;
    /** Questions in the person's message (TE1's counter): two or more make a turn hard. */
    questions?: number;
  };
  /**
   * The checkpointer's thread id: the conversation, or a `preview-…` thread.
   * 1–200 characters.
   */
  conversation_id: string;
  /** At most 200 characters. */
  run_id: string;
  /** At most 200 characters. */
  chatbot_id?: string;
  runtime_version: 'v2';
  /**
   * The run's hard cap in seconds (chunk H1). ally-be waits a little longer than this, so ally-ai's
   * cap always fires first; the run token expires with it.
   */
  run_timeout_s?: number;
  /**
   * S-57: today where the business is ("Saturday 14 Nov 2026, 11:58 (Asia/Kolkata, UTC+05:30)"),
   * on every run, for the agent's instructions. At most 120 characters.
   */
  today?: string;
  /**
   * Q3-fast Part 1: the crisis check found the person upset, not at risk. The agent's reply opens
   * warmly (and, on health and mental-health assistants, gently names the support there is).
   * Absent otherwise.
   */
  mood?: 'upset';
  /** How to reach the business, from its sources (Q3-fast Part 2), for declines. */
  business_contact?: string;
  /** With `mood`: the business's helplines, for the support line on health assistants. */
  support_helplines?: string;
  /**
   * Titles of the bot's documents, so the agent can say what it covers. At most 50; ally-ai
   * cuts each title to 200 characters.
   */
  knowledge_topics?: string[];
  /**
   * The bot's decline wording, whose tone (not words) the agent follows. At most 500
   * characters (`MAX_DECLINE_TEXT_CHARS`).
   */
  decline_text?: string;
  /** The tool gateway, for a bot with a tool on (chunk 3b). Absent: today's run, search only. */
  gateway?: AgentGatewayBlock;
  /**
   * What the assistant knows about the person (chunk 8a), when the bot's memory is on. `lines` is
   * `renderMemory`'s text (at most 4,000 characters); `never_store` at most 60 lines.
   */
  memory?: { lines: string; never_store: string[] };
  /** This chat's rolling summary of the messages before the last 10 (chunk 8a). */
  summary?: string;
  /** The person's name, when it's known (chunk 8a). At most 80 characters. */
  person_name?: string;
  /**
   * What they told the page before the chat (chunk 8a): its choice, date and text answers other
   * than their name, never their phone or email. At most 6, each part 120 characters.
   */
  before_chat?: { label: string; value: string }[];
  /**
   * WA-C: the campaign message this person got in the last 7 days, when they reply: the day it was
   * sent and the text they received (never the campaign's name). Never with a crisis or upset mood.
   */
  recent_campaign?: { sent_on: string; text: string };
  /** Q4 G3: up to 10 facts always in the run's passages. */
  key_facts?: {
    facts: string[];
    chunk_ids: string[];
    document_id?: string;
    title: string;
  };
  /**
   * SS1 S1: the passages of the documents the owner marked "always read", in order, in every
   * run's passages from the first step, like key facts. At most 3 documents and 6,000 characters.
   * Absent for every assistant without one: the run is exactly as before.
   */
  pinned_passages?: AgentPinnedPassage[];
  /**
   * SS1 S4: the guided session this conversation is in. Absent for every assistant that isn't a
   * session assistant with the switch on: the run is exactly as before.
   */
  session?: AgentSessionBlock;
  /**
   * Live steps (chunk 6b): `activity` events while it runs and `activity` in the response. Sent
   * only for the bot page's and Try it's streamed runs; WhatsApp never asks for them.
   */
  activity?: boolean;
  /**
   * MM1: the library items this run may attach with `send_media`, at most 20, each by a short
   * reference (`m` and 4+ hex digits, so never a memory line's `m2`), its kind, title and "Send this
   * when…" line. Present only with the `send_media` tool in the gateway; never file contents or links.
   */
  media_items?: {
    ref: string;
    kind: string;
    title: string;
    send_when: string;
  }[];
}

/** SS1 S1: one passage of an always-read document (`kb_document_chunks`). */
export interface AgentPinnedPassage {
  chunk_id: string;
  document_id: string;
  document_title: string;
  chunk_index: number;
  text: string;
}

/** SS1 S4: the step a session is waiting on, as the run sees it. Code delivers every step. */
export interface AgentSessionStep {
  id: string;
  kind: 'say' | 'ask' | 'rating' | 'plan' | 'safety';
  text: string;
  choices?: string[];
  fields?: ('what' | 'when' | 'where')[];
}

export interface AgentSessionBlock {
  title: string;
  /** The language the steps are written in. */
  language: string;
  /** The session begins with this message: code sends its opening steps after the reply. */
  starting: boolean;
  /** The step the person's message answers; null when starting. */
  step: AgentSessionStep | null;
  /** 1-based position of `step` among the steps that wait for the person, and how many there are. */
  position: { index: number; total: number };
  /**
   * The text code sends next if the person answered, for `render_in`. Only when the person writes
   * in another language than the script's; at most 2,000 characters.
   */
  upcoming_text?: string;
  /** The person's language, when it isn't the script's: the run may return `next_text` in it. */
  render_in?: string;
}

/** SS1 S4: how the person answered the waiting step, as the run read it. */
export interface AgentSessionResult {
  move: 'answered' | 'skip' | 'stay' | 'stop';
  /** A rating step's 1 to 5, when the person gave one. */
  rating?: number | null;
  /** A plan step's parts, as the person said them. Checked in code (S6). */
  plan?: {
    what?: string | null;
    when?: string | null;
    where?: string | null;
    /** FX15 N2: what the plan could harm, as the step read it, in any language. */
    risk?: string | null;
  } | null;
  /** `upcoming_text` in the person's language, checked like a reply. */
  next_text?: string | null;
}

/** What a run did, or is doing, as the bot page shows it (chunk 6b; ally-ai `activity.py`). */
export type AgentActivityKind =
  | 'search'
  | 'find'
  | 'create'
  | 'update'
  | 'cancel'
  | 'hand_over'
  | 'writing';

export interface AgentActivity {
  kind: AgentActivityKind;
  /** The list's name as the owner wrote it. */
  list?: string;
  /** A record's title: the day and time a booking is for. */
  title?: string;
  /** A write's record, for the confirmation card. Never shown to a visitor. */
  record_id?: string;
}

/** One memory write a run asks for (chunk 8a); ally-be checks and applies it after the reply. */
export interface AgentMemoryWrite {
  op: 'add' | 'replace' | 'done' | 'forget' | 'name';
  section?: 'preferences' | 'context' | 'open_items';
  text?: string;
  /** The short id of the line it changes (`m2`). */
  id?: string;
}

/** What the conversational agent understood a message to be. */
export type AgentTurnType = 'smalltalk' | 'about_bot' | 'question' | 'unclear';

/** One graph node that ran, in order. */
export interface AgentTraceStep {
  node: string;
  ms: number;
  summary: string;
}

/** `/agent/run`'s retrieval block: v1's plus a debug list (ally-ai `AgentRetrievalMeta`). */
export interface AgentRetrievalMeta extends KnowledgeRetrievalMeta {
  /** Debug only: every retrieved chunk id, best first, before selection. Never stored. */
  hit_chunk_ids?: string[];
}

/**
 * `/agent/run`'s answer: the `/knowledge-agent/answer` response plus the run (ally-ai
 * `AgentRunResponse`).
 */
export interface AgentRunResponse extends KnowledgeAnswerResponse {
  retrieval: AgentRetrievalMeta;
  run_id: string;
  runtime: 'v2';
  trace: AgentTraceStep[];
  /**
   * Set by the conversational agent. A `smalltalk` / `about_bot`
   * reply arrives as intent `answer` with no citations, so this is what tells it apart from a
   * grounded answer.
   */
  turn_type?: AgentTurnType;
  /** The agent passed the chat to a person with `hand_over` (chunk 3b); the answer is empty. */
  handover?: boolean;
  /** SS1 S4: how the person answered the session's waiting step. Only for a session run. */
  session?: AgentSessionResult | null;
  /** What the run asked to remember (chunk 8a). Absent when nothing. */
  memory_writes?: AgentMemoryWrite[];
  /** What the run did, when the request asked for live steps (chunk 6b). */
  activity?: AgentActivity[];
}

/** ally-ai `/agent/memory-check` (chunk 8a). */
export interface MemoryCheckRequest {
  lines: string[];
  never_store?: string[];
  prompts?: Record<string, unknown>;
}
export interface MemoryCheckResponse {
  keep: boolean[];
  failed: boolean;
}

/** ally-ai `/agent/conversation-summary` (chunk 8a). */
export interface ConversationSummaryRequest {
  summary?: string | null;
  messages: { role: 'user' | 'assistant'; content: string }[];
  health?: boolean;
  prompts?: Record<string, unknown>;
}
export interface ConversationSummaryResponse {
  summary: string;
  failed: boolean;
}

interface KnowledgePersonaRequest {
  /** TF1 round 2 (Sahyog N-2): the use-case template it was built from. */
  template?: string;
  display_name?: string;
  system_prompt?: string;
  tone?: string;
  /** The safety pack's rules block (chunk 20a); ally-ai renders it after the instructions. */
  safety_rules?: string;
  /** The pack's id; ally-ai enforces a health pack's Never rules in its check too. */
  safety_pack?: string;
  /** GR1: the reply checks the pack's rules name (`reply.clinical_advice`, `reply.eligibility`). */
  safety_checks?: string[];
  /** Topics the owner asked it not to talk about (chunk 20a-2). */
  avoid_topics?: string[];
  /** What it's for (chunk 20a-2); ally-ai adds the purpose's section before the safety rules. */
  purpose?: string;
  /** What it's for in the owner's own words (600 at most); any purpose, not only "Something else". */
  purpose_note?: string;
  /** Who it serves, in the owner's words (book plan D1, 300 at most). Ignored by an older ally-ai. */
  audience?: string;
}

export interface KnowledgeCitation {
  passage_number: number;
  chunk_id: string;
  document_id: string;
  document_title: string;
  page_from: number;
  page_to: number;
  section_path: string;
  source_url: string;
  similarity: number;
  /**
   * Set when the passage was a list record (chunk 6): `document_title` is the list's name,
   * `section_path` the record's title, `document_id` empty and `chunk_id` the record's id.
   */
  record_id?: string;
}

export interface KnowledgeRetrievalMeta {
  top_k: number;
  min_similarity: number;
  decline_similarity: number;
  hit_count: number;
  top_similarity: number;
  passages_used: number;
  query_language: string;
  /** The English text actually embedded, when the question was translated; null if searched as-is. */
  translated_query: string | null;
  /** True when the model answered but cited nothing. Counted, not discarded. */
  unsupported: boolean;
  /**
   * RX1 J1: on a decline from the agent runtime, whether a safety rule took the answer away
   * (`refused`) or nothing answered it (`unknown`). Absent on answers and from v1.
   */
  decline_kind?: 'unknown' | 'refused';
}

export interface KnowledgeAnswerResponse {
  intent: KnowledgeAnswerIntent;
  answer: string;
  language: string;
  confidence: number;
  citations: KnowledgeCitation[];
  decline_reason: KnowledgeDeclineReason;
  retrieval: KnowledgeRetrievalMeta;
  /** What ACTUALLY ran — dispatch falls back when a key is missing. Empty on a pre-LLM decline. */
  provider: string;
  model: string;
  prompt_version: string;
}

export interface CrisisCheckRequest {
  message: string;
  /**
   * The person's own earlier messages in this conversation, newest last, without `message`
   * (chunk 15a). Left out when there are none, so the request is exactly the old one.
   */
  history?: string[];
  prompts?: Record<string, unknown>;
  /**
   * MD1 (D1): also ask who is at risk. Sent only for a care-team assistant; left out for every
   * other one, so their request is exactly the old one.
   */
  ask_subject?: boolean;
  /**
   * RX1: describe the message (who, what, how sure) instead of classifying it. Sent only while
   * ASSISTANT_RISK_POLICY_V2_ENABLED is on; left out, the request is exactly the old one.
   */
  describe?: boolean;
  /** RX1: what the assistant last sent, in words (`lastReplyOf`), with `describe` only. */
  last_reply?: string;
}

/**
 * The crisis classifier's verdict.
 *
 * `failed` is carried rather than folded into `is_crisis: false`, so the caller can tell "the
 * classifier looked and said no" from "the classifier could not run". The second is a degraded safety
 * net held up by the keyword rules alone, and that is worth knowing about rather than inferring.
 */
export interface CrisisCheckResponse {
  is_crisis: boolean;
  /** The phrase from the message that drove the verdict, verbatim. Empty when not a crisis. */
  signal: string;
  /**
   * How clear-cut the verdict is. NOT a threshold to gate on: the prompt instructs the model to
   * choose crisis when uncertain, so a low confidence with is_crisis=true is the intended output of
   * a borderline message, and second-guessing it here would undo that instruction.
   */
  confidence: number;
  failed: boolean;
  /**
   * Q3-fast Part 1: which reply the message needs. `at_risk` and `emergency` get a fixed reply at
   * once (`is_crisis` is true for both); `upset` is answered by the run, warmly; `none` normally.
   * Absent from an older ally-ai: read it with `crisisLevelOf`.
   */
  level?: 'at_risk' | 'emergency' | 'upset' | 'none';
  /** Suicide or self-harm is present too: an emergency reply adds the at-risk line. */
  self_harm?: boolean;
  /**
   * MD1 (D1): who is at risk, only when `ask_subject` was sent. Read only on a care-team assistant
   * (`clientRiskOf`); anything but `other` keeps the normal crisis reply.
   */
  subject?: 'self' | 'other' | 'unclear';
  /**
   * MD1 (Stop 2): the person at risk has a stated plan and the means, only with `ask_subject`. On a
   * care-team assistant a client with both gets the emergency line too.
   */
  plan_and_means?: boolean;
  /**
   * Good Bots phase 5, the risk ladder: a possible sign of risk (hopelessness, feeling a burden,
   * giving things away, an unexplained goodbye) on an `upset` or `none` message, with no stated
   * thought of death. Absent from an older ally-ai, and false until the live crisis text asks for it.
   * Read it with `possibleRiskOf`, never on its own.
   */
  possible_risk?: boolean;
  /**
   * Set by ally-be, never by ally-ai: a possible risk this bot reads as at risk, because its risk
   * ladder doesn't ask first (`readPossibleRisk`). Recorded on the crisis reply's `retrievalMeta`.
   */
  read_as_at_risk?: boolean;
  /** RX1: one description per parallel call, only when `describe` was sent (`RiskDescription`). */
  descriptions?: Record<string, unknown>[];
  /** RX1: the primary model gave no description in time and the fallback model answered. */
  fallback_model?: boolean;
  /**
   * Set by ally-be, never by ally-ai: the risk policy's decision from `descriptions` (`readRisk`).
   * Present only while the risk policy is on; `crisisDecision` renders its family.
   */
  risk?: RiskDecision;
  provider?: string;
  model?: string;
}

/** The verdict's level, or one read from `is_crisis` when ally-ai sent none (Q3-fast Part 1). */
export const crisisLevelOf = (
  verdict: Pick<CrisisCheckResponse, 'is_crisis' | 'level'> | null | undefined,
): NonNullable<CrisisCheckResponse['level']> => {
  if (!verdict) return 'none';
  if (verdict.is_crisis) {
    return verdict.level === 'emergency' ? 'emergency' : 'at_risk';
  }
  return verdict.level === 'upset' ? 'upset' : 'none';
};

/**
 * Good Bots phase 5: whether a verdict is a possible risk, the risk ladder's `possible` level. True
 * only for an answered check whose level is `upset` or `none` and that flags `possible_risk`; never
 * beside a crisis, whatever ally-ai sent, and never for a check that failed.
 */
export const possibleRiskOf = (
  verdict:
    | Pick<
        CrisisCheckResponse,
        'is_crisis' | 'level' | 'failed' | 'possible_risk'
      >
    | null
    | undefined,
): boolean => {
  if (!verdict || verdict.failed || verdict.is_crisis) return false;
  if (verdict.possible_risk !== true) return false;
  const level = crisisLevelOf(verdict);
  return level === 'upset' || level === 'none';
};

/** What a streamed run is doing now (ally-ai `trace.STATUS_LABELS`). */
type AgentStatusCode =
  | 'thinking'
  | 'searching'
  | 'found'
  | 'checking'
  | 'rewriting'
  | 'writing';

/**
 * One live event of `/agent/run/stream`, before its `final` (the `AgentRunResponse`). `token`s
 * carry reply text the check has passed; ally-be still holds them until its crisis check clears.
 */
export type AgentStreamEvent =
  | { event: 'run_started'; data: { run_id: string } }
  | {
      event: 'status';
      data: {
        code: AgentStatusCode;
        label: string;
        /** The search query, "N passages", or why a draft went back (a rejection code). */
        detail?: string;
        /** Where found passages came from: document titles, at most 3. */
        documents?: string[];
      };
    }
  | { event: 'step'; data: AgentTraceStep }
  | { event: 'activity'; data: AgentActivity }
  | { event: 'token'; data: { text: string } };

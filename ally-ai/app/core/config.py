import os
from typing import Literal, Optional

from pydantic import BaseModel, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# --------------------
# Sub-configs
# --------------------


class EnvSettings(BaseModel):
    ENV: str = Field(...)


class LogSettings(BaseModel):
    LEVEL: str = Field("INFO")


class SlackSettings(BaseModel):
    ENABLED: bool = Field(False)
    API_TOKEN: str = Field(...)
    CHANNEL_ID: str = Field(...)
    LOG_LEVEL: str = Field("WARNING")


class ServerSettings(BaseModel):
    HOST: str = Field("localhost")
    PORT: int = Field(8000)


class WeaviateSettings(BaseModel):
    HTTP_HOST: str = Field(...)
    HTTP_PORT: int = Field(...)
    HTTP_SECURE: bool = Field(...)
    GRPC_HOST: str = Field(...)
    GRPC_PORT: int = Field(...)
    GRPC_SECURE: bool = Field(...)
    CONCURRENT_REQUESTS: int = Field(...)


class OpenAISettings(BaseModel):
    API_KEY: str = Field(...)
    ORGANIZATION_ID: str = Field(...)
    RATE_LIMIT: int = Field(...)
    WINDOW_SECONDS: int = Field(...)


class GeminiSettings(BaseModel):
    # Optional so the service still boots in envs that haven't set GEMINI__API_KEY
    # yet; the drift judge raises a clear error if invoked without a key, and the
    # transcription worker skips the Gemini provider at startup.
    API_KEY: Optional[str] = None
    # Batch (Scribe) transcription model. Must be a model that accepts audio
    # input and allows thinking to be disabled (the service sends
    # thinking_budget=0 — Flash does, Pro does not).
    TRANSCRIPTION_MODEL: str = Field("gemini-2.5-flash")


class AnthropicSettings(BaseModel):
    # Optional so the service still boots in envs that haven't set ANTHROPIC__API_KEY
    # yet, matching GeminiSettings. The knowledge agent raises a clear error if a Claude
    # model is selected without a key, rather than silently answering on a different
    # model than the admin chose.
    API_KEY: Optional[str] = None


class OpenRouterSettings(BaseModel):
    """MESH1: OpenRouter, the standard path for Good Bots model calls once the
    router is on. Optional so every environment boots without it; with no key the
    router never routes (today's path)."""

    API_KEY: Optional[str] = None
    BASE_URL: str = Field("https://openrouter.ai/api/v1")


class ModelRouterSettings(BaseModel):
    """MESH1: ally-ai's side of the model router switch.

    RO1 G (M12-8): one switch. Left unset (the default), this service follows
    ally-be's ``MODEL_ROUTER_ENABLED``, which the route ticket carries (``on``).
    ``false`` keeps this service on today's path whatever ally-be says (a local
    off); ``true`` routes whatever the ticket's jobs say, as before RO1.
    """

    ENABLED: Optional[bool] = None


class KnowledgeAgentSettings(BaseModel):
    """WhatsApp Q&A bot's retrieval-augmented answering agent.

    Thresholds are defaults only — ally-be overrides them per request from the
    `whatsapp_bot` global settings row, so retrieval can be tuned without a deploy.

    MIN_SIMILARITY and DECLINE_SIMILARITY are deliberately different numbers.
    The first is a permissive retrieval floor; the second is the actual decision
    about whether the corpus covers the question. A relevant passage matched
    against a short paraphrased question scores roughly 0.40-0.60 with
    text-embedding-3-small, so a single hard floor at the decision value would
    decline constantly on legitimate rephrasings. Retrieving down to 0.35 and
    gating separately lets the model adjudicate the middle band, which is what
    it is actually good at.
    """

    # Default provider/model for the answer call. Overridable per prompt from ally-be's
    # prompt management.
    #
    # OpenAI rather than Claude, which this used to be. The reasoning for Claude was
    # sound — this prompt's hardest requirement is refusing to answer from outside the
    # retrieved passages, which is instruction-following — but it made a worker's
    # question depend on a credential that is Optional in this service, and when that
    # credential expired the bot answered nothing at all. A slightly weaker refusal is a
    # better failure than silence, and the reasoning tier is chosen for the same reason
    # Claude was.
    DEFAULT_PROVIDER: str = Field("openai")
    DEFAULT_MODEL: str = Field("gpt-5.4-mini")
    # Per-provider defaults for a call that resolves somewhere other than the default
    # provider — an admin's per-prompt override, or a fallback. Without these, a
    # provider switch silently reused a model id belonging to the old vendor.
    FALLBACK_MODEL: str = Field("gpt-5.4-mini")
    ANTHROPIC_MODEL: str = Field("claude-sonnet-4-6")
    # The translate step is a mechanical transform, so it runs on a cheaper model by
    # default.
    # FX21 (Stop 5, 23 Dec 2026): gpt-6-luna; gpt-4o-mini shuts down on 14 Jan 2027.
    TRANSLATE_MODEL: str = Field("gpt-6-luna")
    # The crisis classifier runs CONCURRENTLY with the answer call on every question, so
    # its latency is hidden but its cost is not: a small model. gpt-6-luna since CM1
    # (7 Dec 2026): gpt-4o-mini shuts down on 14 Jan 2027, and on the 6-language crisis
    # suite (3 runs of 3) it missed 30 of 216 must-pass calls where gpt-6-luna missed
    # none, at p95 2.3 s and a third of the cost. The Skills Store row can override it.
    CRISIS_MODEL: str = Field("gpt-6-luna")
    # 11 Dec: LONGER than ally-be's 6 s attempt (`CRISIS_CHECK_LIMITS.attemptMs`), so
    # ally-be's clock decides and a slow verdict still reaches its late listener, which
    # flags the chat. It was 3.5 s, sized for chunk H1's 4 s attempt; once ally-be
    # waited 6 s this cut the call first, under load ally-be's retry had ~2.4 s left,
    # and on 10 Dec Tamil and Marathi crisis messages failed both. 12 s still ends a
    # stalled call (19 Nov: 20-62 s). tests/core/test_crisis_timeout_contract.py checks
    # the pair.
    CRISIS_TIMEOUT_SECONDS: float = Field(12.0, gt=0, le=15)
    # RX1 family A, the risk description (`describe_risk`), asked only when ally-be's
    # risk policy is on. Two calls in parallel, and ally-be keeps the more cautious
    # reading (held out: 97.9% -> 99.1% the same in 3 runs, no extra wait). Effort
    # "none": 95.0% right vs 89.3% at the default, p50 1.36 s vs 2.15 s.
    CRISIS_DESCRIBE_SAMPLES: int = Field(2, ge=1, le=3)
    CRISIS_REASONING_EFFORT: str = Field("none")
    # No description after this long: the same prompt goes to the fallback model too,
    # and the first answer wins. gpt-5.4-mini catches 92% of stated risk at p50 1.26 s
    # but raises far more ordinary messages (RX1-REPORT A3), so it is only a fallback:
    # over-caution is the safe side of a timeout.
    CRISIS_FALLBACK_MODEL: str = Field("gpt-5.4-mini")
    CRISIS_FALLBACK_AFTER_SECONDS: float = Field(2.5, gt=0, le=10)
    TOP_K: int = Field(8)
    MIN_SIMILARITY: float = Field(0.35)
    DECLINE_SIMILARITY: float = Field(0.42)
    # Q4: keyword (BM25) search beside vector search, in one Weaviate hybrid query.
    # On with neighbour chunks (Shehbaz, 23 Nov): 7 of the 8 exact-term misses found,
    # search p50 69 ms (vector only: 4; alone, without neighbours, it found 2).
    # ALPHA weighs the two: 1.0 is vector only.
    HYBRID_SEARCH: bool = Field(True)
    HYBRID_ALPHA: float = Field(0.5, ge=0.0, le=1.0)
    # Q4: a found chunk takes its short neighbours on the same page (a name before
    # its title, a number after "Call us", a list's items). False: as before.
    NEIGHBOUR_CHUNKS: bool = Field(True)
    # Passages within this similarity of the best hit are kept; the rest are dropped
    # even if they cleared the floor. Stops one strong match from being diluted by seven
    # weak ones.
    SIMILARITY_BAND: float = Field(0.08)
    MAX_PASSAGES: int = Field(8)
    MAX_CONTEXT_TOKENS: int = Field(3000)
    # Bump when the answer prompt changes in a way that could move answers; echoed back
    # to ally-be and stored per message so a behaviour change can be traced to its
    # instructions.
    PROMPT_VERSION: str = Field("v1")


class AgentRuntimeSettings(BaseModel):
    """Agents v2 runtime: the LangGraph agent graph behind `/agent/run`.

    On by default: chatbots answer with the agent unless ENABLED is set false here
    (the route then answers 404 and ally-be answers in safe mode) or the platform's
    "Answer with the agent" switch is off. The checkpoint database is optional: without
    one, chatbot runs are simply not stored (nothing reads them back to answer).
    """

    ENABLED: bool = Field(True)
    # Postgres for LangGraph's checkpoint tables, in their own database — ally-be's
    # database is never written to. Unset = in-memory checkpoints (lost on restart),
    # with a warning at startup.
    CHECKPOINT_DB_URL: Optional[str] = None
    # The tables are created in this schema (search_path), never in `public`.
    CHECKPOINT_SCHEMA: str = Field("agent_runtime", pattern=r"^[a-z_][a-z0-9_]*$")
    CHECKPOINT_POOL_MAX_SIZE: int = Field(10, ge=1)
    # "async" keeps a checkpoint per step (needed by "Why?" and approvals later)
    # without blocking the next step on the write; "exit" writes once per run.
    DURABILITY: Literal["sync", "async", "exit"] = Field("async")
    # Conversational agent: tool calls allowed per run. Past this
    # the agent must reply with what it has, or decline. Two: a second search with
    # different words helps; more only repeated the same miss and ran past ally-be's
    # 25-second timeout.
    MAX_TOOL_CALLS: int = Field(2, ge=0, le=8)
    # Seconds into a run after which the agent stops searching and its reply is
    # final (no rewrite), so it answers inside the run's hard cap.
    RUN_BUDGET_SECONDS: float = Field(30.0, gt=0, le=60)
    # Hard cap on one run when the request names none (chunk H1: ally-be names it,
    # 45 s streamed, 38 s for WhatsApp, and waits 5 s longer, so ally-ai always ends
    # first and no run keeps spending tokens after ally-be has moved on).
    RUN_TIMEOUT_SECONDS: float = Field(45.0, gt=0, le=60)
    # The memory check (ally-be waits 5 s and fails closed); the summary gets three
    # times this. Both run after the reply, never while someone waits (chunk 8a).
    MEMORY_CALL_TIMEOUT_SECONDS: float = Field(4.0, gt=0, le=30)
    # Extra seconds after a write (chunk 8a). 0 since chunk H1: the cap is the whole
    # run, so ally-be's wait is always above it.
    RUN_WRITE_EXTRA_SECONDS: float = Field(0.0, ge=0, le=4.5)
    # Search the question before the first model call (chunk H1), so a plain answer
    # takes one model call instead of two. False: the agent decides when to search.
    PRESEARCH: bool = Field(True)
    # Q4 G3: ally-be's key facts are in every run's passages; False ignores them.
    KEY_FACTS: bool = Field(True)
    # Conversation messages the agent reads, most recent last.
    MAX_HISTORY_MESSAGES: int = Field(10, ge=0, le=50)
    # Reasoning effort for the agent step on an OpenAI reasoning model (gpt-5 and
    # o-series; ignored for others). "low" by default since chunk H1: "medium" (the
    # provider default) roughly doubled the reply call. Unset to use the provider's.
    AGENT_REASONING_EFFORT: Optional[Literal["minimal", "low", "medium", "high"]] = (
        "low"
    )
    # Test only (chunk H1): seconds to wait inside every gateway tool call, before or
    # after ally-be does the work, to see which timeout fires first. 0 = off. Ignored
    # outside a development environment (ENV__ENV DEV or DEVELOPMENT), even if set.
    DEBUG_TOOL_DELAY_SECONDS: float = Field(0.0, ge=0, le=60)
    DEBUG_TOOL_DELAY_WHEN: Literal["before", "after"] = "before"
    # Only tools whose name starts with this ("create_", "update_"); empty = every tool.
    DEBUG_TOOL_DELAY_ONLY: str = ""
    # Test only (chunk Q4, the use-case suite's --classifier-fail): the crisis check
    # answers `failed` without calling the model, so ally-be's keyword rules decide, as
    # when the classifier times out. Ignored outside a development environment.
    DEBUG_CRISIS_FAIL: bool = False


class BuilderSettings(BaseModel):
    """Onboarding builder (chunk 20a): the setup guide behind `/builder/*`.

    On by default: ally-be's onboarding (chat, website reading, document uploads)
    depends on it. ENABLED=false is the kill switch: the routes then answer 404.
    It keeps no state of its own (ally-be holds the draft), so unlike the agent
    runtime it needs no checkpointer.
    """

    ENABLED: bool = Field(True)
    # Hard cap on one builder step, sub-tasks included. Below ally-be's 60-second
    # relay deadline, so ally-be always gets a clean `error: timeout`.
    STEP_TIMEOUT_SECONDS: float = Field(45.0, gt=0, le=120)
    # One fact-extraction call for a batch of pages, during the crawl.
    EXTRACT_TIMEOUT_SECONDS: float = Field(40.0, gt=0, le=120)
    # Reasoning effort for the conversation step and fact extraction on an OpenAI
    # reasoning model; the other sub-tasks use the provider default.
    REASONING_EFFORT: Optional[Literal["minimal", "low", "medium", "high"]] = "low"


class HelplineSettings(BaseModel):
    """Text-helpline copilot (risk classifier + suggestion/nudge turn).

    Defaults only: ally-be's prompt management can override provider, model and
    temperature per prompt, and those arrive on the request. ally-be enforces the
    latency budget (3 s risk, 6 s turn), not this service, so the token caps here are
    what keep both calls inside it.
    """

    # Cheap and fast on purpose: the risk classifier runs on EVERY talker message and
    # its answer is one flag, a verbatim phrase and a number.
    # FX21 (Stop 5, 23 Dec 2026): gpt-6-luna. On risk_cases.json (25 cases, 6
    # languages, 3 runs) it missed no crisis case, with 2 false alarms to
    # gpt-4o-mini's 6, at the same cost (scripts/fx21_safety_model_compare.py).
    # gpt-4o-mini shuts down on 14 Jan 2027.
    RISK_MODEL: str = Field("gpt-6-luna")
    # A verdict is ~40 tokens of JSON. Note for whoever points the prompt at a
    # reasoning-tier model (gpt-5, o-series, Gemini 2.5): hidden reasoning is billed
    # against this cap and 200 will truncate to nothing — raise it with the model.
    RISK_MAX_TOKENS: int = Field(200)
    # gpt-4.1-mini, not 4o-mini: in live checks 4o-mini dropped the direct safety
    # question the prompt requires after "everyone would be better off without me".
    # ~3 s per turn, inside ally-be's 6 s budget.
    TURN_MODEL: str = Field("gpt-4.1-mini")
    TURN_MAX_TOKENS: int = Field(900)


class DriftJudgeSettings(BaseModel):
    """Conversation drift judge (see drift-metrics-spec.md). Gemini for now."""

    MODEL: str = Field("gemini-2.5-pro")
    # Bump when the judge rubric changes; reported back to the caller (ally-be)
    # and stored on each judgment row so a re-judge with a new rubric coexists
    # with prior runs. This service is a stateless judge — it owns no database.
    #
    # v2 (Weak Performing Metrics): adds the clienthood labels
    # (role_inversion, offered_solution, solutions_offered, resistance_briefed)
    # and the progression labels (introduced_new_information,
    # stuck_is_appropriate). v1 rows are NOT migrated — they simply carry nulls
    # in the new columns, and the dashboard pins to the newest version that has
    # rows, so the two never average together.
    PROMPT_VERSION: str = Field("v2")


class LanguageJudgeSettings(BaseModel):
    """Language-quality judge (see language-eval-judge-schema.md). Sibling of
    the drift judge; separate call, separate rubric version. Comparisons are
    only valid within one (MODEL, PROMPT_VERSION) pair.

    v2 widened dialect_lexicon from regional-variety-only to lexical
    correctness (adding nonexistent_word and wrong_sense). The old scope had no
    home for "that is not a Tamil word" or "that word means something else
    here" — which is what partner organisations were reporting — so the
    dimension read as near-zero while being their blocking issue. v1 rows keep
    the narrow meaning and are never averaged with v2.
    """

    MODEL: str = Field("gemini-2.5-pro")
    # Bump when the judge rubric or typology changes; reported back to the
    # caller (ally-be) and stored on each annotation row so a re-judge with a
    # new rubric coexists with prior runs. Stateless — owns no database.
    PROMPT_VERSION: str = Field("v2")


class FillerJudgeSettings(BaseModel):
    """Thinking-filler judge — the quality half of the filler's evaluation.

    The filler is latency masking, so its speed is trivially measurable and its
    quality is not: a filler that arrives instantly but sounds nothing like the
    character, or answers the previous turn, is a regression that every latency
    dashboard reports as an improvement. This judge is what makes that visible.

    Separate model and rubric version from the language judge: it runs over a
    different slice on a different cadence, and comparisons are only valid
    within one (MODEL, PROMPT_VERSION) pair.
    """

    MODEL: str = Field("gemini-2.5-flash")
    PROMPT_VERSION: str = Field("v1")


class FeedbackGroundednessJudgeSettings(BaseModel):
    """Feedback-groundedness judge — is post-session feedback true of the
    transcript? Sibling of the drift and language judges: separate call,
    separate rubric version, comparisons valid only within one
    (MODEL, PROMPT_VERSION) pair."""

    MODEL: str = Field("gemini-2.5-pro")
    PROMPT_VERSION: str = Field("v1")


class DebriefLanguageJudgeSettings(BaseModel):
    """Debrief language judge: is the debrief's own text written well in the
    session's language? Findings only, no score. A different model FAMILY from
    the debrief Writer (Gemini) so the writer is not graded by itself; the gate
    (scripts/debrief_language_perturbations.py) is what says the choice holds.
    Comparisons are valid only within one (MODEL, PROMPT_VERSION) pair."""

    PROVIDER: str = Field("openai")
    MODEL: str = Field("gpt-5.4-mini")
    PROMPT_VERSION: str = Field("v2")


class DebriefQualityJudgeSettings(BaseModel):
    """Debrief-quality judge — how good is the whole debrief, scored per rubric
    dimension? The independent judge the debrief quality bar is read from.
    Sibling of the groundedness judge: separate call, separate rubric version,
    comparisons valid only within one (MODEL, PROMPT_VERSION) pair.

    v2 (2026-11-16): the rubric and the judge read the RISK CUE DEFINITION;
    only a missed clear risk cue is the missed_risk_cue hard fail."""

    MODEL: str = Field("gemini-2.5-pro")
    PROMPT_VERSION: str = Field("v2")


class DebriefSettings(BaseModel):
    """The debrief agent's steps. Each runs on a pinned model id; a recipe in
    ally-be may name a different approved model per step later."""

    SAFETY_READER_MODEL: str = Field("gemini-2.5-flash")
    # Defaults only: ally-be's recipe names the model for every step and sends
    # it, so these apply when a caller leaves the model out. The Writer and the
    # Evaluator must differ from each other and from the pinned judge
    # (DEBRIEF_QUALITY_JUDGE.MODEL), so neither grades work by its own model.
    ANALYST_MODEL: str = Field("gemini-2.5-pro")
    PROGRESS_READER_MODEL: str = Field("gemini-2.5-flash")
    # The progress agent (replaced the Progress reader on the GA path): cheap.
    PROGRESS_AGENT_MODEL: str = Field("gemini-2.5-flash")
    WRITER_MODEL: str = Field("gemini-3-flash-preview")
    EVALUATOR_MODEL: str = Field("gemini-2.5-flash")
    REVISER_MODEL: str = Field("gemini-3-flash-preview")
    PM_AGENT_MODEL: str = Field("gemini-2.5-pro")


class RagQualityJudgeSettings(BaseModel):
    """RAG-quality judge — was each retrieved passage relevant, and was the set
    enough? Sibling of the drift, language and feedback-groundedness judges:
    separate call, separate rubric version, comparisons valid only within one
    (MODEL, PROMPT_VERSION) pair.

    Exists because the similarity floor governing retrieval was set three times
    by argument and never by measurement. Labels joined to the scores already
    in ally-be's retrieval log turn that into a precision curve."""

    MODEL: str = Field("gemini-2.5-pro")
    PROMPT_VERSION: str = Field("v1")


class RecallQualityJudgeSettings(BaseModel):
    """Recall-quality judge — did the client recall the fact the turn called for?

    Sibling of the drift, language, groundedness, filler and RAG judges: separate
    call, separate rubric version, comparisons valid only within one (MODEL,
    PROMPT_VERSION) pair.

    Exists because the voice agent's recall ranks its pool on five weighted terms
    under a hard cap of five, and those weights were never tunable from anything
    but argument — the scores were computed and thrown away on every turn."""

    MODEL: str = Field("gemini-2.5-pro")
    PROMPT_VERSION: str = Field("v1")


class AnalyticsAgentSettings(BaseModel):
    """Analytics Agent (admin Analytics -> Analytics Agent tab).

    Two calls per question: a planner that sees the schema catalogue and writes
    SQL, and a narrator that sees the result rows and writes the answer. The
    planner is the harder job — a wrong column choice produces a confident wrong
    number — so it may run on a stronger model than the narrator.
    """

    PLANNER_MODEL: str = Field("gemini-2.5-pro")
    ANSWER_MODEL: str = Field("gemini-2.5-flash")
    # Echoed back to ally-be so a surprising answer can be traced to its
    # instructions. The prompts are Skills Store prompts now, and each response
    # reports the store version that ran ("v<n>"); this is reported only when a
    # request carried no store text for the prompt (the local default ran).
    PROMPT_VERSION: str = Field("v1")


class DeepgramSettings(BaseModel):
    # Optional: Deepgram is a legacy provider, kept only for an explicit
    # TRANSCRIPTION__PROVIDERS opt-in.
    API_KEY: Optional[str] = None


class SarvamSettings(BaseModel):
    API_KEY: str = Field(...)


class TranscriptionSettings(BaseModel):
    # Primary provider (backwards compatible). Used as the sole provider when
    # PROVIDERS is not set.
    PROVIDER: str = Field(...)
    # Ordered fallback chain. The worker tries these in order, failing over on
    # error or an empty transcript. Comma-separated so it maps cleanly from an
    # env var (TRANSCRIPTION__PROVIDERS). Providers with a missing or
    # placeholder API key are skipped at startup, so this default safely
    # degrades: with only Gemini + OpenAI keys set it resolves to
    # gemini -> openai, and Sarvam slots back in automatically once a real
    # SARVAM key is configured. Set to a single name to disable fallback.
    # Deepgram ('deepgram') is still buildable when DEEPGRAM__API_KEY is set,
    # but is no longer in the default chain (credits exhausted 2026-10).
    PROVIDERS: Optional[str] = Field(default="gemini,sarvam,openai")
    # Optional hard cap (seconds) on a single provider attempt inside the
    # fallback chain. The SUM of attempts must stay under the SQS visibility
    # timeout (900s). Leave unset to rely on each provider's own timeout.
    PER_PROVIDER_TIMEOUT_SECONDS: Optional[int] = Field(default=None)
    # When True, the PRIMARY provider is chosen per session (rotate the chain by
    # chat_id) so traffic spreads evenly across providers and per-provider
    # failure rates become comparable. The fallback chain is preserved, so
    # reliability is unchanged — only which provider leads. Default off; flip on
    # to run the STT-provider comparison, off to revert to the fixed order.
    RATION_PROVIDERS: bool = Field(default=False)


class LangSmithSettings(BaseModel):
    TRACING: str = Field(...)
    ENDPOINT: str = Field(...)
    API_KEY: str = Field(...)
    PROJECT: str = Field(...)


class AWSSettings(BaseModel):
    REGION: str = Field(...)
    ACCESS_KEY_ID: Optional[str] = None
    SECRET_ACCESS_KEY: Optional[str] = None
    ENDPOINT_URL: Optional[str] = None


class QueueSettings(BaseModel):
    TRANSCRIPTION_RESULTS_QUEUE_URL: str = Field(...)
    TRANSCRIBE_AND_SUMMARIZE_REQUESTS_QUEUE_URL: str = Field(...)


class LLMUsageSettings(BaseModel):
    """Token-usage emission for the Core token-consumption dashboard.

    No-ops unless QUEUE_URL is set (should point at the queue ally-be's
    LearnMessageAndEventConsumer listens on — Core routes by message_type)."""

    ENABLED: bool = Field(default=True)
    QUEUE_URL: str = Field(default="")
    COUNT_EMBEDDING_TOKENS: bool = Field(default=False)


class ReferenceDocSettings(BaseModel):
    DISTANCE_THRESHOLD: float = Field(default=0.65)


class ApiSettings(BaseModel):

    X_API_KEY: str = Field(...)


class LLMSettings(BaseModel):
    MAX_CONCURRENT_LLM_CALLS: int = Field(...)


class AllyCoreSettings(BaseModel):
    ENDPOINT: str = Field("localhost")
    API_KEY: str = Field(...)
    MAX_CONNECTIONS: int = Field(100)
    MAX_KEEPALIVE_CONNECTIONS: int = Field(20)


class HipaaAuditSettings(BaseModel):
    ENABLED: bool = Field(False)
    LOG_GROUP_NAME: str = Field(...)
    LOG_STREAM_NAME: str = Field(...)
    ENABLE_CONSOLE_LOGS: bool = Field(False)


# --------------------
# Root App Settings
# --------------------


class AppSettings(BaseSettings):
    """Root settings container that composes all sub-configs."""

    model_config = SettingsConfigDict(
        env_file=[".env", "./.env", "../.env"],
        extra="ignore",  # ignore extra vars
        env_nested_delimiter="__",
    )

    ENV: EnvSettings
    LOG: LogSettings
    SLACK_ALERTS: SlackSettings
    SERVER: ServerSettings
    WEAVIATE: WeaviateSettings
    OPENAI: OpenAISettings
    API: ApiSettings
    LANGSMITH: LangSmithSettings
    AWS: AWSSettings
    QUEUE: QueueSettings
    REFERENCE_DOCUMENTS_DISTANCE_THRESHOLD: float = 0.65
    LLM: LLMSettings
    HIPAA_AUDIT: HipaaAuditSettings
    ALLY_CORE: AllyCoreSettings
    DEEPGRAM: DeepgramSettings = Field(default_factory=DeepgramSettings)
    SARVAM: SarvamSettings
    TRANSCRIPTION: TranscriptionSettings
    GEMINI: GeminiSettings = Field(default_factory=GeminiSettings)
    ANTHROPIC: AnthropicSettings = Field(default_factory=AnthropicSettings)
    OPENROUTER: OpenRouterSettings = Field(default_factory=OpenRouterSettings)
    MODEL_ROUTER: ModelRouterSettings = Field(default_factory=ModelRouterSettings)
    KNOWLEDGE_AGENT: KnowledgeAgentSettings = Field(
        default_factory=KnowledgeAgentSettings
    )
    AGENT_RUNTIME: AgentRuntimeSettings = Field(default_factory=AgentRuntimeSettings)
    BUILDER: BuilderSettings = Field(default_factory=BuilderSettings)
    HELPLINE: HelplineSettings = Field(default_factory=HelplineSettings)
    DRIFT_JUDGE: DriftJudgeSettings = Field(default_factory=DriftJudgeSettings)
    LANGUAGE_JUDGE: LanguageJudgeSettings = Field(default_factory=LanguageJudgeSettings)
    FILLER_JUDGE: FillerJudgeSettings = Field(default_factory=FillerJudgeSettings)
    ANALYTICS_AGENT: AnalyticsAgentSettings = Field(
        default_factory=AnalyticsAgentSettings
    )
    LLM_USAGE: LLMUsageSettings = Field(default_factory=LLMUsageSettings)
    FEEDBACK_GROUNDEDNESS_JUDGE: FeedbackGroundednessJudgeSettings = Field(
        default_factory=FeedbackGroundednessJudgeSettings
    )
    DEBRIEF_LANGUAGE_JUDGE: DebriefLanguageJudgeSettings = Field(
        default_factory=DebriefLanguageJudgeSettings
    )
    DEBRIEF_QUALITY_JUDGE: DebriefQualityJudgeSettings = Field(
        default_factory=DebriefQualityJudgeSettings
    )
    DEBRIEF: DebriefSettings = Field(default_factory=DebriefSettings)
    RAG_QUALITY_JUDGE: RagQualityJudgeSettings = Field(
        default_factory=RagQualityJudgeSettings
    )
    RECALL_QUALITY_JUDGE: RecallQualityJudgeSettings = Field(
        default_factory=RecallQualityJudgeSettings
    )

    def model_post_init(self, __context=None) -> None:
        """
        After initialization, automatically propagate LangSmith values to os.environ.
        """
        os.environ["LANGSMITH_TRACING"] = self.LANGSMITH.TRACING
        os.environ["LANGSMITH_ENDPOINT"] = self.LANGSMITH.ENDPOINT
        os.environ["LANGSMITH_API_KEY"] = self.LANGSMITH.API_KEY
        os.environ["LANGSMITH_PROJECT"] = self.LANGSMITH.PROJECT


# --------------------
# Global Settings Singleton
# --------------------

settings = AppSettings()

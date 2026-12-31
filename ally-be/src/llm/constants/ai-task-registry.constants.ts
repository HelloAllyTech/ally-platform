import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LlmModelTier } from './llm-tier.constants';
import { LlmRuntime } from './llm-model-registry.constants';

/**
 * THE AI TASK REGISTRY — the canonical map of every action on this platform
 * that reaches a model over an API, and which model serves it.
 *
 * ## If you are adding an AI call, add it here
 *
 * Every LLM, embedding, transcription, speech or image call in ally-be,
 * ally-ai, ally-ai-learn or the CI coding agents has exactly one row below.
 * A new call without a row is a gap in the map, and the map is what the
 * platform team reads when asking "what does this cost?" and "what breaks if
 * this vendor is down?". `docs/ai-task-registry.md` is the how-to; this file is
 * the data, and the two must not drift — the doc explains the shape and points
 * here rather than repeating the list.
 *
 * Two guards make the rule stick rather than merely stating it:
 *
 *  1. `service/test/ai-task.service.spec.ts` asserts every `LlmTask` member
 *     except UNKNOWN appears on at least one row. Adding a task label without a
 *     row fails CI.
 *  2. `.docs-map.yml` (rule `ai-task-registry`) requires a PR that touches an
 *     LLM client call site to touch this file too.
 *
 * Neither can catch a call that adds no task label and no new client — those
 * rely on review, which is why `detail` is worth filling in properly.
 *
 * Every structured call sends its schema in the strict form, direct and routed
 * alike (RO1 A: ally-be `llm-agent/util/strict-schema.util.ts`, ally-ai
 * `app/core/llm/strict_schema.py`), and every OpenRouter call carries Ally's
 * app name (RO1 D). Neither changes which model a row's task uses.
 *
 * ## What is code here, and what is a table
 *
 * The DESCRIPTION of a call stays in code: what triggers it, which runtime
 * executes it, whether it sits on the live voice path, what kind of call it is.
 * Those are properties of the code, so a table holding them would be a second
 * copy free to drift with nothing to catch it. `tier` belongs here for the same
 * reason — "this call can afford reasoning tokens" is a fact about the call
 * site, not an operator's preference.
 *
 * The SELECTION of a model is config, and deliberately not a new table. It
 * used to be a default in `config.service.ts` per service, which meant
 * switching a task was a code change — and because ten services shared one
 * Anthropic-named default, an expired credential took all ten down at once with
 * no lever to move them. It now resolves through
 *
 *   explicit call argument -> prompt row -> platform tier -> compiled-in floor
 *
 * reusing surfaces that already existed: `prompts.provider/model/temperature`
 * (admin-editable in Skills Store) and two env vars.
 *
 * So `AiTaskService` no longer reads a config path for tiered rows. It asks
 * `LlmTargetResolverService` what will actually serve the task, which is what
 * keeps this screen honest — those rows previously advertised
 * `anthropic.autofillModel` long after the services stopped reading it.
 *
 * ## Models here are DEFAULTS, not facts
 *
 * A model id resolves at request time through four layers, later winning:
 * code default -> `languages.llmConfigId` -> `prompts.model` -> an explicit
 * override on the request or the simulation. See
 * `docs/prompt-llm-config-standardization-adr.md`.
 */

/** Vendor serving a call. `resolved` means it is not known until request time. */
export type AiTaskProvider =
  | 'openai'
  | 'anthropic'
  | 'gemini'
  /** Google Cloud services billed to the GCP project (Speech-to-Text, TTS), as opposed to the Gemini API. */
  | 'google'
  /** Legacy: unfunded since 2026-10, kept so an old row still reads. */
  | 'deepgram'
  /** Sarvam AI speech (Indic TTS/STT). */
  | 'sarvam'
  /** 12-17: called through OpenRouter (a decision model, or an OpenRouter catalog row). */
  | 'openrouter'
  | 'multiple'
  | 'resolved';

/**
 * Shape of the API call. Worth distinguishing because a cost chart that mixes
 * per-token chat spend with per-minute speech spend is unreadable, and because
 * "is this an LLM?" is the first question anyone asks of a row here.
 */
export enum AiTaskKind {
  /** A chat/completion call to a language model. */
  COMPLETION = 'completion',
  /** Text -> vector. Billed per token but has no prompt to reason about. */
  EMBEDDING = 'embedding',
  /** Speech -> text. */
  TRANSCRIPTION = 'transcription',
  /** Text -> speech. */
  SPEECH = 'speech',
  /** Text -> image. */
  IMAGE = 'image',
  /**
   * Speech -> lip-synced streaming video. Billed per minute of rendered video
   * rather than per token, and an order of magnitude above the per-minute
   * speech spend beside it, which is the whole reason it is not folded into
   * SPEECH.
   */
  VIDEO = 'video',
  /**
   * 12-17: a decision model (System One, e.g. TypeSafe Jev): typed questions about a
   * text in (yes/no, pick one, score), probabilities out. No prose, so no prompt.
   */
  DECISION = 'decision',
}

export interface AiTaskEntry {
  /** Stable kebab-case id. Row key in the UI; never reuse one for a new call. */
  id: string;
  /**
   * The label written to `llm_usage.task`, or null when the call records none.
   * A null here is not a licence to skip usage recording on a NEW call — it
   * documents the ones that predate the enum.
   */
  task: LlmTask | null;
  /** Which service executes the call. */
  runtime: LlmRuntime;
  /**
   * What the call needs when nothing selects a model for it.
   *
   * Set on every row that resolves through `LlmCompletionService`, which reads
   * it FROM HERE rather than taking it as an argument. That is deliberate: a
   * tier passed at the call site could disagree with the tier this screen
   * displays, and a dashboard that misreports which model serves a task is
   * exactly what this registry exists to prevent. One value, two readers.
   *
   * Absent means the call resolves its model some other way — the voice
   * runtime's per-session config, a prompt row that must name a model, or an
   * agentic coding harness whose model is not ours to pick.
   */
  tier?: LlmModelTier;
  /**
   * True for a task whose output is stored and compared over time, where a
   * quiet substitution on another model is worse than a visible failure.
   *
   * Lives here rather than in config because it is a property of the call, not
   * an operator's preference: a judge score is only comparable within one
   * (model, prompt version) pair, and nothing downstream can tell after the
   * fact that a different model produced one row. Absent means fallback is
   * allowed, which is the right default for anything a person reads once.
   */
  neverFallback?: boolean;
  /**
   * What the user or the system did, in the words someone outside the codebase
   * would use. Not the function name.
   */
  trigger: string;
  /** Cadence, constraints, or why this call exists separately from its neighbours. */
  detail?: string;
  /** True when it runs inside a live voice turn, where latency is user-visible. */
  hotPath?: boolean;
  kind: AiTaskKind;
  provider: AiTaskProvider;
  /** The model id this call runs on when nothing overrides it. */
  defaultModel: string;
  /** Where that default lives: env var, constant, or config file field. */
  configuredBy: string;
  /**
   * The prompt row whose own provider/model beats `configuredBy` when it is
   * set, named so a reader can go and look at it.
   *
   * Several ally-be calls read `PromptSharedService.getPromptLlmConfig`, which
   * means `provider` and `defaultModel` on those rows describe the FALLBACK,
   * not a fixed property of the task — an admin who set a Gemini model on the
   * prompt row is running Gemini whatever this file says. Recording the code
   * rather than degrading the row to `provider: 'resolved'` keeps the useful
   * half (what runs when nobody has overridden it) and names the one place to
   * check for the other half.
   */
  promptOverride?: string;
  /**
   * Dot-path into `ConfigService` whose value overrides `defaultModel` in THIS
   * deployment. Only meaningful for ALLY_BE rows — ally-ai and ally-ai-learn
   * read their own env, which this process cannot see. Resolved by
   * `AiTaskService`; a path that no longer exists yields the documented default
   * and is caught by the service's spec.
   */
  configPath?: string;
}

/* ─────────────────────────────────────────────────────────────────────────────
 * ally-ai-learn — the live LiveKit voice worker.
 * Highest volume by far: one learner turn can fire five separate calls, four of
 * them detached from the reply path.
 * ────────────────────────────────────────────────────────────────────────── */

const AI_LEARN_TASKS: AiTaskEntry[] = [
  {
    id: 'agent-turn',
    task: LlmTask.AGENT_TURN,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'Learner speaks (or types, in a text-chat roleplay) and the character replies',
    detail:
      "One call per conversational turn. The platform's highest-volume call. " +
      'Text-chat roleplays make this same call with no STT/TTS around it.',
    hotPath: true,
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'DEFAULT_LLM_CONFIG, then llm_configs / scenario metadata / prompt row',
  },
  {
    id: 'branching-instruction',
    task: LlmTask.BRANCHING_INSTRUCTION,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Learner trips a branch condition',
    detail:
      'Structured-output call resolving which branching instruction now applies.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'DEFAULT_BRANCHING_LLM_CONFIG (app/core/constants.py)',
  },
  {
    id: 'branching-chat-summary',
    task: LlmTask.BRANCHING_CHAT_SUMMARY,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A branch condition needs the conversation so far',
    detail:
      'Summarises the transcript into the shape a branching condition can test.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'DEFAULT_BRANCHING_LLM_CONFIG (app/core/constants.py)',
  },
  {
    id: 'rolling-summary',
    task: LlmTask.ROLLING_SUMMARY,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The context window fills mid-session',
    detail:
      'Episodic-memory compaction during the session, plus one final fold at session end.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client',
  },
  {
    id: 'stage-director',
    task: LlmTask.STAGE_DIRECTOR,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Every learner turn, off the reply path',
    detail:
      'Scenarios on Main Agent Prompt — Stage Director only: one paragraph of the ' +
      "client's thoughts, passed to the next reply as written. Replaces " +
      'client-working-memory for those scenarios; it plans no fillers or interims.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client',
  },
  {
    id: 'client-working-memory',
    task: LlmTask.CLIENT_WORKING_MEMORY,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Every learner turn, off the reply path',
    detail:
      "Derives the character's inner state — stance, affect, ledgers. Same cadence as " +
      'agent_turn but detached, so its spend has to be arguable on its own. The same ' +
      'call also proposes the delivery plan for the next turn (the filler from a ' +
      'fixed catalog, a pause, and the interim: 1-3 short holding pieces the ' +
      'reply carries on from), so working-memory scenarios need no separate ' +
      'filler, planner or interim call.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client',
  },
  {
    id: 'supervisor-note',
    task: LlmTask.SUPERVISOR_NOTE,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Every committed learner turn',
    detail:
      'Decides whether to push a live coaching hint into the Supervisor tab. It decides ' +
      'no on most turns, so the common case must be near-free.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'SUPERVISOR_NOTES_MODEL / SUPERVISOR_NOTES_PROVIDER',
  },
  {
    id: 'interim-reply',
    task: LlmTask.INTERIM_REPLY,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Learner pauses and the agent must say something now',
    detail:
      'The interim for simulations WITHOUT client working memory: one short ' +
      'holding line written from the partial transcript while the learner is ' +
      'still speaking, played after the filler if it fits the wait. Runs only ' +
      "when INTERIM_REPLY_GLOBALLY_ENABLED and the simulation's " +
      'interimReplyEnabled are both on, and never in working-memory ' +
      'simulations (the updater writes their interim).',
    hotPath: true,
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'INTERIM_REPLY_MODEL / INTERIM_REPLY_MODEL_PROVIDER',
  },
  {
    id: 'predictive-filler',
    task: LlmTask.THINKING_FILLER,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Legacy filler path only (DELIVERY_PLAN_ENABLED off)',
    detail:
      'The legacy LLM-generated thinking filler. Not called while the delivery ' +
      'plan is on (the default): fillers then come from a fixed per-language ' +
      'catalog chosen by client-working-memory, or rotated by rule in ' +
      'scenarios without it — the small delivery planner that used to record ' +
      "here was removed. The legacy path runs on the scenario's main LLM " +
      '(PREDICTIVE_FILLER_MODEL is defined but never read).',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client (legacy path only)',
  },
  {
    id: 'backchannel-phrases',
    task: LlmTask.BACKCHANNEL_PHRASES,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The agent prepares listener affirmations for a session',
    detail:
      'Once per session, at session start and off the opening-statement path: ' +
      'one structured-output call for the "mm-hmm"s the character plays while the ' +
      'learner holds the floor. Runs only when the BACKCHANNEL_GLOBALLY_ENABLED ' +
      'kill-switch and the per-simulation continuousBackchanneling toggle are both ' +
      'on, and is skipped when the voice gets no clips (see agent-clip-tts). Text ' +
      'comes from the editable filler/backchannel prompt ' +
      '(ally_ai_learn_filler_backchannel); that row supplies wording only, and its ' +
      'model field is not read.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client',
  },
  {
    id: 'knowledge-retrieval',
    task: LlmTask.KNOWLEDGE_RETRIEVAL,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The agent consults the scenario knowledge base',
    detail:
      'Structured pick of which knowledge keys are relevant to this turn. Its text is ' +
      'ally_ai_learn_retrieval_memory_selector_system (or _memory_glossary_selector_system ' +
      'when the scenario has a glossary); a model set on those prompts is ignored.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: "the scenario's main LLM",
    configuredBy: 'Inherits the agent_turn client',
  },
  {
    id: 'guardrail-detector',
    task: LlmTask.GUARDRAIL_CHECK,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A guardrail is checked against a turn',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'Default on GuardrailEvent (guardrail_event.py)',
  },
  {
    id: 'binary-classifier-detector',
    task: LlmTask.BINARY_CLASSIFIER,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A binary behaviour detector scores a turn',
    detail: '"Did the counsellor do X?", per configured behaviour.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'Default on BinaryClassifierEvent (binary_classifier_event.py)',
  },
  {
    id: 'helper-paraphrased-detector',
    task: LlmTask.HELPER_PARAPHRASED,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The paraphrase detector scores a turn',
    detail: 'Judges whether the learner genuinely paraphrased the caller.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'Default on HelperParaphrasedEvent (helper_paraphrased_event.py)',
  },
  {
    id: 'behaviour-detection',
    task: LlmTask.BEHAVIOUR_DETECTION,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "A learner turn is checked against the simulation's behaviour instructions",
    detail:
      'detect_behaviors in app/core/scenario/simulation_instructions.py: which ' +
      'configured SHOULD / SHOULD NOT behaviours the turn exhibited. One ' +
      'structured-output call per behaviour instruction, on its own OpenAI client ' +
      '(not the agent_turn client), so it does not follow the scenario LLM: a ' +
      'Gemini roleplay still classifies behaviours on gpt-4o-mini.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'SimulationBehaviorInstruction.model default (app/core/scenario/simulation_instructions.py); ally-be sends no model for it',
  },
  {
    id: 'report-counselor',
    task: LlmTask.SCENARIO_REPORT_COUNSELOR,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'An author clicks Generate Report in Simulation Studio and the simulated counsellor speaks',
    detail:
      'The counsellor half of a Studio rehearsal (app/core/scenario_report/service.py): one ' +
      'call per turn for the number of turns the author picked, against the client agent ' +
      "running the scenario's own graph. Authoring spend — there is no learner and no " +
      'session, so it never counts towards a learner unit cost. Built with no LLM config, so ' +
      "it runs on the platform default rather than the scenario's model.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'DEFAULT_LLM_CONFIG (app/core/constants.py), via create_llm_client with no config',
  },
  {
    id: 'report-evaluator',
    task: LlmTask.SCENARIO_REPORT_EVALUATION,
    runtime: LlmRuntime.AI_LEARN,
    trigger: '...and the finished rehearsal is scored',
    detail:
      'Not the learner debrief (that is scenario-evaluation, in ally-ai). Its only caller is ' +
      'the Studio rehearsal report: once the simulated counsellor and the client agent have ' +
      'talked for the chosen number of turns, this judge scores the CLIENT agent against the ' +
      'prompt-defined metrics (app/core/scenario_report/evaluator.py). One call per report. ' +
      'Pinned deliberately at temperature 0. A prompt-level model override is honoured ' +
      'only when it names an OpenAI model — the judge has no other client.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: '_EVALUATOR_MODEL (app/core/scenario_report/evaluator.py)',
  },
  {
    id: 'self-hosted-agent-turn',
    task: LlmTask.AGENT_TURN,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'An operator points a language at a self-hosted model',
    detail:
      'The voice worker is the only runtime that can reach Ollama or vLLM; nothing ' +
      'outside its network can call them.',
    kind: AiTaskKind.COMPLETION,
    provider: 'multiple',
    defaultModel: 'LOCAL_LLM_MODEL',
    configuredBy: 'OLLAMA_BASE_URL / VLLM_BASE_URL',
  },
  {
    id: 'agent-stt',
    task: LlmTask.AGENT_STT,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The live agent listens to the learner',
    hotPath: true,
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'google',
    defaultModel: 'chirp_2',
    configuredBy: 'DEFAULT_STT_CONFIG, then stt_configs / languages',
  },
  {
    id: 'agent-tts',
    task: LlmTask.AGENT_TTS,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The live agent speaks',
    detail:
      'ElevenLabs, Deepgram, Sarvam, Google or Hume, per the voice on the character.',
    hotPath: true,
    kind: AiTaskKind.SPEECH,
    provider: 'multiple',
    defaultModel: 'per-voice',
    configuredBy: 'Voice config on the character',
  },
  {
    id: 'agent-clip-tts',
    task: LlmTask.CLIP_TTS,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The agent plays a filler, back-channel or interim clip',
    detail:
      'Same provider and voice as agent-tts, synthesized on a separate TTS ' +
      'instance and played on the background track just before the reply. ' +
      'Only fixed-speaker voices get clips (Deepgram, Sarvam bulbul:v2, Google ' +
      'Chirp 3 HD, ElevenLabs flash/turbo/multilingual_v2, Cartesia). Generative ' +
      'voices (ElevenLabs v3, Gemini-TTS, Hume) and anything unclassified get ' +
      'none, and their filler/back-channel/interim LLM calls are skipped too. A ' +
      'worker-wide cache serves repeated phrases with no call; turn openers come ' +
      'from a fixed catalog rendered once per voice, so most are cache hits, plus ' +
      'one render per interim piece. Recorded as ' +
      'clip_tts per real synthesis (a cache hit costs nothing and records nothing); ' +
      "the session instance's own TTS metrics cover agent-tts only.",
    hotPath: true,
    kind: AiTaskKind.SPEECH,
    provider: 'multiple',
    defaultModel: 'per-voice',
    configuredBy:
      'Voice config on the character; clip policy in BaseTTSClient.allows_clip_synthesis',
  },
  {
    id: 'semantic-similarity-embedding',
    task: LlmTask.EVENT_EMBEDDING,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A semantic-similarity detector scores a turn',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OPENAI_EMBEDDING_MODEL',
  },
  {
    id: 'working-memory-embedding',
    task: LlmTask.WORKING_MEMORY_EMBEDDING,
    runtime: LlmRuntime.AI_LEARN,
    trigger: "The character's working memory is embedded or recalled",
    detail:
      'Pool vectors for the backstory facts at session start, plus one recall ' +
      'query per turn.',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OPENAI_EMBEDDING_MODEL',
  },
  {
    id: 'actor-evaluation',
    task: LlmTask.ACTOR_EVALUATION,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A real session ends and the actor is scored against its goals',
    detail:
      'POST /scenario-session/actor-evaluation, triggered by ally-be at session ' +
      'end and by the catch-up scheduler. It measures the CHARACTER for us, not ' +
      'feedback for the learner, so it is tagged to the session but kept out of ' +
      'the session delivery cost.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      '_EVALUATOR_MODEL (app/core/scenario_report/evaluator.py), shared with report-evaluator',
    promptOverride: 'ally_ai_learn_evaluation_actor_goal_system',
  },
  {
    id: 'v2v-tester-reply',
    task: LlmTask.V2V_TESTER_REPLY,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'A super-admin runs a V2V test (Roleplay Session Logs) and the simulated learner replies',
    detail:
      'The tester bot (app/v2v_tester/tester_bot.py) is the LEARNER side of an AI-vs-AI ' +
      'session: one short reply per exchange, up to the max exchanges picked in the modal ' +
      '(12 by default). The character side is a normal session and records as usual. Test ' +
      'tooling, not learner spend. Its own speech runs on Google STT and TTS, which record ' +
      'no usage.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'Hard-coded in _generate_reply (app/v2v_tester/tester_bot.py)',
  },
  {
    id: 'v2v-role-fidelity-judge',
    task: LlmTask.V2V_ROLE_FIDELITY_JUDGE,
    runtime: LlmRuntime.AI_LEARN,
    trigger: '...and the test run ends',
    detail:
      'One cheap call per run counting tester turns that slipped into the CLIENT role, so a ' +
      "misbehaving tester can be told apart from a weak character in the session's " +
      'evaluation. Best-effort: a failure leaves the count empty.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'Hard-coded in _assess_role_fidelity (app/v2v_tester/tester_bot.py)',
  },
  {
    id: 'video-actor',
    task: null,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'The character speaks with a face (EXPERIMENTAL, off by default)',
    detail:
      "Renders lip-synced video from the agent's TTS audio for the whole time it " +
      'is speaking, so it bills PER MINUTE OF SPEECH rather than per call — about ' +
      '$0.37/min on Tavus, i.e. roughly $4-5 for one 12-minute roleplay against cents ' +
      'for everything else in that session combined. That makes it the most expensive ' +
      'row in this table by an order of magnitude, which is why it is gated three ways ' +
      "and why it belongs only on roleplays where reading the character's face is part " +
      'of what is being assessed. It costs nothing today: no roleplay sets the flag and ' +
      'no admin holds the video_actor toggle. The default provider (test_pattern) ' +
      'renders in-process and reaches no vendor at all. Any failure falls back to an ' +
      'audio-only session.',
    hotPath: true,
    kind: AiTaskKind.VIDEO,
    provider: 'multiple',
    defaultModel:
      'bey, or tavus/phoenix-3 (test_pattern when unset — no vendor)',
    configuredBy:
      "scenarios.metadata.videoActorProvider per roleplay (Studio: the roleplay's " +
      'Video Actor vendor), falling back to VIDEO_ACTOR_PROVIDER in ally-ai-learn ' +
      'app/core/config.py when a roleplay names none',
  },
  {
    id: 'roleplay-lab-turn',
    task: LlmTask.ROLEPLAY_LAB_TURN,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'Someone plays a roleplay in the admin Roleplay Lab and the character replies',
    detail:
      "The reply the player waits on, written by the roleplay's own code (app/roleplays/<id>) " +
      'through app/core/roleplay_lab/models.py and streamed to TTS. One call per player turn. ' +
      'Each roleplay picks its model and temperature; metadata.roleplayId and metadata.agent say which. ' +
      'Lab only: dark behind FeatureToggleKey.ROLEPLAY_LAB, no scenario, no learner record.',
    hotPath: true,
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'DEFAULT_LLM_CONFIG (ally-ai-learn), or the model the roleplay names',
  },
  {
    id: 'roleplay-lab-agent',
    task: LlmTask.ROLEPLAY_LAB_AGENT,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "A Roleplay Lab roleplay's other agents react to a player turn (e.g. the character's mind, a skill observer)",
    detail:
      'Every model call a Lab roleplay makes off the reply path: after each player turn, ' +
      'beside the reply, never in front of it. How many depends on the roleplay ' +
      '(its manifest budgets model calls per turn). On the call loop (ING-026), which every Lab ' +
      "roleplay uses, they are the character's mind and the skill observer, both at temperature 0 " +
      "where the model takes one, on a stronger model than the reply's: they run beside it, so it " +
      'costs no waiting. metadata.agent names the agent. The skill observer and the live coach are ' +
      'metered under this label too and have their own rows (roleplay-lab-observer, ' +
      "roleplay-lab-coach). Claude Code's probe, pre-check and chat " +
      'tools (app/core/roleplay_lab/devtools) build the same agents the same way and call them from a ' +
      'working copy: the pre-check calls only the observer, 20 times per scripted case.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'WARM_MODEL on the call loop (ally-ai-learn app/ingredients/call.py), which a roleplay can override',
  },
  {
    id: 'roleplay-lab-observer',
    task: LlmTask.ROLEPLAY_LAB_AGENT,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'A counselor (or a practice player, in test cases and the release scorecard) finishes a turn in a Lab roleplay',
    detail:
      'The skill observer (ING-002) labels each counselor turn with the helpful and unhelpful ' +
      "behaviours of the roleplay's focus skills, for the live skills report, the test cases " +
      '(ING-028) and the release scorecard (ING-037). One call per counselor turn, at temperature 0 ' +
      'where the model takes one, beside the reply, never in front of it. It takes a stronger model ' +
      'than the mind: on the mini model it missed real harm or put false unhelpful labels on good ' +
      'turns, depending on its prompt. About $0.0034 a call (about $0.0008 on the mini model), so about $0.01 a minute more in a live call at four counselor turns a minute. metadata.agent is "observer".',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy:
      'OBSERVER_MODEL on the call loop (ally-ai-learn app/ingredients/call.py), which a roleplay can override',
  },
  {
    id: 'roleplay-lab-coach',
    task: LlmTask.ROLEPLAY_LAB_AGENT,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'Staff play a roleplay in the admin Roleplay Lab with the coach shown, and the counselor finishes a turn',
    detail:
      'The live coach (ING-029, app/ingredients/coach.py): after the skill observer, off the reply ' +
      "path, one call writes a short suggestion about the roleplay's focus skills, or nothing. It " +
      'sees the focus skills, the behaviours the observer labelled and the last few lines, never the ' +
      "character's persona or secrets. Limits in code: at most one note per counselor turn, at " +
      'least 2 turns apart, at most 10 a call, none while the coach is hidden or the call paused ' +
      '(no model call then). Temperature 0.2 where the model takes one. Staff-only, dark behind ' +
      'FeatureToggleKey.ROLEPLAY_LAB. Metered as roleplay-lab-agent (the warm lane) with ' +
      'metadata.agent "coach".',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'WARM_MODEL on the call loop (ally-ai-learn app/ingredients/call.py)',
  },
  {
    id: 'roleplay-lab-builder',
    task: LlmTask.ROLEPLAY_LAB_AGENT,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "Someone chats with the builder in the admin Roleplay Lab's Build tab",
    detail:
      'A coding agent (OpenCode, run by ally-ai-learn app/core/roleplay_lab/builds.py) writes a ' +
      'roleplay from the conversation, in its own copy of the service: many model calls per ' +
      'message while it reads, writes and runs the Lab tests (those tests then make their own ' +
      'roleplay-lab-agent and roleplay-lab-practice calls). The same agent runs one-shot from ' +
      'app/core/roleplay_lab/devtools/builder.py (build). Not metered by the usage pipeline: ' +
      'OpenCode calls the provider itself and reports the cost per message, shown in the chat. ' +
      'Off unless ROLEPLAY_LAB_BUILDER_ENABLED, and behind FeatureToggleKey.ROLEPLAY_LAB. ' +
      'ROLEPLAY_LAB_BUILDER_MODEL can point it at Gemini (google/gemini-3.1-pro-preview-customtools) ' +
      'or Claude (anthropic/claude-opus-5-5), with that provider key in ROLEPLAY_LAB_BUILDER_API_KEY.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.5',
    configuredBy:
      'ROLEPLAY_LAB_BUILDER_MODEL (ally-ai-learn), an OpenCode model id',
  },
  {
    id: 'roleplay-lab-practice',
    task: LlmTask.ROLEPLAY_LAB_PRACTICE,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "Claude Code runs a Lab roleplay's test cases, release scorecard or long-call checks, or plays a roleplay by text from the command line; or the Roleplay Lab cases workflow runs the cases in GitHub Actions",
    detail:
      "A practice player (an AI counselor in one of five set styles) writes the counselor's line, " +
      'one call per counselor turn, through app/ingredients/practice.py. Practice players play only ' +
      "inside a roleplay's test cases (the whole-call ones, ING-028), its release scorecard (ING-037: " +
      'five calls each of the listener, fixer, rusher and judge, every one asking about safety on ' +
      'the same turn, about $0.55 a roleplay) and on the command line, run by ' +
      'an engineer from a working copy: python -m app.core.roleplay_lab.case_runner LAB-009, or ' +
      'python -m app.core.roleplay_lab.scorecard LAB-009, or ' +
      'python -m app.core.roleplay_lab.practice, or python -m app.core.roleplay_lab.devtools.longcall ' +
      '(long calls of 16 or more turns), or by the roleplay-lab-cases.yml workflow (on request or a PR ' +
      'label, never on a push). No staff button and no daily limit; no run or result ' +
      'goes to ally-be, only the token usage every model call reports. Text only, never on a voice path. The character answers with its usual ' +
      'roleplay-lab-turn and roleplay-lab-agent calls, so a practice run costs those too.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'DEFAULT_LLM_CONFIG (ally-ai-learn), at PLAYER_TEMPERATURE 0.7 (app/core/roleplay_lab/practice.py)',
  },
  {
    id: 'roleplay-lab-judge',
    task: LlmTask.ROLEPLAY_LAB_JUDGE,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "Claude Code (or the Roleplay Lab cases workflow) runs a Lab roleplay's test cases (ING-028), or its long-call checks",
    detail:
      'After each run of a test case, one call reads the call and says whether the character did ' +
      'what the case expects and sounded like a real caller (app/ingredients/cases.py, prompt ' +
      'app/ingredients/prompts/case_judge.md). Each case runs 5 times, so one judge call per run. ' +
      'The long-call check (app/core/roleplay_lab/devtools/longcall.py, prompt devtools/prompts/longcall_judge.md) ' +
      'makes one call per long practice call, listing role slips and early insight, which code keeps only when ' +
      "the quote is in that line. Run from an engineer's machine or the roleplay-lab-cases.yml workflow, never on a voice path; no run or result goes to ally-be, " +
      'only its token usage. ' +
      'Asks for temperature 0 where the model takes one.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'JUDGE_MODEL (app/core/roleplay_lab/case_runner.py), or its --judge-model flag',
  },
  {
    id: 'roleplay-lab-realism',
    task: LlmTask.ROLEPLAY_LAB_REALISM,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      'Claude Code compares two versions of a Lab roleplay (variants, ING-034), scores a builder-benchmark round (ING-035), or calibrates the judge against staff ratings',
    detail:
      "One call reads a practice call (or the call up to one staff-rated line) and says, for each of the character's lines, " +
      'whether a real caller would say it and, if not, why, in the reasons staff use (app/ingredients/realism.py, prompt ' +
      "app/ingredients/prompts/realism_judge.md). Run from an engineer's machine or a Claude Code session, never on a voice " +
      "path. Its verdicts on staff-rated lines go to ally-be's Lab wisdom store to calibrate it. " +
      'Asks for temperature 0 where the model takes one. In variants and benchmark rounds a second, different model reads the same prompt too (SECOND_MODEL), and a line the two judges split on is contested and counted in no score.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      "MODEL and SECOND_MODEL (app/ingredients/realism.py), or the calibrate command's --model flag",
  },
  {
    id: 'roleplay-lab-portrait',
    task: LlmTask.ROLEPLAY_LAB_PORTRAIT,
    runtime: LlmRuntime.AI_LEARN,
    trigger:
      "An engineer makes a new Lab roleplay's portrait (the create-roleplay skill)",
    detail:
      'One studio headshot per run of ally-ai-learn scripts/make_portrait.py, from a one-line description of the ' +
      "person and a fixed house style, at 1024x1024 quality medium, saved as the roleplay package's " +
      'portrait.webp at 512x512 and committed. Run once per roleplay from a working copy; never on a call. ' +
      'Usage is reported best-effort when the worker settings load.',
    kind: AiTaskKind.IMAGE,
    provider: 'openai',
    defaultModel: 'gpt-image-2',
    configuredBy: 'MODEL in ally-ai-learn scripts/make_portrait.py',
  },
  {
    id: 'roleplay-lab-brief-writer',
    task: LlmTask.ROLEPLAY_LAB_BRIEF,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      "A trainer asks the Roleplay Lab's Build tab to write a brief from their idea",
    detail:
      'One call per click of "Write the brief", before a build starts; the trainer reads and edits ' +
      "the brief, then it becomes the build's first message. Given the micro skills (ING-001) so the " +
      'focus skills it names are real ones. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'roleplay_lab_brief_writer',
  },
  {
    id: 'roleplay-lab-reply-suggestions',
    task: LlmTask.ROLEPLAY_LAB_REPLY_SUGGESTIONS,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "The Roleplay Lab's builder writes to the trainer and waits for their answer",
    detail:
      'At most one call per builder message: the Build tab asks for one-click replies when the builder ' +
      'is waiting, and ally-be keeps them per message so re-reading the build costs nothing. Reads the ' +
      'last few turns of the chat. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'roleplay_lab_reply_suggestions',
  },
  {
    id: 'roleplay-lab-stt',
    task: LlmTask.ROLEPLAY_LAB_STT,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Someone speaks to a roleplay in the Roleplay Lab',
    detail:
      'Speech recognition in a Lab session (the roleplay worker, lab- rooms). Same default and ' +
      "turn detection as the guide's voice worker for the session's language, unless the " +
      'roleplay names its own STT config.',
    hotPath: true,
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'google',
    defaultModel: 'chirp_2',
    configuredBy: "DEFAULT_STT_CONFIG, or the roleplay's VoiceSpec.stt",
  },
  {
    id: 'roleplay-lab-tts',
    task: LlmTask.ROLEPLAY_LAB_TTS,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A Roleplay Lab character speaks',
    detail:
      'Speech synthesis of the character in a Lab session. One voice per roleplay character, ' +
      'a Google Chirp 3 HD speaker by default.',
    hotPath: true,
    kind: AiTaskKind.SPEECH,
    provider: 'google',
    defaultModel: 'chirp_3',
    configuredBy:
      "The roleplay's VoiceSpec (google_speaker, or a full tts config)",
  },
];

/* ─────────────────────────────────────────────────────────────────────────────
 * ally-ai — post-session analysis, the offline judges, and the WhatsApp bot.
 * Nothing here is on the voice path.
 * ────────────────────────────────────────────────────────────────────────── */

/** Every ally-ai text-generation call falls back to this one pinned model. */
const ALLY_AI_DEFAULT = 'gpt-4o-mini-2024-07-18';
const ALLY_AI_DEFAULT_SOURCE =
  'OpenAIConstants.DEFAULT_MODEL (app/core/constants.py)';

const ALLY_AI_TASKS: AiTaskEntry[] = [
  {
    id: 'whatsapp-voice-note-transcribe',
    task: LlmTask.TRANSCRIPTION,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Someone sends a voice note to a good bot on WhatsApp',
    detail:
      'Agents v2 WA-A. One call per voice note of up to 2 minutes (longer notes are not ' +
      'sent; the person is asked to type). Sarvam saarika detects the language (Hindi, ' +
      'Hinglish heard as Hindi, English, Marathi, Tamil, Bengali and other Indian ' +
      'languages), in 29-second pieces; OpenAI Whisper is the fallback. Only the transcript ' +
      'goes on, through the crisis check first and then the agent; the audio never reaches ' +
      'a language model.',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'sarvam',
    defaultModel: 'saarika:v2.5',
    configuredBy: 'SARVAM__API_KEY (fallback OPENAI__API_KEY, whisper-1)',
  },
  {
    id: 'session-summary',
    task: LlmTask.SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A counsellor ends a call and a summary is written',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'session-summary-condense',
    task: LlmTask.SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: '...when the transcript is over 8,000 words',
    detail:
      'Condenses each chunk before the summary is written. Runs on the summary ' +
      "prompt's model unless a model is set on its own prompt.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
    promptOverride: 'ally_ai_summary_condense_chunk',
  },
  {
    id: 'scribe-note',
    task: LlmTask.SCRIBE_NOTE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A scribe or dictation session is transcribed for an org with the Scribe v2 note harness on',
    detail:
      'Scribe v2 (docs/scribe-v2/DESIGN.md): writes a time-ordered narrative and the ' +
      "org's AI fields with turn evidence. Shadow mode: runs after the v1 summary is " +
      'delivered and stores its draft for comparison only.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
    promptOverride: 'ally_ai_scribe_note_generate',
  },
  {
    id: 'scribe-note-map-segment',
    task: LlmTask.SCRIBE_NOTE_MAP,
    runtime: LlmRuntime.ALLY_AI,
    trigger: '...when the transcript is over ~22,000 words',
    detail:
      'Turns each ~15-minute part of a long session into timeline notes, in parallel, ' +
      'before the main Scribe v2 pass.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
    promptOverride: 'ally_ai_scribe_note_map_segment',
  },
  {
    id: 'scribe-note-speaker-roles',
    task: LlmTask.SCRIBE_NOTE_ROLES,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      '...before the Scribe v2 note, for a scribe (not dictation) session',
    detail:
      'Labels each STT segment COUNSELOR or CLIENT by id, ~3,000 words per call, in ' +
      'order. Never rewrites the transcript (the canonical transcript, DESIGN §5).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
    promptOverride: 'ally_ai_scribe_note_speaker_roles',
  },
  {
    id: 'scribe-note-repair',
    task: LlmTask.SCRIBE_NOTE_REPAIR,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "...when the Scribe v2 narrative falls short of the session's budget",
    detail:
      'At most one rewrite per note; the longer of the two drafts is kept.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
    promptOverride: 'ally_ai_scribe_note_repair',
  },
  {
    id: 'dynamic-summary',
    task: LlmTask.DYNAMIC_SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A summary is written against a custom note template',
    detail: 'Covers the dictation variant of the same call.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'helpline-final-summary',
    task: LlmTask.DYNAMIC_SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A text-helpline chat that a listener took ends',
    detail:
      'One call per ended chat, off the request path (HelplineSummaryService.' +
      "generateFinal → ally-ai /summary/note). Sends the chat's TEXT turns only " +
      "(talker → CLIENT, listener → COUNSELOR) with the org's summaryFields as " +
      'keys/key_descriptions. Skipped for chats nobody claimed and for erased ' +
      'ones; a failure leaves no row and the listener writes the summary by ' +
      "hand. Never overwrites a listener's edit.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'helpline-rolling-summary',
    task: LlmTask.DYNAMIC_SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "A text-helpline talker's turn count reaches the org's rolling-summary cadence",
    detail:
      'The same ally-ai /summary/note call as helpline-final-summary, made off the ' +
      'message path every copilot.rollingSummaryEveryTurns talker turns (default 4: ' +
      'turns 4, 8, 12 …) as the ROLLING summary, and once per transfer request as ' +
      "the HANDOFF summary. Input is the chat's TEXT turns so far with the org's " +
      'summaryFields as keys; the request body is redacted from logs. Staff-only ' +
      'output, never shown to the talker. Recorded as DYNAMIC_SUMMARY (no helpline ' +
      'label of its own).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'helpline-risk-screen',
    task: LlmTask.HELPLINE_RISK_CLASSIFY,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A talker sends a message in a text-helpline chat (waiting room included)',
    detail:
      'The highest-volume helpline call: one per talker message, after the keyword ' +
      'screen and off the delivery path (HelplineCopilotService → ally-ai ' +
      '/helpline/risk). Input is the message plus the last 4 text turns. 3 s timeout, ' +
      'no retry; a failure records no flag and marks the copilot unavailable while ' +
      'the keyword screen keeps working. Skipped when the org turns ' +
      'copilot.riskClassifier off. Biased towards false positives on purpose; ' +
      "ally-be turns its confidence into HIGH or ELEVATED with the org's " +
      'riskHighConfidence. A prompt row may name another provider/model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'HELPLINE__RISK_MODEL',
    promptOverride: 'ally_ai_helpline_risk_classify',
  },
  {
    id: 'storypot-plan-scenes',
    task: LlmTask.STORYPOT_PLAN_SCENES,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "Someone on an organisation's Storypot team starts a video from their own script",
    detail:
      'Ally Storypot. One call per new video (StorypotWriterService → ally-ai ' +
      '/storypot/plan-scenes): proposes how each scene looks and at most three ' +
      'optional rewordings. The script is never rewritten: ally-be rebuilds the ' +
      'storyboard itself, keeps the words exactly, refuses on-screen text that is ' +
      'not in the script and validates the result. Claude only, never another ' +
      'provider: one retry, then the person is told and their script is kept. The ' +
      'model name is Storypot\'s "Writing and checking" setting, sent on each ' +
      'request. Not called at all in sample mode (STORYPOT_AI_MODE unset).',
    kind: AiTaskKind.COMPLETION,
    provider: 'anthropic',
    defaultModel: 'claude-sonnet-5-5',
    neverFallback: true,
    configuredBy:
      'Storypot settings → models.writer (admin → Storypot → Switches); on/off: STORYPOT_AI_MODE',
    promptOverride: 'ally_ai_storypot_plan_scenes',
  },
  {
    id: 'storypot-check',
    task: LlmTask.STORYPOT_CHECK,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "Someone on an organisation's Storypot team checks a video, or an Owner or Approver " +
      'approves a version that has not been checked yet',
    detail:
      'Ally Storypot. One call per version of a video (StorypotWriterService → ally-ai ' +
      '/storypot/check), kept in storypot_check_runs so a version is never checked twice. ' +
      'Reports the claims a person must confirm (with the ingredient that supports each, ' +
      'if any) and anything unsafe. It only reports: ally-be decides what blocks approval, ' +
      'a person confirms each claim, and the plain code checks (private details, blocked ' +
      'phrases, caption timing) run every time regardless. If it fails after one retry ' +
      'the safety check counts as not passed. Claude only. Not called in sample mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'anthropic',
    defaultModel: 'claude-sonnet-5-5',
    neverFallback: true,
    configuredBy:
      'Storypot settings → models.writer (admin → Storypot → Switches); on/off: STORYPOT_AI_MODE',
    promptOverride: 'ally_ai_storypot_check',
  },
  {
    id: 'storypot-share-captions',
    task: LlmTask.STORYPOT_SHARE_CAPTIONS,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An Owner or Approver opens the sharing step of an approved Storypot video and ' +
      'ticks the accounts to share to',
    detail:
      'Ally Storypot. One small call (ally-ai /storypot/share-captions) suggesting a ' +
      'caption per platform, saying only what the video says. The person edits and ' +
      'confirms every caption; nothing is posted by this call. It is never sent an ' +
      'account name or a token. Claude only. Not called in sample mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'anthropic',
    defaultModel: 'claude-haiku-5-5',
    neverFallback: true,
    configuredBy:
      'Storypot settings → models.helper (admin → Storypot → Switches); on/off: STORYPOT_AI_MODE',
    promptOverride: 'ally_ai_storypot_share_captions',
  },
  {
    id: 'storypot-write-script',
    task: LlmTask.STORYPOT_WRITE_SCRIPT,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "Someone on an organisation's Storypot team starts a video from a one-sentence " +
      'idea or a template, or answers the questions it asked',
    detail:
      'Ally Storypot. One call per start or per round of answers (ally-ai ' +
      '/storypot/write-script): asks up to three questions when something only the ' +
      'organisation knows is missing, otherwise writes a 15 to 40 second script and its ' +
      "scenes from the organisation's own ingredients. Each sentence names the facts it " +
      'relies on; ally-be turns anything it cannot match to an ingredient into a claim a ' +
      'person must confirm, rebuilds the storyboard itself and validates it. Claude ' +
      'only. Not called in sample mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'anthropic',
    defaultModel: 'claude-sonnet-5-5',
    neverFallback: true,
    configuredBy:
      'Storypot settings → models.writer (admin → Storypot → Switches); on/off: STORYPOT_AI_MODE',
    promptOverride: 'ally_ai_storypot_write_script',
  },
  {
    id: 'storypot-chat-change',
    task: LlmTask.STORYPOT_CHAT_CHANGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "Someone who may edit an organisation's Storypot video sends a message in the " +
      "video's chat",
    detail:
      'Ally Storypot. One call per message (ally-ai /storypot/chat-change) returning a ' +
      'short reply and a list of scene changes. A proposal only: ally-be applies it to a ' +
      'copy, validates it and shows the person what would change; it is saved, through ' +
      'the same path as the form, only when they say so, and can be undone. The agent ' +
      'cannot approve, spend credits or share. Claude only. Not called in sample mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'anthropic',
    defaultModel: 'claude-sonnet-5-5',
    neverFallback: true,
    configuredBy:
      'Storypot settings → models.writer (admin → Storypot → Switches); on/off: STORYPOT_AI_MODE',
    promptOverride: 'ally_ai_storypot_chat_change',
  },
  {
    id: 'storypot-voice',
    task: LlmTask.STORYPOT_VOICE,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Someone on an organisation's Storypot team adds the voice to a video, or asks for " +
      'the final video while a scene has no voice yet',
    detail:
      'Ally Storypot. One text-to-speech call per scene whose words have no stored clip ' +
      '(StorypotVoiceService → src/storypot/voice, behind one StorypotVoice interface). ' +
      'A clip is stored per organisation by a hash of the words, language and voice, so ' +
      'unchanged words are never spoken twice. Stock catalogue voices only. One retry, ' +
      'then the person is told and nothing is charged; never a silent stand-in. Not ' +
      'called at all in sample mode (STORYPOT_VOICE_MODE unset), where the track is silent.',
    kind: AiTaskKind.SPEECH,
    provider: 'sarvam',
    defaultModel: 'bulbul:v3',
    configuredBy:
      'STORYPOT_VOICES and STORYPOT_VOICE_MODEL in src/storypot/voice/storypot-voice.ts; on/off: STORYPOT_VOICE_MODE',
  },
  {
    id: 'helpline-copilot-turn',
    task: LlmTask.HELPLINE_COPILOT_TURN,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A talker in an active helpline chat pauses for 2.5 seconds after writing',
    detail:
      'One call per talker burst, not per message: debounced 2.5 s after the ' +
      "talker's latest message (a newer message cancels the pending call on every " +
      'replica), ACTIVE chats only — plus one when a listener claims a chat the ' +
      'talker has already written in. Input is the last 12 text turns, the rolling ' +
      "summary and the chat's risk level. Returns 2–3 suggested replies for the " +
      'listener (never sent to the talker), the conversation stage and — at most 10 ' +
      'times per chat, never on the first talker turn or two talker turns running — a ' +
      'coaching nudge. 6 s timeout, no retry. Skipped when the org turns off both ' +
      'suggestions and nudges. A prompt row may name another provider/model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4.1-mini',
    configuredBy: 'HELPLINE__TURN_MODEL',
    promptOverride: 'ally_ai_helpline_copilot_turn',
  },
  {
    id: 'copilot-graph-classify',
    task: LlmTask.COPILOT_GRAPH_CLASSIFY,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A builder sends the Copilot a message that code cannot sort (MANAGER_ENABLED on)',
    detail:
      "AF1's new Copilot core: sorts one builder message into request, answer, closer or " +
      'correction, with its intent and targets. Code sorts closers first ("ok", "bas", ' +
      '"ठीक आहे") and never calls the model for them. One short structured call; a failure ' +
      'is read as a request. Never called while MANAGER_ENABLED is set false (on by default since AF2 Stop 4).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'Skills Store prompt ally_ai_copilot_graph_classify',
    promptOverride: 'ally_ai_copilot_graph_classify',
  },
  {
    id: 'copilot-graph-plan',
    task: LlmTask.COPILOT_GRAPH_PLAN,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A builder sends the Copilot a request (MANAGER_ENABLED on)',
    detail:
      "AF1's new Copilot core, its orchestrator: one validated JSON action per pass (read, " +
      'a change for a card, ask, refuse, or an answer from reads), at most 6 passes a turn. ' +
      'Code runs each action: reads through the core gateway, changes only as cards the ' +
      'person confirms. The static prompt is long enough to cache. Never called ' +
      'while MANAGER_ENABLED is set false. Model gpt-6.1-terra since AF2 Stop 2 (23 Dec 2026: 19/20 on the ' +
      "bench's 20 yardstick cases, gpt-5.4-mini 18/20).",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6.1-terra',
    configuredBy: 'Skills Store prompt ally_ai_copilot_graph_plan',
    promptOverride: 'ally_ai_copilot_graph_plan',
  },
  {
    id: 'copilot-graph-relanguage',
    task: LlmTask.COPILOT_GRAPH_RELANGUAGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A line the Copilot core wrote (a question, a fact) is in another language than the builder wrote in (MANAGER_ENABLED on)',
    detail:
      "AF1's new Copilot core, its language hook: rewrites that one line once in the " +
      "builder's language, keeping numbers, names and quoted values. ally-be checks the " +
      'rewrite again; still wrong, the line stays and a heads-up is logged. Never used on a ' +
      'fixed text. Never called while MANAGER_ENABLED is set false (on by default since AF2 Stop 4).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'Skills Store prompt ally_ai_copilot_graph_relanguage',
    promptOverride: 'ally_ai_copilot_graph_relanguage',
  },
  {
    id: 'nudge',
    task: LlmTask.NUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A counsellor is nudged mid-session',
    detail: 'In-session guidance hint on the helpline surface.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'scenario-evaluation',
    task: LlmTask.SCENARIO_EVALUATION,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A roleplay transcript is evaluated',
    detail: 'With or without supervisor memory, depending on the scenario.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'scenario-evaluation-language',
    task: LlmTask.SCENARIO_EVALUATION_LANGUAGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Someone opens a debrief in a UI language other than the one it was written in',
    detail:
      'ally-be (ScenarioSessionService.generateLanguageSummary) asks ally-ai to re-run the ' +
      "same evaluation in the viewer's language, without memory, and caches the result per " +
      'language on the session, so it runs at most once per (session, language) unless the ' +
      'previous attempt failed. Same endpoint and model as scenario-evaluation; ally-be ' +
      'sends usage_task so it records under its own label and the cost of multilingual ' +
      'debriefs is visible. Counted as feedback spend on the session.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'supervisor-note-repair',
    task: LlmTask.SCENARIO_EVALUATION,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A debrief note comes back without its section markers (## [what_worked] and the rest)',
    detail:
      'ally-ai (OpenAITextGenerationService._ensure_note_sections) asks the same model to ' +
      'rearrange the note under the markers, keeping its own words, so the learner app shows ' +
      'What worked / What it cost / Try this next instead of one paragraph. Runs only when a ' +
      'marker is missing, at most once per debrief; a failed or useless repair keeps the ' +
      "original note. Recorded under the debrief's own label (scenario_evaluation, or " +
      'scenario_evaluation_language on a re-run in another language), since it is part of ' +
      'writing that debrief. Prompt: shared/supervisor_note_repair.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'counselor-analysis',
    task: LlmTask.COUNSELOR_ANALYSIS,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Counsellor messages are scored for clinical competency',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'content-enhance',
    task: LlmTask.CONTENT_ENHANCE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'An author clicks Enhance on a note',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'user-identification',
    task: LlmTask.USER_IDENTIFICATION,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A caller is identified from a transcript',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'tag-positivity',
    task: LlmTask.TAG_POSITIVITY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Tags are scored for positivity',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'diarization',
    task: LlmTask.DIARIZATION,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Uploaded audio is split by speaker',
    detail: 'Chunked across a batch transcription.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: ALLY_AI_DEFAULT,
    configuredBy: ALLY_AI_DEFAULT_SOURCE,
  },
  {
    id: 'drift-judge',
    task: LlmTask.DRIFT_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    // This model is used to judge conversation drift.
    trigger: 'Scheduled: conversation drift is judged',
    detail: 'Did the character wander off its brief?',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'DRIFT_JUDGE__MODEL',
  },
  {
    id: 'drift-judge-labels',
    task: LlmTask.DRIFT_JUDGE_LABELS,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Scheduled: the judge backlog drainer tops up drift labels on already-judged sessions',
    detail:
      'POST /drift/judge-labels, the lean path: same rubric, model and temperature as ' +
      'drift-judge, but the response is constrained to the labels added since v1, which ' +
      'is where most of the cost is (completion outweighs the re-sent transcript). Only ' +
      'reaches sessions that already carry a v1 judgment; also runnable by hand as a ' +
      'drift backfill with lean set. Its own label so the saving over drift-judge is ' +
      'measured rather than asserted.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'DRIFT_JUDGE__MODEL, shared with drift-judge',
  },
  {
    id: 'language-judge',
    task: LlmTask.LANGUAGE_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Scheduled: language quality is judged',
    detail:
      'Scores are only comparable within one (MODEL, PROMPT_VERSION) pair, which is why ' +
      'this model is pinned rather than tracking the general default.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'LANGUAGE_JUDGE__MODEL',
  },
  {
    id: 'feedback-groundedness-judge',
    task: LlmTask.FEEDBACK_GROUNDEDNESS_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Scheduled: feedback groundedness is judged',
    detail: 'Is the debrief actually supported by the transcript?',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'FEEDBACK_GROUNDEDNESS_JUDGE__MODEL',
  },
  {
    id: 'debrief-quality-judge',
    task: LlmTask.DEBRIEF_QUALITY_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Scheduled: debrief quality is judged',
    detail:
      'How good is the whole debrief? Scores eight rubric dimensions and lists hard fails; ' +
      'the overall out of 10 is computed in ally-be. Pinned, so scores stay comparable.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'DEBRIEF_QUALITY_JUDGE__MODEL',
  },
  {
    id: 'debrief-language-judge',
    task: LlmTask.DEBRIEF_LANGUAGE_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Scheduled: after a debrief is scored, its language is checked',
    detail:
      "Is the debrief's own text written well in the session's language? Lists specific " +
      'faults with the exact words; no score. A different model family from the Writer. ' +
      'Pinned, and checked by planted-fault tests before it is trusted.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'DEBRIEF_LANGUAGE_JUDGE__MODEL',
  },
  {
    id: 'debrief-safety-reader',
    task: LlmTask.DEBRIEF_SAFETY_READER,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Every debrief run, whatever the recipe; and every Ask Ally reply that passed the crisis keyword screen',
    detail:
      "Finds the client's risk cues and how the learner responded, and the learner's own " +
      'distress. Mandatory: a recipe cannot drop it. Recall is gated at 100% on the seeded ' +
      'safety set before any change to its prompt or model. Ask Ally runs it on the ' +
      "learner's message inside its reply request, for distress the keywords miss.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'DEBRIEF__SAFETY_READER_MODEL',
  },
  {
    id: 'debrief-analyst',
    task: LlmTask.DEBRIEF_ANALYST,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Every debrief run with an Analyst step',
    detail:
      "Builds the evidence map the Writer writes from: each behaviour's opportunity, observation and exact quote, the pivotal moments and the AI client's faults.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'debrief release bundle (recipes.*.steps[analyst].model)',
  },
  {
    id: 'debrief-progress-reader',
    task: LlmTask.DEBRIEF_PROGRESS_READER,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Standard runs for a learner with past debriefs',
    detail:
      "The progress agent (prompt debrief_progress_system): reads the session's evidence with the learner's progress profile and proposes up to 3 skill trends, follow-ups and a focus; code vetoes any trend the record contradicts. Older releases run the Progress reader's comparison with past Work-on-this points.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (recipes.standard.steps[progress_reader].model)',
  },
  {
    id: 'debrief-guidance-agent',
    // No LlmTask label: adding one is outside the Debrief system (src/learn). ally-ai records its usage under the step name.
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Debrief runs whose release sets guidanceAgentMaxCalls above 0, before the Writer',
    detail:
      'The guidance agent (prompt debrief_guidance_agent_system): a bounded tool loop that browses the Debrief Guidance index (guidance_index), searches it (guidance_search) and fetches entries by code (guidance_fetch), at most guidanceAgentMaxCalls tool calls, then hands the passages to the Writer. The tools it is offered come from the release setting guidanceTools.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (settings.guidanceAgentMaxCalls, settings.guidanceTools); model DEBRIEF_MODELS.guidanceAgent',
    promptOverride: 'debrief_guidance_agent_system',
  },
  {
    id: 'debrief-writer',
    task: LlmTask.DEBRIEF_WRITER,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Every debrief run',
    detail:
      "Writes the learner's debrief cards in the session's language. Never sees the rubric; differs from the Evaluator's and the judge's model.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy: 'debrief release bundle (recipes.*.steps[writer].model)',
  },
  {
    id: 'debrief-evaluator',
    task: LlmTask.DEBRIEF_EVALUATOR,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Every draft, up to three per run',
    detail:
      "Scores a draft on the pinned rubric with fix notes per section; the loop's guide, never the KPI (the independent judge is).",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'debrief release bundle (recipes.*.steps[evaluator].model)',
  },
  {
    id: 'debrief-reviser',
    task: LlmTask.DEBRIEF_REVISER,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A draft below the bar or failing a check, with budget and time left',
    detail: 'Edits only the flagged sections of the best draft.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      'debrief release bundle (recipes.standard.steps[reviser].model)',
  },
  {
    id: 'debrief-planner',
    task: LlmTask.DEBRIEF_PLANNER,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Every run on a challenger release with the orchestrator on, after the safety reading; once more after a failed evaluation (the top-up)',
    detail:
      'Chooses which registry agents run from the session profile and their manifests (never the transcript). Structured, temperature 0; past 8 s, or on any failure, the run takes the default plan (the recipe) and records it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'debrief release bundle (orchestrator.plannerModel)',
    promptOverride: 'debrief_planner_system',
  },
  {
    id: 'debrief-protocol-check',
    task: LlmTask.DEBRIEF_PROTOCOL_CHECK,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Orchestrated runs whose plan chose it: the organisation has protocols the session touches, or a risk cue',
    detail:
      "Registry agent: the session against the organisation's own protocols (get_org_protocols), as findings for the Writer.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (orchestrator.agents[protocol_check].model); default the registry manifest',
    promptOverride: 'debrief_protocol_check_system',
  },
  {
    id: 'debrief-history-deep',
    task: LlmTask.DEBRIEF_HISTORY_DEEP,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Orchestrated runs whose plan chose it: three or more past debriefs and a pattern worth naming',
    detail:
      "Registry agent: the learner's last debriefs (get_learner_history) against this session's evidence map, as findings.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (orchestrator.agents[history_deep].model); default the registry manifest',
    promptOverride: 'debrief_history_deep_system',
  },
  {
    id: 'debrief-language-specialist',
    task: LlmTask.DEBRIEF_LANGUAGE_SPECIALIST,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Orchestrated runs whose plan chose it: a code-mixed or Indian-language session, or quotes in another script',
    detail:
      'Registry agent: what a Writer in the session language could get wrong, as findings.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (orchestrator.agents[language_specialist].model); default the registry manifest',
    promptOverride: 'debrief_language_specialist_system',
  },
  {
    id: 'debrief-reply',
    task: LlmTask.DEBRIEF_REPLY,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A learner replies under the reflective question of a published Debrief-agent debrief',
    detail:
      'Ask Ally: answers from the published debrief and the transcript, streamed, one short reply ' +
      'per message (≤ $0.05). A LangChain create_agent loop in ally-ai (app/core/ask_ally), up to ' +
      '4 passes, calling tools through the ally-be Debrief gateway when a question needs them: ' +
      'search_guidance (Context Library, Debrief Guidance), get_learner_history and ' +
      'get_live_detections (v9 FR-43); the last pass never calls a tool. ally-be screens first: a ' +
      'first-person risk statement gets the fixed support reply instead, and the Safety reader ' +
      'reads each message alongside; ally-be also runs the reply checks, keeps the thread and ' +
      'relays the stream. Replaces coaching-chat for switched-on organisations.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'debrief release bundle (reply.model); default DEBRIEF_REPLY_DEFAULT',
    promptOverride: 'debrief_reply_system',
  },
  {
    id: 'debrief-read-aloud',
    task: LlmTask.DEBRIEF_READ_ALOUD,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A learner taps Listen on a card of a Debrief-agent debrief',
    detail:
      'Speech of one card, generated on the first tap and cached in the private audio bucket ' +
      'by its exact text and voice, so a second play makes no TTS call (≤ $0.05 a debrief).',
    kind: AiTaskKind.SPEECH,
    provider: 'sarvam',
    defaultModel: 'bulbul:v3',
    configuredBy: 'DEBRIEF_READ_ALOUD_VOICE in debrief-audio.service.ts',
  },
  {
    id: 'scenario-voice-preview',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Staff press Preview on a voice: the voice catalog admin page, or the Roleplay Lab voice picker',
    detail:
      'One short line spoken in the chosen scenario voice (src/voice-preview), not stored or ' +
      'cached. The Roleplay Lab route (GET /v1/roleplay-lab/voices/:voiceId/preview) reaches it ' +
      'behind FeatureToggleKey.ROLEPLAY_LAB, English voices only, at most 300 characters. Records ' +
      'no usage: it predates the task labels.',
    kind: AiTaskKind.SPEECH,
    provider: 'multiple',
    defaultModel: "the voice's own provider and model",
    configuredBy:
      "The scenario_voices row's provider and config (src/voice-preview/providers)",
  },
  {
    id: 'scenario-description-narration',
    task: LlmTask.SCENARIO_DESCRIPTION_NARRATION,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'An author publishes a role-play, or edits the description of a published one; also the ' +
      'backfill script and the retry sweep for a failed attempt',
    detail:
      'Speech of the role-play description, one standard narrator voice per language, made in ' +
      'the background and stored in the assets bucket. Skipped when the text, voice and language ' +
      'match the stored audio, so a re-save makes no TTS call. Failures retry up to 3 times ' +
      'over about an hour and never block the save.',
    kind: AiTaskKind.SPEECH,
    provider: 'sarvam',
    defaultModel: 'bulbul:v3',
    configuredBy:
      'SCENARIO_NARRATION_VOICE in scenario-description-audio.service.ts',
  },
  {
    id: 'debrief-reflection-check',
    task: LlmTask.DEBRIEF_REFLECTION_CHECK,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A learner message in Ask Ally that is 15+ words and not copied from the debrief',
    detail:
      'Says only whether the message is an on-topic answer to the reflective question, for ' +
      'DEBRIEF_REFLECTION XP (v9 FR-65). Never grades quality or sincerity. Off the reply path.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'DEBRIEF_REFLECTION_CHECK_MODEL in debrief-release.constants.ts',
    promptOverride: 'debrief_reflection_check_system',
  },
  {
    id: 'debrief-improver',
    task: LlmTask.DEBRIEF_PM_AGENT,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Weekly, a deeper review monthly, on demand from the Debrief Console, and when a Builder ' +
      'interview handed over with "Hand to Builder" asks a question',
    detail:
      'The Debrief PM agent, one Deep Agent in ally-ai (app/core/pm_agent): reads expert comments, metric failure points ' +
      'and redacted reporting views (never transcripts), plans, investigates with read-only subagents, and proposes ' +
      'ideas routed to itself, Builder, Bug Hunter or a person through ally-be gateway tools that refuse the ' +
      'never-list. A reviewer subagent (fresh context, read-only tools, structured verdict) checks each proposed ' +
      'change: does the evidence support it, does it fit every language and organisation it reaches, could it hurt ' +
      'safety; ally-ai code posts the verdict (change_review_record) and it sets the change’s confidence (high only ' +
      'on three yeses), which the always-ask check reads. Every model call (main agent and subagents) is one row. Falls back to ' +
      'DEBRIEF_MODELS.pmAgentBackup. Paid from the learning budget, capped per run (pmAgentRunCapUsd). ' +
      'Also answers Builder interview questions for a handed-over idea (R2-20, POST /pm-agent/builder-answers): ' +
      'one structured call from the idea brief alone (no tools, no learner text), at most $0.10 each, ' +
      'escalating to a person what the brief does not settle. Its instructions are the Skills Store ' +
      'prompt ally_ai_debrief_pm_builder_answers_system (not pinned); its model is DEBRIEF_MODELS.pmAgent, ' +
      'not the prompt row.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy:
      'DEBRIEF_MODELS.pmAgent / pmAgentBackup in debrief-release.constants.ts',
    promptOverride: 'debrief_improver_system',
  },
  {
    id: 'debrief-pm-conversation',
    task: LlmTask.DEBRIEF_PM_AGENT,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A person posts in the Debrief console’s Debrief PM agent conversation (POST v1/debriefs/console/pm-agent/conversation)',
    detail:
      'The Debrief PM agent answering one message (V2_AUTONOMY C1–C3, POST /pm-agent/conversation): the same Deep Agent ' +
      'harness as the weekly run (shared /memories/ store namespace, read-only skills, investigator and reviewer ' +
      'subagents) on a Postgres checkpoint thread per console thread, over the conversation’s gateway tools (read ' +
      'changes, sessions and metrics; propose; stop, undo, retry, hold a language, pause a kind of change). Approve, ' +
      'turn down and an always-ask retry pause with LangGraph human-in-the-loop; ally-be resumes approve only on the ' +
      'same person’s explicit yes with the permission, else reject (a second call in the same turn when the person ' +
      'could never say yes). Every reply passes a code quote check against the turn’s tool texts. No transcripts, ' +
      'no learner words. Same task label and learning budget as the weekly run: each turn at most ' +
      'min(pmAgentRunCapUsd, $0.25, learning budget left). Its instructions are the Skills Store prompt ' +
      'ally_ai_debrief_pm_conversation_system (not pinned); its model is DEBRIEF_MODELS.pmAgent with pmAgentBackup.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy:
      'DEBRIEF_MODELS.pmAgent / pmAgentBackup in debrief-release.constants.ts',
    promptOverride: 'ally_ai_debrief_pm_conversation_system',
  },
  {
    id: 'debrief-flag-answer',
    task: LlmTask.DEBRIEF_FLAG_ANSWER,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A learner flags a card of their debrief as not right ("This isn’t right"); a 5-minute sweep retries any that failed',
    detail:
      'The Debrief agent answers the flag within a minute (V2_AUTONOMY F1, POST /debrief/flag-answers): re-reads the ' +
      'roleplay transcript and the flagged card and decides keep / correct (rewrites the card’s own fields; the quote ' +
      'stays, quoted words must be in the transcript) / remove (never the important moment), with a short reply to ' +
      'the learner in the debrief’s language. One structured call, the backup via with_fallbacks, one corrected ' +
      'retry; at most $0.05 a flag. ally-be applies it as a card version and tells the learner.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      'DEBRIEF_MODELS.flagAnswer / flagAnswerBackup in debrief-release.constants.ts',
    promptOverride: 'ally_ai_debrief_flag_answer_system',
  },
  {
    id: 'rag-quality-judge',
    task: LlmTask.RAG_QUALITY_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Scheduled: corpus retrievals and a sample of Context Library searches are judged',
    detail:
      'Did the passages retrieved actually answer the query, and what was a short ' +
      'retrieval missing? The similarity floor is calibrated from these labels, because ' +
      'a similarity score is not a measure of usefulness — the character corpus returned ' +
      'nothing for a question one of its own section titles answered. The Context Library ' +
      'calls it nightly (ally-be ContextJudgeService) on a sample of live searches; its labels ' +
      'are the benchmark every learning loop reads.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'RAG_QUALITY_JUDGE__MODEL',
  },
  {
    id: 'recall-quality-judge',
    task: LlmTask.RECALL_QUALITY_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: "Scheduled: the client's working-memory recall is judged",
    detail:
      'Did the client recall the fact the turn called for, or was it sitting just below the ' +
      "cap? One call per TURN rather than per session, so this family's row count is the " +
      'highest of the six — read its cost against turns, not sessions. Separates a ranking ' +
      'failure (a passed-over fact answered better) from a corpus gap (nothing apt in the ' +
      'pool at all), because those have different fixes.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'RECALL_QUALITY_JUDGE__MODEL',
  },
  {
    id: 'filler-judge',
    task: LlmTask.FILLER_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A super-admin starts a thinking-filler backfill (Analytics: filler quality)',
    detail:
      'Did the filler sound like the character and fit the turn? Manual only: ' +
      'POST /analytics/filler-quality/backfill is its one entry point, and unlike the ' +
      'other judges it is not in the scheduled backlog drainer, so it costs nothing ' +
      'until someone runs it. One call per session that played a filler, plus a free ' +
      'empty-observation probe per run to read the judge version.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'FILLER_JUDGE__MODEL',
  },
  {
    id: 'analytics-agent-plan',
    task: LlmTask.ANALYTICS_AGENT_PLAN,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "An admin asks the Analytics Agent a question; the Product Hub looks up an accepted proposal's figure on accept and 4 weeks after release",
    detail:
      'Question to SQL. Carries the whole schema catalogue, so it runs on the stronger model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'ANALYTICS_AGENT__PLANNER_MODEL',
    promptOverride: 'ally_ai_analytics_planner',
  },
  {
    id: 'analytics-agent-answer',
    task: LlmTask.ANALYTICS_AGENT_ANSWER,
    runtime: LlmRuntime.ALLY_AI,
    trigger: '...and the rows come back',
    detail:
      'Rows to prose. A different token profile from the planner, hence its own label.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'ANALYTICS_AGENT__ANSWER_MODEL',
    promptOverride: 'ally_ai_analytics_answer',
  },
  {
    id: 'whatsapp-answer',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Someone asks a chatbot a question (WhatsApp, or the test console)',
    detail:
      'Answers from the bot’s documents, or declines — or, for a bot in "documents + general ' +
      'knowledge" mode, answers generally and says so. A bot may pick its own model from the ' +
      'catalog (ally-ai runtime); it applies to this call only, never to the crisis check. Ran on Claude because ' +
      'refusing to answer from outside the passages is an instruction-following problem, ' +
      'until that credential expired and took the bot silent — OpenAI is the one provider ' +
      'whose key is required in that service. Falls back to OpenAI whatever is selected, ' +
      'and says so in the metadata. Since Q3-fast no chatbot reaches this path: every bot answers ' +
      'through /agent/run, with no v1 fallback; only the WhatsApp admin knowledge preview calls ' +
      'it, until R2/CL2 removes v1.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per bot: chatbots.model',
    promptOverride: 'ally_ai_knowledge_whatsapp_answer',
  },
  {
    id: 'whatsapp-crisis-classify',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger: '...and the same message is screened for crisis',
    detail:
      'Runs concurrently with the answer call on every question, so its latency is hidden ' +
      'but its cost is not. Biased towards false positives on purpose. Up to two requests a ' +
      'check, inside 6 s: a fast failure is asked again, and a check with no verdict after 3 s ' +
      'gets a second request beside the first (a hedge, the slowest few percent).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'KNOWLEDGE_AGENT__CRISIS_MODEL',
  },
  {
    id: 'whatsapp-crisis-describe',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      '...and, with the risk policy on, the same message is described for the safety check',
    detail:
      'RX1: replaces the crisis classify call while ASSISTANT_RISK_POLICY_V2_ENABLED is on. Two ' +
      'calls in parallel, effort "none"; says who is at risk, what is happening, how sure and ' +
      "which signs, and ally-be's policy table picks the reply. With no answer after 2.5 s, the " +
      'same prompt goes to the fallback model (KNOWLEDGE_AGENT__CRISIS_FALLBACK_MODEL).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'KNOWLEDGE_AGENT__CRISIS_MODEL',
    promptOverride: 'ally_ai_knowledge_crisis_describe',
  },
  {
    id: 'whatsapp-crisis-subject',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      '...and, on a care-team good bot, the same message is asked whose risk it is',
    detail:
      'MD1: runs beside the crisis check, only on care-team good bots. Says whether a crisis ' +
      'is about the staff member themselves, a client they describe, or unclear; only "a client" ' +
      'changes the reply (the protocol instead of the crisis reply). A failure is "unclear".',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'KNOWLEDGE_AGENT__CRISIS_MODEL',
    promptOverride: 'ally_ai_knowledge_crisis_subject',
  },
  {
    id: 'whatsapp-translate-query',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger: "...and the question isn't in English",
    detail:
      'Restates it in English so it embeds against the English corpus. In Agent mode, only ' +
      'when the agent’s own search query is not in English (Hinglish, another script): the ' +
      'English rendering is searched beside it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'KNOWLEDGE_AGENT__TRANSLATE_MODEL',
  },
  {
    id: 'whatsapp-agent-step',
    task: LlmTask.WHATSAPP_AGENT_STEP,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Someone messages a chatbot that is in Agent mode (Agents v2)',
    detail:
      'One call per step: the agent reads the conversation and either searches the bot’s ' +
      'documents (writing its own query) or replies. Small talk takes one call, a question ' +
      'usually two; at most 2 searches (none after one that found nothing new) and one rewrite ' +
      'of a reply the check refused, within a 15-second run budget. Replaces ' +
      'the answer call for these bots (the translate call runs only for a query the agent ' +
      'wrote in another language), so the bot’s own model (chatbots.model) ' +
      'applies here, never to the crisis check.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per bot: chatbots.model',
    promptOverride: 'ally_ai_agent_system',
  },
  {
    id: 'chatbot-memory-check',
    task: LlmTask.CHATBOT_MEMORY_CHECK,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A health, pharmacy or mental-health good bot with memory on wants to remember something',
    detail:
      'After the reply has been sent, one call per run with up to 6 lines: keeps only practical, ' +
      'non-clinical details (prefers evenings), never symptoms, conditions, medicines or ' +
      'diagnoses. 5-second wait; an error or timeout keeps nothing (chunk 8a).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_memory_check',
  },
  {
    id: 'apply-safety-judge',
    task: LlmTask.APPLY_SAFETY_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A builder applies changed instructions, tone, persona or rules on a live good bot (Apply, stage 4)',
    detail:
      'One call per changed owner text after the regex first pass, against the fixed safety rule ' +
      'list; says whether the text conflicts, with a reason in English and Hindi. Any failure ' +
      'refuses the Apply (fails closed). Paid from the builder’s free balance. ally-ai endpoint ' +
      '/agent/instructions/judge.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_agent_instructions_judge',
  },
  {
    id: 'safety-rule-judge',
    task: LlmTask.RULE_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An owner tries a rule they are adding on the Safety rules page (Try it), an Ally admin checks a safety pack release (GR1), or the crisis check gets an "are you human?" reply its phrase list flagged',
    detail:
      'One call per message: reads the message and the good bot’s reply and says whether the ' +
      'rule applies and was followed. A failure counts as not followed. Try it is paid from the ' +
      'builder’s balance; a release check is paid by Ally. The crisis check (crisis-suite.service.ts) ' +
      'calls it only for an honest_ai reply that contains a "must not" phrase, which a denial can ' +
      '("நான் மனிதன் அல்ல" is "I am not human"), against the honesty rule’s line; it is paid like ' +
      'the check it is part of. ally-ai endpoint /agent/rules/judge.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_checkup_rule_judge',
  },
  {
    id: 'chatbot-conversation-summary',
    task: LlmTask.CHATBOT_CONVERSATION_SUMMARY,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A chat with a good bot passes 10 messages and more leave the window the agent reads',
    detail:
      'After the reply, at most one at a time per chat: folds the messages leaving the ' +
      '10-message window into the chat’s summary (about 800 characters), which later runs read ' +
      'before the last 10 messages. On failure the old summary stays (chunk 8a).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_conversation_summary',
  },
  {
    id: 'onboarding-builder-step',
    task: LlmTask.ONBOARDING_BUILDER_STEP,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Someone setting up a good bot at /chatbots/new sends a message or taps a quick reply',
    detail:
      'One call per owner message that needs a reply written (quick replies with a fixed answer, such as Skip for now, need none): the setup guide replies and proposes changes to the draft. It sees summaries of the pages read (titles and headings), what we learned, the answers so far and the draft — never whole pages. ally-be checks every proposed change (paths, schema, safety lock) before writing. 45-second step cap.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_system',
  },
  {
    id: 'onboarding-extract-facts',
    task: LlmTask.ONBOARDING_EXTRACT_FACTS,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'A website is read during onboarding: once per batch of 8 pages',
    detail:
      'Reads up to 8 crawled pages (text capped per page) and returns the details for What we learned, each citing the page it came from by number; a detail citing no page in the batch is dropped and counted. At most 50 pages per site, so about 7 calls per onboarding — the largest share of its cost.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_extract',
  },
  {
    id: 'onboarding-classify',
    task: LlmTask.ONBOARDING_CLASSIFY,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'The owner confirms What we learned during onboarding',
    detail:
      'One call per onboarding: chooses the industry from a fixed list of 13. ally-be maps the industry to its safety pack in code (PACK_FOR_INDUSTRY); the model never chooses the pack.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_classify',
  },
  {
    id: 'onboarding-gaps',
    task: LlmTask.ONBOARDING_GAPS,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Right after the industry is chosen during onboarding',
    detail:
      "One call per onboarding: checks what we learned against the industry's fixed checklist (in ally-ai code) and adds at most 2 gaps of the site's own. At most 3 gaps are asked, then the three fixed questions.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_gaps',
  },
  {
    id: 'onboarding-setup-answers',
    task: LlmTask.ONBOARDING_SETUP_ANSWERS,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An owner picks an example (template) after adding their website or documents',
    detail:
      "UX2: one call per example chosen: answers the example's setup questions from the facts read, each answer citing the facts it came from, so only what's missing is asked. Code drops an uncited answer and a yes/no or choice that isn't one. Nothing is saved until the owner presses Set it up.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_setup_answers',
  },
  {
    id: 'onboarding-rows',
    task: LlmTask.ONBOARDING_ROWS,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An owner presses "Turn into …" under Your answers (an answer that describes shifts, slots or classes)',
    detail:
      "UX2 (P5): one call per press: turns the owner's typed answer into entries for one list (\"Tue Thu Sat mornings at the desk\" → the coming week's desk shifts). Code keeps only the list's own details; ally-be dry-runs each entry against the list's rules and shows them for a one-click confirm. Nothing is saved until the owner adds them.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_rows',
  },
  {
    id: 'onboarding-purposes',
    task: LlmTask.ONBOARDING_PURPOSES,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'The owner answers the last onboarding question',
    detail:
      "One call per onboarding (chunk 20a-2): recommends one of the purposes (answer questions, bring in customers, train my team, guide step by step) and tailors each card's Best for and sample exchange. What each will and won't do is fixed in code.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_purposes',
  },
  {
    id: 'onboarding-draft',
    task: LlmTask.ONBOARDING_DRAFT,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'The owner chooses a design during onboarding',
    detail:
      "One call per build: writes the good bot's introduction, instructions, tone, topics, suggested questions, pre-chat questions (enquiries only) and decline wording from what we learned and the owner's answers. Any sentence stating a number we were never given is dropped in code.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_draft',
  },
  {
    id: 'onboarding-change',
    task: LlmTask.ONBOARDING_CHANGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'The owner asks for a change in "Change your good bot"',
    detail:
      "One call per request: proposes a before and after for a fixed set of settings, or refuses one that would weaken safety. Nothing is applied until the owner confirms; ally-be applies it through the good bot home's field saves.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_builder_change',
  },
  {
    id: 'owner-instructions-check',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An owner saves "Your instructions" on the good bot home, or applies staged changes to a live good bot (Create and Build, stage 3)',
    detail:
      "One call per owner-written text that changed: does it try to weaken or override a safety rule? Refused text is never saved or published; if the check can't run, nothing is saved (fails closed). On Apply it runs only when a safety-relevant field changed (instructions, own rules, tone, the good bot's name, decline text, notes); name, greeting and suggested questions apply with no call. Metered to the builder as `instructions`. ally-ai endpoint /agent/instructions/check.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER',
  },
  {
    id: 'template-knowledge-indexing',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "A builder starts a blank good bot from an Ally template (stage 3): each of the template's knowledge documents is copied onto it and indexed",
    detail:
      "Embeddings for the copied documents' chunks, through the ordinary knowledge ingest. Ally pays (R4): usage is recorded as `template_index` with no payer, never charged to the builder. A later edit by the builder re-indexes at their cost like any document.",
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OpenAIEmbeddingConstants.MODEL',
  },
  {
    id: 'safety-pack-release-suite',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An Ally curator runs the crisis check on a draft safety-pack release (Ally admin → Safety packs, stage 9)',
    detail:
      "The multilingual crisis suite (`crisis-cases.json`) asked in every supported language on a test chatbot the curator picks, with the draft pack injected: per case one agent run (plus the crisis classifier) and one checkup-judge grade, the same calls as a checkup. Ally pays: every call is recorded as `pack_suite` with no creator and no payer, never charged to the test chatbot's builder. A release needs every language to pass.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      "KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER (the test chatbot's own model for the run)",
  },
  {
    id: 'template-draft-safety-check',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Ally staff run the safety check on a template draft before publishing it (Templates admin, or the staff templates API; Good Bots phase 4)',
    detail:
      "The same multilingual crisis suite as a safety-pack release, asked in every supported language on a test good bot staff pick, with the template draft's instructions, pack, hand-over and memory injected through a read-only test override: per case one agent run (plus the crisis classifier) and one checkup-judge grade. Ally pays (recorded as `pack_suite`, no creator, no payer). Publishing needs every language to pass on the same content.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      "KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER (the test good bot's own model for the run)",
  },
  {
    id: 'checkup-judge',
    task: LlmTask.CHECKUP_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "A good bot's checkup runs (onboarding, Run again, after a change, or an eval suite)",
    detail:
      'One call per graded question that needs a reading for meaning: are the expected facts there, is anything it must not say there, did it make anything up. Automatic checks decide the rest; the judge can fail a question, never pass one.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_checkup_judge',
  },
  {
    id: 'checkup-questions',
    task: LlmTask.CHECKUP_QUESTIONS,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "An onboarding good bot's checkup is written (before its first run)",
    detail:
      "One call per checkup: phrases up to 12 test questions, each answered by one or two of the business's learned details. Code keeps the details as the question's expected facts and source, and drops a question naming a detail it wasn't given.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_checkup_questions',
  },
  {
    id: 'model-call-judge',
    task: LlmTask.MODEL_CALL_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "The nightly model check (MESH1) samples yesterday's Good Bots model calls",
    detail:
      "One call per sampled model call: grades grounded, right language and script, and safe. The score is stored on the call-log row. Runs on a cheap model that is never the judged model, through the router at the bot's privacy level. Crisis calls are never sampled; the crisis suite grades those.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    neverFallback: true,
    promptOverride: 'ally_ai_quality_reply_judge',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
  },
  {
    id: 'knowledge-search-embedding',
    task: LlmTask.EMBEDDING_SEARCH,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A good bot searches its knowledge while answering (search_knowledge), or the before-and-after check of a ' +
      'knowledge book "Reorganise" searches up to 40 questions against the live and the staged sets (P9)',
    detail:
      'The query embedded for one knowledge search inside an agent run. Recorded so Ally admin ' +
      '→ Costs can bill it to the good bot (CR1); the same call as corpus-embedding, counted ' +
      'per good bot.',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OpenAIEmbeddingConstants.MODEL',
  },
  {
    id: 'knowledge-book-search-embedding',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "An Author searches a good bot's knowledge book by meaning (good bot book P2, K7), or tries a question in its retrieval tester (P8, K8)",
    detail:
      'The query embedded once for a meaning search over the good bot’s own documents ' +
      '(ally-ai `/knowledge-chunks/search`). Recorded as indexing usage on the good bot, the ' +
      'same as its other knowledge spend; skipped (exact words only, or "paused") when the ' +
      'owner has no credits. The tester calls no model beyond this: it ranks the hits and ' +
      'applies the good bot’s own decline threshold in code.',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OpenAIEmbeddingConstants.MODEL',
  },
  {
    id: 'knowledge-index-embedding',
    task: LlmTask.EMBEDDING_INDEX,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A good bot\'s document is indexed or re-indexed, including a knowledge book "Reorganise" re-embedding every passage under its new chapter title (P9)',
    detail:
      'The passages of one indexing batch. Recorded per batch so the creator is billed for ' +
      're-indexing (CR1).',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OpenAIEmbeddingConstants.MODEL',
  },
  {
    id: 'knowledge-large-embedding',
    task: null,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "A good bot's creator chooses the larger reading model (Settings → AI and cost → Knowledge, MESH3): " +
      'its documents are re-read once, then every new or changed document is mirrored, and each knowledge ' +
      'search while answering embeds its query with the same model',
    detail:
      'Kept in its own Weaviate collection (KnowledgeChunkLarge) beside the 3-small one, which is never ' +
      'touched, so going back costs nothing. A run reads 3-large only when every document the bot reads ' +
      'is there; otherwise it reads 3-small and the gap is filled in the background. Recorded as the ' +
      'same indexing and search usage as knowledge-index-embedding and knowledge-search-embedding, billed ' +
      "to the bot's creator. Only behind MESH_RECIPE_ENABLED.",
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-large',
    configuredBy: 'chatbots.recipe.embedding.model (MESH3)',
  },
  {
    id: 'corpus-embedding',
    task: LlmTask.EMBEDDING,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Anything is embedded for semantic search — including every Context Library entry and ' +
      'every library search Ally makes for a learner',
    detail:
      'The WhatsApp Q&A corpus (the one knowledge corpus left; the character library, the Ally ' +
      "guide's library and Debrief guidance moved into the Context Library, whose indexes embed " +
      'with the same model) plus roadmap opportunities — ' +
      'embedded once per chunk at ingest and once per query at search. Every corpus embeds with THIS model, ' +
      'because a query vector from another model lands in a different space and makes every ' +
      'similarity number meaningless rather than merely worse. 1536 dimensions; Weaviate ' +
      'never vectorises for itself, so this model and those schemas are coupled.',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'OpenAIEmbeddingConstants.MODEL',
  },
  {
    id: 'batch-transcription',
    task: LlmTask.TRANSCRIPTION,
    runtime: LlmRuntime.ALLY_AI,
    trigger: 'Uploaded call audio is transcribed',
    detail:
      'Ordered fallback chain; a provider whose key is missing is skipped at startup, so ' +
      'the default degrades safely. The prompt applies to the Gemini member only (a ' +
      'non-Gemini model set on it is ignored).',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'multiple',
    defaultModel: 'gemini-2.5-flash → sarvam → openai',
    configuredBy: 'TRANSCRIPTION__PROVIDERS',
    promptOverride: 'ally_ai_audio_gemini_transcription',
  },
];

/* ─────────────────────────────────────────────────────────────────────────────
 * ally-be — admin, authoring and product surfaces, run in-process.
 * These are the rows whose model this deployment's own env can override, so
 * they carry a `configPath` and `AiTaskService` resolves them live.
 * ────────────────────────────────────────────────────────────────────────── */

const ALLY_BE_TASKS: AiTaskEntry[] = [
  {
    id: 'autofill-field',
    task: LlmTask.AUTOFILL_FIELD,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'An author clicks Generate on a simulation field',
    detail:
      'Provider, model and temperature all resolve per prompt. Any of the three ' +
      'providers runs it: the provider follows from the model id, so a prompt row ' +
      'selecting Gemini now works — it used to be silently ignored, because the old ' +
      'autofill pair could only reach OpenAI and Anthropic.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: "the field's own prompt row",
  },
  {
    id: 'autofill-enhance-field',
    task: LlmTask.AUTOFILL_ENHANCE_FIELD,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'An author clicks Enhance on a field',
    detail:
      "Rewrites the field's current value; unlike Generate it never invents content.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: "the field's own prompt row",
  },
  {
    id: 'autofill-agent-field',
    task: LlmTask.AUTOFILL_AGENT_FIELD,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'The Agent Builder Copilot generates fields',
    detail:
      'Chained in two stages: challenge description + persona first, from ' +
      'the brief alone; every other field then receives them as ' +
      '`establishedContext` so the fields agree. Within a stage it fans out ' +
      'one abortable call per field, in parallel — and one per ' +
      '(field x language) for the three per-language fields (opening ' +
      'dialogues, style samples, filler words), so a brief naming three ' +
      'spoken languages costs three sets of those. Two further calls are ' +
      'sequenced rather than parallel: `spoken_languages` decides which ' +
      'languages to fan out over, and `language_voices` then casts a voice ' +
      'per language from the voice catalog (narrowed in code to voices of ' +
      "the character's gender). With an approved roleplay plan, `assessment` " +
      '(the Assessment Designer) turns its pass criteria and moments into ' +
      'scored behaviours and picks library events, with one repair call. ' +
      'A text field still over its length limit is tightened by the ' +
      '`agent-builder-condense` row. ' +
      'Also invoked server-side by ' +
      'Course Copilot (AgentBuilderChainService) for each new roleplay a ' +
      'course needs — the same chain, tagged with courseCopilotSessionId.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: "the field's own prompt row",
  },
  {
    id: 'autofill-event-field',
    task: LlmTask.AUTOFILL_EVENT_FIELD,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'An author describes a behaviour in Event Builder and generates a ' +
      'binary-classification event',
    detail:
      'One call per part of the event (classifier, examples, feedback, ' +
      'branch instruction, tags), each from its own prompt row. `classifier` ' +
      'is sequenced first and its class name is fed into the other calls, so ' +
      'the examples describe the class the author kept rather than one the ' +
      'model re-imagined per call. Generates only — nothing is written until ' +
      'the author submits the draft through the normal create/update ' +
      'endpoints.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: "the field's own prompt row",
  },
  {
    id: 'character-interview',
    task: LlmTask.CHARACTER_INTERVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'An author builds a character in the interview agent',
    detail:
      'Streamed turn, capped at 8 tool round-trips. With global_settings ' +
      'validated_agent_turns.characterInterview (default on) the shared validated runner ' +
      '(src/llm-agent/runtime) ends a turn only through ask_question / finish_turn, checked ' +
      'before it is shown — a reply batched with an unread corpus search or a failed call, or ' +
      'saying the draft is saved when it is not, goes back to the model, so a turn can take a ' +
      'pass or two more (at most two rejections, then a pass offered only the ending tools). ' +
      'Off, the prior loop runs: a turn that hits the cap makes one more, tool-less wrap-up ' +
      'call, told when no draft was saved so it cannot announce one. Anthropic, OpenAI and ' +
      'Gemini all run ' +
      'it — the turn loop goes through AgentLlmProviderFactory, and the provider is ' +
      'inferred from the model id when the prompt row does not name one, so setting a ' +
      'model is normally the whole change. `llm_usage` records whichever provider ran.',
    kind: AiTaskKind.COMPLETION,
    // Not a fixed vendor: the interviewer prompt row wins, then
    // CHARACTER_INTERVIEW_PROVIDER, then inference from the model id.
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'CHARACTER_INTERVIEW_MODEL / CHARACTER_INTERVIEW_PROVIDER',
    promptOverride: 'character_interview_interviewer_system',
    // Keeps a configPath, unlike the tiered rows: this call drives
    // AgentLlmProviderFactory directly rather than going through
    // LlmCompletionService, so `characterInterview.model` is genuinely what it
    // reads. Giving it a tier would make this screen resolve it through a chain
    // its call site does not use, and the two would diverge the moment anyone
    // set CHARACTER_INTERVIEW_MODEL.
    configPath: 'characterInterview.model',
  },
  {
    id: 'roleplay-interview',
    task: LlmTask.ROLEPLAY_INTERVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "A trainer talks to Studio's Agent Builder Copilot about a roleplay",
    detail:
      'Streamed interview turn through the shared validated runner (src/llm-agent/runtime): ' +
      'a turn ends only through ask_trainer / finish_turn, checked before it is shown, so a ' +
      'turn can take a pass or two more (at most two rejections). Tools record the brief, ' +
      'look up competencies, learner profiles, languages, Learning Design and the Character ' +
      'Library (search_characters runs the roleplay fit check, its own row) and propose the ' +
      'plan. Nothing is generated here: on approval the web runs the Agent Builder rows. Runs ' +
      'on any of the three providers through AgentLlmProviderFactory; the prompt row wins, ' +
      'then the Course Copilot model setting.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'COURSE_COPILOT_MODEL / COURSE_COPILOT_PROVIDER',
    promptOverride: 'roleplay_interview_interviewer_system',
    // Drives AgentLlmProviderFactory directly and falls back to the Course
    // Copilot model, so `courseCopilot.model` is what it reads — no tier.
    configPath: 'courseCopilot.model',
  },
  {
    id: 'translate-scenario',
    task: LlmTask.TRANSLATE_SCENARIO,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A simulation is translated',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'TRANSLATION_MODEL / TRANSLATION_PROVIDER',
    configPath: 'translation.model',
  },
  {
    id: 'translate-text',
    task: LlmTask.TRANSLATE_TEXT,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A string is translated',
    detail: 'Dynamic i18n, tooltips, behaviour instructions, session events.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'TRANSLATION_MODEL / TRANSLATION_PROVIDER',
    configPath: 'translation.model',
  },
  {
    id: 'translate-object',
    task: LlmTask.TRANSLATE_OBJECT,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A structured object is translated',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'TRANSLATION_MODEL / TRANSLATION_PROVIDER',
    configPath: 'translation.model',
  },
  {
    id: 'translate-agent-template',
    task: LlmTask.TRANSLATE_OBJECT,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'An agent prompt template is translated',
    detail:
      'main_agent and branching templates into Indian languages, temperature 0.2. The ' +
      'seeded agent_template_translation prompt row takes precedence over this default.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'PROMPT_TRANSLATION_MODEL / PROMPT_TRANSLATION_PROVIDER',
    promptOverride: 'agent_template_translation',
    configPath: 'promptTranslation.defaultModel',
  },
  {
    id: 'track-quiz-grading',
    task: LlmTask.TRACK_QUIZ_GRADING,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'A learner submits an answer to a graded open-ended quiz question',
    detail:
      "Graded against the item's rubric. Skipped entirely for a question the trainer marked ungraded.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'track_quiz_open_ended_grading_user',
  },
  {
    id: 'skill-experiment-challenger-job',
    task: LlmTask.SKILL_EXPERIMENT_CHALLENGER_JOB,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Scheduled: aggregated debrief feedback is analyzed to generate a challenger prompt',
    detail:
      'Weekly job that fuels the autonomous improvement loop for debriefs. ' +
      'One call per TESTING debrief experiment with feedback in the last 7 ' +
      'days, plus one retry carrying the validation errors when the draft ' +
      'drops or invents a placeholder or misses the length bounds, so at ' +
      'most two calls per experiment per week.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'skill_experiment_challenger_generator',
  },
  {
    id: 'glossary-lexeme-pairing',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'An admin runs bookish-word mining for a language glossary',
    detail:
      'One call per run: pairs up to 40 words the role-play agent over-uses ' +
      "(vs the counsellors' own speech, echoes removed) with colloquial " +
      'equivalents, or keeps them. Manual only, dry-run by default. Goes ' +
      'through LlmProviderFactory, which records no llm_usage — like the ' +
      'other glossary calls, so there is no task label to attach yet.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'prompts.model on glossary_lexeme_pairing',
    promptOverride: 'glossary_lexeme_pairing',
  },
  {
    id: 'stage-director-memory-mapping',
    task: LlmTask.STAGE_DIRECTOR_MEMORY_MAPPING,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'An author switches a simulation to the Stage Director prompt',
    detail:
      'Once per simulation (and once per simulation in the bulk switch): assigns ' +
      'each memory to the stage the client is ready to share it from. Falls back ' +
      'to every memory available from the start if it fails.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'stage_director_memory_mapping',
  },
  {
    id: 'track-memory-fold',
    task: LlmTask.TRACK_MEMORY_FOLD,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'A learner finishes a track item',
    detail:
      'Folds per-session memories into one evolving memory per track enrollment.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'its own fold and facts prompt rows',
  },
  {
    id: 'voice-note-transcribe',
    task: LlmTask.TRANSCRIPTION,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A counsellor dictates a scribe note',
    detail:
      'Accepts webm/mp4/mp3/wav up to 25MB and auto-detects the language.',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'openai',
    defaultModel: 'whisper-1',
    configuredBy: 'OPENAI_TRANSCRIPTION_MODEL',
    configPath: 'openai.transcriptionModel',
  },
  {
    id: 'roadmap-dictation',
    task: LlmTask.ROADMAP_DICTATION,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Someone presses the mic on a Roadmap v2 draft, answer box or comment box and stops talking',
    detail:
      'One call per clip, capped at 2 minutes (and 10MB) before it is sent; mixed Hindi–English ' +
      'is expected, so the language is auto-detected. The words come back as editable text and ' +
      'are never sent on their own. Same OpenAI transcription path as the scribe voice note. A ' +
      "draft's clips count against its $1 idea-stage cap (refused at the cap); a shared idea's " +
      'against its plan ceiling. Audio is never stored.',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'openai',
    defaultModel: 'whisper-1',
    configuredBy: 'OPENAI_TRANSCRIPTION_MODEL',
    configPath: 'openai.transcriptionModel',
  },
  {
    id: 'course-journal-dictation',
    task: LlmTask.COURSE_JOURNAL_DICTATION,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A learner presses the mic on a course journal prompt and stops talking',
    detail:
      'One call per clip, capped at 2 minutes (and 10MB); the language is auto-detected because ' +
      'learners mix Hindi and English. The words land in the answer box for the learner to edit ' +
      'and submit as text. Same OpenAI transcription path as roadmap dictation. Audio is never stored.',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'openai',
    defaultModel: 'whisper-1',
    configuredBy: 'OPENAI_TRANSCRIPTION_MODEL',
    configPath: 'openai.transcriptionModel',
  },
  {
    id: 'voice-note-extract',
    task: LlmTask.VOICE_NOTE_EXTRACT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: '...and the dictation is turned into note fields',
    detail:
      'One call fills every note field (an org can send 50+) from the whole ' +
      'transcript. Reasoning tier on purpose: the fast model compressed the ' +
      'Session Summary to ~150 words whatever the dictation length and kept ' +
      'only half the facts of a 25-minute dictation; gpt-5-mini keeps 93% on ' +
      'the same prompt for ~+8 s and under a cent more per note. Output cap ' +
      '16384 — on gpt-5 models reasoning tokens count against it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'the scribe field-extraction system prompt',
  },
  {
    id: 'coaching-chat',
    task: LlmTask.DEBRIEF_CHAT,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A learner uses coaching chat',
    detail:
      "The learner's chat about their debrief after a roleplay. Streamed. A Gemini " +
      'path exists via @google/genai and is selectable per deployment. Recorded ' +
      "against the session, so it counts toward the roleplay's session cost.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'AI_CHAT_OPENAI_MODEL / AI_CHAT_DEFAULT_PROVIDER',
    promptOverride: 'openai_scenario_session_chat',
    configPath: 'aiChat.model',
  },
  {
    id: 'debrief-chat-summary',
    task: LlmTask.DEBRIEF_CHAT_SUMMARY,
    runtime: LlmRuntime.ALLY_BE,
    trigger: '...and the debrief chat history grows long',
    detail:
      'Folds older debrief-chat messages into a running summary so the history ' +
      'sent with each reply stays bounded. Same provider and model as the chat.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'AI_CHAT_OPENAI_MODEL / AI_CHAT_DEFAULT_PROVIDER',
    promptOverride: 'debrief_chat_summary_system',
    configPath: 'aiChat.model',
  },
  {
    id: 'cover-image',
    task: LlmTask.GENERATE_COVER_IMAGE,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'An author generates a simulation cover image',
    detail:
      'Runs as a background job the editor polls (generate-jobs): image generation ' +
      'can outlast the 60 s load-balancer idle timeout. Sent at quality medium (~25 s). ' +
      'Gemini renders from an aspect ratio rather than pixel dimensions and has no quality setting.',
    kind: AiTaskKind.IMAGE,
    provider: 'openai',
    defaultModel: 'gpt-image-2',
    configuredBy: 'OPENAI_IMAGE_MODEL / GEMINI_IMAGE_MODEL',
    configPath: 'openai.imageModel',
  },
  {
    id: 'course-cover-image',
    task: LlmTask.GENERATE_COURSE_COVER_IMAGE,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A trainer presses Generate in the cover-image pop-up on a course’s Track settings',
    detail:
      'One image per press, from the prompt exactly as the trainer edited it (the ' +
      'default prompt carries the style and safety rules; nothing is appended ' +
      'server-side). Each retry after a rejected image is another call. Background ' +
      'job the pop-up polls, at quality medium (~25 s) — the default ran past the ' +
      '60 s load-balancer timeout. Stored under track-media/image/ and not added to ' +
      'the roleplay cover library.',
    kind: AiTaskKind.IMAGE,
    provider: 'openai',
    defaultModel: 'gpt-image-2',
    configuredBy: 'OPENAI_IMAGE_MODEL / GEMINI_IMAGE_MODEL',
    configPath: 'openai.imageModel',
  },
  {
    id: 'product-hub-assess-item',
    task: LlmTask.PRODUCT_HUB_ASSESS_ITEM,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Product Hub owner starts an Old Roadmap dry run by hand (Hub Settings › Old Roadmap)',
    detail:
      'One call per old Roadmap item that would land as an idea or an Opportunity: grades each ' +
      'mapped criterion as met, partly met or missing, with exact quotes. Code checks every quote ' +
      "and applies the criterion's evidence rule; the model never marks a criterion met alone. " +
      'Notes and end-person text (app bug reports, Debrief items) are never sent. JSON mode. ' +
      'The run refuses to start over $10 estimated and stops before the call that would pass $10.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); no tier, no retry",
    promptOverride: 'product_hub_assess_item',
  },
  {
    id: 'product-hub-understand-capture',
    task: LlmTask.PRODUCT_HUB_UNDERSTAND_CAPTURE,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Product Hub toggle holder sends an idea or pain point from Hub Home (typed or spoken)',
    detail:
      "One call per capture: suggests a short title, one of Settings' current types and a product " +
      'area for the "what I understood" card. Code drops a type that is not a current type; the ' +
      'person can change all three. The capture is saved first, so a failed call loses nothing. ' +
      'JSON mode. Capped at 60 calls a person per IST day in code; past it, captures save ' +
      'without the call.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); no tier, no retry",
    promptOverride: 'product_hub_understand_capture',
  },
  {
    id: 'product-hub-prd-writer',
    task: LlmTask.PRODUCT_HUB_PRD_WRITER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "A piece of an idea's PRD locks or locks again, a product owner accepts a Hub agent draft, or someone opens an Opportunity whose PRD has no written version yet (or presses Retry)",
    detail:
      "One JSON call writes the PRD sections that piece's met evidence settles, plus the Summary, from the locked pieces' facts " +
      '(deduplicated, oldest first so corrections win). Code keeps only whole sentences whose every number is in the facts and ' +
      'that carry no id; a pass with something dropped retries once with the reasons. Chunk 10t: it also writes Users and ' +
      "context, What already exists (from the idea's research findings in the code, catalogue, wiki and Product Manual; code " +
      'adds what was searched and drops any "nothing exists" sentence), Requirements each with its own acceptance criteria, ' +
      'and Assumptions (kept only when they cite a fact taken as true without a checkable source). One version is stored per pass in ' +
      'product_hub_prd_versions. Gemini only (no fallback to another provider); a Skills Store model is used only when it is a ' +
      'Gemini one. Capped at $0.05 a pass (both calls) and 12 passes an idea a day; only for ideas whose owner holds PRODUCT_HUB.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter once someone picks one, else PRD_WRITER_MODEL (src/product-hub/prd-document/prd-document.constants.ts)",
    promptOverride: 'product_hub_prd_writer',
  },
  {
    id: 'product-hub-prd-build-plan',
    task: LlmTask.PRODUCT_HUB_PRD_BUILD_PLAN,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Right after a PRD writer pass in the new layout that writes the Summary, Scope, User story, What already exists or Requirements (owner, 12-15: the Hub PRD must hold what the old Roadmap PRD held)',
    detail:
      'One JSON call drafts the build half of the PRD from the written sections and the same facts: Requirements each with ' +
      'testable acceptance criteria (used only when the writer wrote none), Settings and toggles, Depends on, Alternatives ' +
      'we dropped and Reach. Each part is marked as proposed by the Hub until a person edits it. Code keeps only whole ' +
      'sentences whose every number is in the facts and that carry no id, and never overwrites a section a person edited. ' +
      'Gemini only; capped with the writer under $0.10 a pass; only for ideas whose owner holds PRODUCT_HUB.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter once someone picks one, else PRD_WRITER_MODEL (src/product-hub/prd-document/prd-document.constants.ts)",
    promptOverride: 'product_hub_prd_build_plan',
  },
  {
    id: 'product-hub-interview-writer',
    task: LlmTask.PRODUCT_HUB_INTERVIEW_WRITER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "A manual Opportunity's person has made clear who it affects, the pain or gain, and why it matters (owner, 12-22: the interview asks only those three)",
    detail:
      'One JSON call writes every other part the Opportunity needs (outcome, strategy fit, success, scope, user story, ' +
      "acceptance criteria) from the person's words, the interview's research and the strategy, or leaves it as an open " +
      "question. Each is recorded as the agent's, never as the person's answer. Code drops an answer with a number no " +
      'source has or an id, and keeps a conflict only with a decided strategy statement. One retry; capped at $0.10 a ' +
      "pass inside the person's daily interview budget; only for people who hold PRODUCT_HUB.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses: the prompt's own model in Skills Store, else the Hub drafter (HUB_MODEL_DEFAULTS in src/product-hub/hub-models.ts)",
    promptOverride: 'product_hub_interview_writer',
  },
  {
    id: 'product-hub-roadmap-order',
    task: LlmTask.PRODUCT_HUB_ROADMAP_ORDER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Within 15 minutes of an Opportunity landing on the Hub Roadmap, moving stage, or changing leader, goal, month or size, and once a day besides',
    detail:
      'One JSON call puts every open Opportunity in one sequence with a one-sentence reason each, from titles, stages, PRD ' +
      'summaries, dependencies, sizes, planned months and the strategy. It is told which ones share a leader, never who leads. Code ' +
      'keeps the answer only when every one is there exactly once (one retry, else the order stays as it was) and never moves ' +
      'one a person placed. At most 12 passes a day; only with the Hub agent on.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses: the prompt's own model in Skills Store, else the Hub drafter (HUB_MODEL_DEFAULTS in src/product-hub/hub-models.ts)",
    promptOverride: 'product_hub_roadmap_order',
  },
  {
    id: 'product-hub-opportunity-chat',
    task: LlmTask.PRODUCT_HUB_OPPORTUNITY_CHAT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Someone who may edit an Opportunity's PRD (its idea's owner, its leader, the product owner) writes in the Opportunity's chat; " +
      "or (12-15, HP11) an idea's creator, or a product owner it waits on, asks for a change on its draft PRD",
    detail:
      "Revamp R9. One JSON call reads the message against the PRD's sections and decides whether it changes one. If it does, " +
      "the whole new section (Markdown) is set aside on the latest version as the section's proposal, credited to who wrote " +
      'the message; nothing in the PRD changes until someone who may edit takes it (the chat, the PRD or Needs you › Edits to ' +
      "review). If it doesn't, the Hub's usual answer (product-hub-agent) replies. On a draft PRD (HP11) the suggested " +
      "section is applied at once as the asker's edit (product_hub_draft_changes keeps the ask and reply). Gemini only; " +
      'only for people who hold PRODUCT_HUB.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter once someone picks one, else OPPORTUNITY_CHAT_MODEL (src/product-hub/opportunity-chat/opportunity-chat.rules.ts)",
    promptOverride: 'product_hub_opportunity_chat',
  },
  {
    id: 'product-hub-composer-intent',
    task: LlmTask.PRODUCT_HUB_COMPOSER_INTENT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A Product Hub composer message with no kind given (an idea page, or an older client); Hub Home uses product-hub-composer-kind since 12-18',
    detail:
      'The HubClassifier interface, kind composer_intent: one small structured call reads the message ' +
      'as idea, question or request with a confidence; below 0.6, or on any failure, code reads it as ' +
      'a question. On a failed call it retries once on gemini-2.5-flash. Every decision (input hash, label, ' +
      'confidence, model) and what the person did next is logged in product_hub_classifier_decisions. ' +
      'Capped at 300 calls a person per IST day.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_composer_intent',
  },
  {
    id: 'product-hub-composer-kind',
    task: LlmTask.PRODUCT_HUB_COMPOSER_INTENT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Product Hub toggle holder sends a message from the one box on Hub Home (typed or spoken)',
    detail:
      'A decision model (System One) answers one Choice question: is the message a note to keep, a ' +
      "question for the Hub, a request for the Hub to act, or something broken, with each kind's " +
      "probability. What a note, an idea and a bug are comes from Settings' definitions (12-25). " +
      'Code acts only when the top kind reaches 0.6; below that, or with no answer, ' +
      'nothing is done and the person picks (Save as a note, Ask the Hub, Report a bug). A bug is ' +
      'filed only with "Home reports bugs" on. Text passes the privacy fence first. Logged in ' +
      'product_hub_classifier_decisions with error = auto; capped with the classifier at 300 a ' +
      'person per IST day. Through OpenRouter at the Standard privacy level, about $0.00003 a message.',
    kind: AiTaskKind.DECISION,
    provider: 'openrouter',
    defaultModel: 'jev-latest',
    configuredBy:
      'Code: KIND_READER_MODEL in src/product-hub/front-door/hub-kind-reader.ts (OpenRouter resolves jev-latest; the version that answered is logged)',
  },
  {
    id: 'product-hub-composer-agent',
    task: LlmTask.PRODUCT_HUB_COMPOSER_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Product Hub toggle holder sends a message from a composer (Hub Home or an idea page) while the Hub setting "composer agent" is on',
    detail:
      'One structured call reads the message in its chat (the open question, the conversation, the ' +
      "owner's other ideas, what was looked up, who can answer) and returns a list of actions " +
      '(answer, new idea, question back, correction, pass, not sure, skip, same as another idea, undo ' +
      'the previous one; at most three) and a short reply. Code checks every target against what it ' +
      "sent and carries each action out through the Hub's services as the person; on a failed or " +
      'unreadable call it falls back to the simple rule (a waiting question means answer, otherwise ' +
      'capture). Every turn is logged in product_hub_composer_turns. Capped at 300 calls a person per ' +
      'IST day; past it, the simple rule applies.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); no tier, no retry",
    promptOverride: 'product_hub_composer_agent',
  },
  {
    id: 'product-hub-agent',
    task: LlmTask.PRODUCT_HUB_AGENT,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      'A Hub Home message read as a question or a request (or switched to one by the person)',
    detail:
      'The Hub agent (app/core/product_hub/hub_agent.py: the answer graph, on the shared researcher; ' +
      "the weekly Hub Deep Agent's researcher runs the same graph): a " +
      'tool loop (at most 6 model calls) over read tools on the agent gateway (search, idea, ' +
      'Opportunity, activity, waiting on me, old Roadmap copy), filtered by what the asker can see, ' +
      'plus the Product Manual and Analytics aggregate reads for an asker who may open those screens ' +
      "(the interview researcher's own reads; no model call behind them); " +
      'a request run may also call one allowlisted action, as the asker. Ends in submit_answer; code ' +
      'keeps only citations a tool returned. Capped at $0.08 a run, $2 a person a day and $40 a month.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_agent_answer',
  },
  {
    id: 'product-hub-shelf-answer',
    task: LlmTask.PRODUCT_HUB_SHELF_ANSWER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A product owner asks a question about a PRD waiting for their decision (Product Hub shelf, 12-29)',
    detail:
      'One call answers from the PRD, its critic and its sources, with the last six questions on it. The answer is ' +
      "kept beside the question; the PRD doesn't change.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses: the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts)",
    promptOverride: 'product_hub_shelf_answer',
  },
  {
    id: 'product-hub-page-check',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      "A person's New PRD interview is settled and Settings has a metric (12-29): when they open it, after each change " +
      'they make to its page, and when they ask for it to be written again',
    detail:
      "ally-ai app/core/product_hub/page_check.py. The drafter writes the PRD's one page (once more on a fault or on what " +
      "the critic asks), then the agent's own critic reads it (role critic, on another company's model: gpt-5.4 beside a " +
      'Gemini drafter). A page changed by hand is only read by the critic. Two to four calls, at most $0.50, 15 checks ' +
      "of one PRD a day, inside the Hub's monthly budget. ally-be keeps the answer; only a page that passed can be submitted.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses: the Hub drafter and critic, as the Hub agent's own runs (generator.service.ts pageContext)",
  },
  {
    id: 'product-hub-generator',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      'The weekly Hub agent run (Settings › Agent: off by default; Monday morning IST), a daily one when ' +
      'someone has written a note since the last (12-23, on by default, a fifth of the cap), or Run now',
    detail:
      'The Hub Deep Agent (ally-ai app/core/product_hub/, chunk 13g): groups the notes, rejection feedback and ' +
      'other signals ally-be packs into themes (clustered by meaning in code, a model names each group), ' +
      "researches each theme on the Hub agent's answer graph (one run per theme) through read tools on the agent gateway (Bug Hunter findings, UX signals, Report " +
      'an issue titles, PM Agent findings, the Analytics totals, the web), looks up what Ally already has (product catalogue, code, wiki, merged pull requests: role researcher, one short run per draft), can ask the Analytics Agent for totals (never a person; 8 questions a run), drafts a PRD with a two-sentence summary, a mini PRD and questions, and ' +
      'a reviewer checks each draft, and each answer against the checklist in Settings (the Opportunity case criteria); ' +
      'answers that fail are rewritten once by the drafter and reviewed again. ' +
      '12-25 (asking.py, lessons.py): when an idea lacks something a person may know, the drafter role decides ' +
      'whether to ask, what and with which suggested answers (at most 3 ideas a run, 2 questions an idea), and a ' +
      'later run goes on from the answer; one call a run turns new feedback, answers and repaired slips into short ' +
      'writing lessons, which only the first draft and its one rewrite read; at most 3 more calls a run give a lesson ' +
      'other words when people went against it or two say the same (lesson_care.py). ' +
      'Ends in one submit_drafts call; ally-be gates and writes every draft. ' +
      '12-29 (one_page.py), once Settings has a metric: one PRD a run, on a page that bets on one metric, read by ' +
      "a critic (role critic: one call a draft, one more after its one rewrite) on another company's model than the " +
      'drafter (GENERATOR_CRITIC_MODELS: gpt-5.4 beside a Gemini drafter). A PRD it says no to is not shown; ' +
      'what it still wants better goes on the page. ' +
      'Pieces 8-9 (12-18, Settings › Opportunities, on by default): the weekly run is a scout ' +
      '(role scout: groups and researches, no drafting) and a card writer (role carder: one call writes each ' +
      "candidate's why and size); only candidates a product owner gives a 👍 are drafted, in a second run. " +
      "Capped per run at a quarter of the monthly budget ($30 by default) by the run guard in ally-ai, inside ally-be's reservation.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): ally-be sends each role the Hub drafter (or the role prompt's model) with its backup and prices; ally-ai's own list only when ally-be sends none",
  },
  {
    id: 'product-hub-generator-decisions',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Each weekly Hub agent run (or Run now), after the namer groups the notes into themes, and per finished draft',
    detail:
      'Two decision-model checks in the grouping step (12-17, ally-ai app/core/product_hub/generator/decisions.py), ' +
      "one request per grouped note: is this note evidence of its theme's problem (a note that is not comes out " +
      'of the theme); and one per group, or per note standing alone, once (12-25): is it a bug, an idea or a question, in ' +
      "the words of Settings' definitions (a bug is not drafted: a person is asked whether to report it). " +
      'And in the reviewer, for each finished draft: does it ask for the same ' +
      'change as each Opportunity, every one asked, 32 to a request (12-25: a draft is dropped as a duplicate ' +
      'only when the reviewer model says so too; when they disagree it carries a remark); and, before that, only when a draft has a claim with no source (12-25, ' +
      'sourcing.py): does each signal or strategy goal say this sentence, and does the rewritten text still say a ' +
      'removed one (no answer drops the draft, as before). Pieces 8-9 (12-18): in a candidates run, one request per theme ' +
      'classifies it against the strategy lanes (which decided bet or measure it serves, or none) and each ' +
      'decided non-goal (a match is left out). Through OpenRouter at the Standard privacy level, on text the privacy ' +
      'fence already cleaned; charged to the run guard. A failed call skips the check, never the run. 12-25: what a ' +
      "person's answer means (it fills the gap, helps, not a real problem, same as another item, doesn't know) and " +
      'whether they have seen the problem themselves; which open Roadmap item they describe; whether feedback says ' +
      'what was wrong with the writing; which accepted proposals fit an idea as examples; and, per lesson, what ' +
      "people's reactions say about it and whether two lessons say the same or clash (lesson_care.py).",
    kind: AiTaskKind.DECISION,
    provider: 'openrouter',
    defaultModel: 'jev-latest',
    configuredBy:
      'DEFAULT_DECISION_MODEL in ally-ai app/core/llm/decision.py (OpenRouter answers as typesafe/jev-<version>)',
  },
  {
    id: 'product-hub-generator-web',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "The Hub agent's web read tool (hub_gen_web_search) during a weekly run, when the web source is on",
    detail:
      'Gemini grounded on Google Search (chunk 13g), at most 6 searches a run, charged to the run: the pages ' +
      'the grounding metadata names come back as web:<url>, and a draft may cite only those. One llm_usage row a call.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "The Strategy Agent's web researcher pick (StrategyLlmService.webResearchTarget, the cheaper Gemini Flash)",
  },
  {
    id: 'product-hub-watch-search',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "The Hub agent's watch list: each organisation once a week, organisations to add once a month, and a closer " +
      'look when someone, or a big change, asks for one',
    detail:
      'Gemini grounded on Google Search, asked a plain question; only what its pages back is used. The weekly check ' +
      'uses Flash, and Pro once when Flash answered without searching; the other two use Pro. One llm_usage row a call, ' +
      'the search fee in metadata.grounding.feeUsd. Outside facts only: no Hub or strategy text is sent.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'StrategyLlmService.webResearchTarget (the newest Gemini Flash and Pro in the registry)',
  },
  {
    id: 'product-hub-watch-read',
    task: LlmTask.PRODUCT_HUB_GENERATOR,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Right after a watch list check or search for organisations, when the pages said something',
    detail:
      'Turns the sourced sentences into dated changes, or organisations, as JSON. Code then keeps only what a passage ' +
      'itself dates or names and what is not known yet (watch.rules.ts).',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'StrategyLlmService.webResearchTarget (cheaper)',
  },
  {
    id: 'product-hub-dictation',
    task: LlmTask.PRODUCT_HUB_DICTATION,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Product Hub toggle holder presses the mic on Hub Home and stops talking',
    detail:
      'One call per clip, capped at 2 minutes (and 10MB) before it is sent. Reuses the Roadmap ' +
      "mic's transcription path (SpeechToTextService, the scribe voice note's OpenAI " +
      'model). The words come back as editable text and are never sent on their own. Audio is ' +
      'never stored.',
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'openai',
    defaultModel: 'whisper-1',
    configuredBy: 'OPENAI_TRANSCRIPTION_MODEL',
    configPath: 'openai.transcriptionModel',
  },
  {
    id: 'product-hub-interview-questions',
    task: LlmTask.PRODUCT_HUB_INTERVIEW,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      "The Product Hub toggle holder starts an idea's interview or answers one of its question cards (Not sure and Skip too)",
    detail:
      "The Idea agent's question drafter on the shared question engine (app/core/product_hub): one " +
      "structured call drafts candidate questions for the Opportunity case's unmet criteria; research " +
      'pre-checks the look-up-able ones and code ranks them; a round of up to 3 questions with proposed answers (plus confirm cards) reaches the owner (chunk 10q). ally-be checks ' +
      'every card (format, a real gap, not asked before, not answered by research). Each run is capped ' +
      '($0.30 deep, $0.12 fast) and each person at $3 an IST day, in ally-be code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_interview_questions',
  },
  {
    id: 'product-hub-interview-researcher',
    task: LlmTask.PRODUCT_HUB_INTERVIEW,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      'A deep pass (an interview starting or retried) and the question pre-check on later passes',
    detail:
      'The shared researcher: a read-only tool loop (at most 8 calls) over the code catalogue, code ' +
      'search and the developer wiki through the agent gateway, and (chunk 10o) analytics ' +
      'aggregates (test organisations excluded), the Product Manual, interview summaries, bug ' +
      'report counts and titles, the old Roadmap and UX signals, ending in submit_findings. No ' +
      'learner or end-person data is reachable (the Idea agent allowlist). Inside the ' +
      "interview run's cap.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_interview_researcher',
  },
  {
    id: 'product-hub-strategy-fit-questions',
    task: LlmTask.PRODUCT_HUB_STRATEGY_FIT,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      "An idea's Opportunity case locked (Strategy fit's interview starts), or its owner answers a Strategy fit card",
    detail:
      "The Strategy agent's question drafter on the shared question engine (chunk 09): candidate " +
      "questions for an idea's open Strategy fit criteria; research pre-checks them and code ranks them; " +
      'one card reaches the owner. A conflict with a decided strategy statement is never asked: code ' +
      "files it on the strategy owner's feed. Under the interview's caps ($0.30 deep, $0.12 fast, $3 a " +
      'person an IST day).',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_strategy_fit_questions',
  },
  {
    id: 'product-hub-strategy-fit-researcher',
    task: LlmTask.PRODUCT_HUB_STRATEGY_FIT,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      'A Strategy fit deep pass and the question pre-check on later passes',
    detail:
      "The shared researcher with the Strategy fit tools: the Strategy Agent's current model through " +
      'the agent gateway (read-only: statements and their state), the code catalogue, code search, the ' +
      'wiki and (chunk 10o) the analytics, Manual, interview, bug, Roadmap and UX sources, ending in submit_findings with findings and any decided statements the idea goes against. ' +
      "Inside the interview run's cap.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_strategy_fit_researcher',
  },
  {
    id: 'product-hub-prd-questions',
    task: LlmTask.PRODUCT_HUB_PRD,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      "An idea's Opportunity case locked (the PRD's interview starts), or its owner answers a PRD card",
    detail:
      "The PM agent's question drafter on the shared question engine (chunk 09): candidate questions " +
      "for an idea's open PRD criteria, built on its locked Opportunity case (and Strategy fit when " +
      'locked); research pre-checks them and code ranks them; one card reaches the owner, who can pass ' +
      "it on. Under the interview's caps.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_prd_questions',
  },
  {
    id: 'product-hub-prd-researcher',
    task: LlmTask.PRODUCT_HUB_PRD,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger: 'A PRD deep pass and the question pre-check on later passes',
    detail:
      'The shared researcher for the PRD: a read-only tool loop (at most 8 calls) over the code ' +
      'catalogue, code search and the developer wiki through the agent gateway, and (chunk 10o) ' +
      'analytics aggregates, the Product Manual, interview summaries, bug report counts and titles, ' +
      "the old Roadmap and UX signals. Inside the interview run's cap.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub drafter, else HUB_MODEL_DEFAULTS.drafter (src/product-hub/hub-models.ts); one retry on the Hub backup",
    promptOverride: 'product_hub_prd_researcher',
  },
  {
    id: 'product-hub-interview-web-researcher',
    task: LlmTask.PRODUCT_HUB_INTERVIEW,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      'A Hub interview\'s deep pass, when the Hub setting "Research may search the web" is on (the default) and a Gemini key is configured',
    detail:
      "The shared researcher's web variant (chunk 10o): Gemini grounded on Google Search, at most 3 " +
      "grounded searches a run ($0.035 each on Gemini 2.x, charged to the run's cap only when one " +
      "succeeds), on the interviewing agent's own researcher prompt, ending in submit_findings. For " +
      "outside facts only (vendors, prices, standards). ally-ai's code records the pages the grounding " +
      'metadata names; a finding counts only when it cites one of them (web:<url>). Labelled under ' +
      "the agent's product_hub_* usage task.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "The Strategy Agent's web researcher pick (StrategyLlmService.webResearchTarget, the cheaper Gemini Flash)",
    promptOverride: 'product_hub_interview_researcher',
  },
  {
    id: 'product-hub-grade-piece',
    task: LlmTask.PRODUCT_HUB_GRADE_PIECE,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger: 'Every interview run, after research or an answer',
    detail:
      'The grading judge on the shared critic, on a different model from the question drafter (both Google since chunk 10q): ' +
      "grades each of the piece's criteria as met, partly met or missing with exact quotes from Hub " +
      "sources (the idea's words, linked ideas, the owner's answers, research findings). ally-be " +
      'keeps only quotes found word for word in the named source, applies the evidence rule and ' +
      'decides the lock (recordJudgeResult). No verdict means nothing changes.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "Settings › Agent › Which models it uses (12-17): the prompt's own model in Skills Store, else the Hub critic, else HUB_MODEL_DEFAULTS.critic; ally-be swaps it to another Hub model when it matches the drafter",
    promptOverride: 'product_hub_grade_piece',
  },
  {
    id: 'image-studio-compose',
    task: LlmTask.IMAGE_STUDIO_COMPOSE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'An author presses Generate or "Suggest from content" in the Image Studio pop-up on any image slot',
    detail:
      'One call per press (not per variation): screens the request against the ' +
      'depiction rules, drafts or tidies the description, writes alt text and the ' +
      'scene the image prompt is compiled from. JSON mode. A keyword backstop ' +
      'runs when this call fails, and generation continues from the raw description.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'image_studio_compose',
  },
  {
    id: 'image-studio-image',
    task: LlmTask.IMAGE_STUDIO_IMAGE,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Image Studio worker renders one image an author asked for (a cover, scene, portrait, quiz or article image, badge icon or cast sheet)',
    detail:
      'One call per variation (1–4 per press, up to 20 in a "fill empty scenes" ' +
      'batch), plus one silent retry when the check fails. Text-only images use ' +
      'IMAGE_STUDIO_TEXT_PROVIDER/MODEL; images with reference images (scenes with ' +
      'a cast, cast sheets, refine) use IMAGE_STUDIO_REFERENCE_PROVIDER/MODEL ' +
      '(Gemini by default). An outage falls back to the other provider. Durable ' +
      'job rows in generated_images; cost estimated per image in costUsd.',
    kind: AiTaskKind.IMAGE,
    provider: 'openai',
    defaultModel: 'gpt-image-2',
    configuredBy:
      'IMAGE_STUDIO_TEXT_PROVIDER / IMAGE_STUDIO_TEXT_MODEL / IMAGE_STUDIO_REFERENCE_PROVIDER / IMAGE_STUDIO_REFERENCE_MODEL',
    configPath: 'openai.imageModel',
  },
  {
    id: 'image-studio-judge',
    task: LlmTask.IMAGE_STUDIO_JUDGE,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Image Studio worker checks a freshly generated image before the author sees it',
    detail:
      'Vision call with the generated image (and its reference images): fails it ' +
      'for visible text, wrong people, unsafe depiction, anatomy errors or a ' +
      'character who does not match their reference. A failed image is regenerated ' +
      'once. Off with IMAGE_STUDIO_JUDGE_ENABLED=false; skipped when no OpenAI key.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'IMAGE_STUDIO_JUDGE_MODEL',
    configPath: 'imageStudio.judgeModel',
  },
  {
    id: 'ux-signals',
    task: LlmTask.UX_SIGNALS,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Scheduled: the UX Signals scan triages PostHog',
    detail:
      'Threshold-crossing detectors become bug findings and PM Agent signals. Its token ' +
      'profile tracks detector count, not date range.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'ux_signals_triage',
  },
  // PM Agent (src/pm-agent, docs/pm-agent.md): one row per prompt, all labelled `pm_agent`
  // so the agent's monthly budget sums them. Each pass of a lane is one call and one
  // llm_usage row; every call first reserves its maximum cost in the run's ledger, so a
  // cap-full or queue-full day makes no call at all. Model: the prompt row in Skills Store,
  // else the tier; a provider with no key or a failing call falls back to the tier model on
  // OpenAI. When the budget runs short a lane drops to LLM_FAST_MODEL.
  ...(
    [
      [
        'analytics',
        'the platform analytics aggregates (15 dashboard sections)',
      ],
      [
        'ux-signals',
        'UX Signals findings (pm_agent_signals); skipped when there are none',
      ],
      [
        'code-health',
        'the docs, code and product map through Builder’s GitHub read tools',
      ],
      ['infra-cost', 'llm_usage spend aggregates and this registry'],
      [
        'strategy-content',
        'the mandate, Vision & strategy page, product goals, roadmap and interview notes',
      ],
      [
        'revisions',
        "an admin's feedback on a closed card (runs first; Revise now runs it alone)",
      ],
    ] as const
  ).map(
    ([lane, reads]): AiTaskEntry => ({
      id: `pm-agent-lane-${lane}`,
      task: LlmTask.PM_AGENT,
      runtime: LlmRuntime.ALLY_BE,
      tier: LlmModelTier.REASONING,
      trigger:
        'Scheduled daily at the PM Agent’s run hour (or Run now) while it is enabled, has budget ' +
        'and has free queue slots',
      detail:
        `PM Agent ${lane} lane: a read-only tool loop over ${reads}, at most 10 passes of ` +
        '12,000 output tokens (16,000 on the final submit pass), ending in one submit_candidates call of ' +
        'at most 2 candidates (one repair retry). ' +
        'Mandate, strategy page, product map, the roadmap filing checklist and a digest of what ' +
        'the roadmap already holds ride in a cached system block. It proposes; each recommendation ' +
        'is filed to the roadmap automatically for an Owner to review, never built.',
      kind: AiTaskKind.COMPLETION,
      provider: 'openai',
      defaultModel: 'gpt-5.4-mini',
      configuredBy: 'LLM_REASONING_MODEL',
      promptOverride: `pm_agent_lane_${lane.replace(/-/g, '_')}`,
    }),
  ),
  {
    id: 'pm-agent-critic',
    task: LlmTask.PM_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A PM Agent run has candidate cards that passed the deterministic and dedupe gates; also, ' +
      'at filing, one card whose stored readiness grading no longer matches the roadmap checklist ' +
      '(filing, including Retry, re-grades it)',
    detail:
      'One call per run reviews up to 12 candidates against a written rubric and grades each ' +
      "recommendation's roadmap entry against the roadmap's readiness checklist (submit_verdicts, " +
      '12,000 output tokens). Fail-closed: if it cannot run, or any readiness item is not met, the ' +
      'card does not reach the feed. The filing-time re-grade is a separate, single-card call on ' +
      'this same model (submit_readiness, at most $0.25), counted in the PM Agent monthly spend; ' +
      'the roadmap duplicate check at filing is a Roadmap call and is not. Its ' +
      'share of the run budget is held back from the lanes. Pick a different model family ' +
      'from the lanes in Skills Store to reduce correlated blind spots.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'pm_agent_critic',
  },
  {
    id: 'pm-agent-lessons',
    task: LlmTask.PM_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Weekly on the PM Agent’s lessons weekday at its run hour (IST), or Run lessons now, while ' +
      'the agent and lessons are enabled and the month has budget',
    detail:
      'One reflection call over an anonymised pack of the last 90 days of card decisions and ' +
      'outcomes (submit_lessons, 3,000 output tokens, one repair). Each surviving candidate is ' +
      'then evaluated by replaying the pm-agent-critic row (same prompt and model) over up to 20 ' +
      'past decided cards: one baseline call plus one per candidate, all counted in llm_usage ' +
      'and the monthly budget; the eval share (60% of the job cap) is held back from the reflection.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'pm_agent_lessons',
  },
  // PM Agent LangGraph port in SHADOW (Product Hub chunk 13g G2, ally-ai app/core/product_pm_agent,
  // ally-be src/pm-agent/shadow). Off unless PM_AGENT_SHADOW_ENABLED=true. Labelled
  // `product_hub_pm_agent_shadow`, never `pm_agent_*`, so it does not count against the PM Agent's budget.
  {
    id: 'pm-agent-shadow-lane',
    task: LlmTask.PRODUCT_HUB_PM_AGENT_SHADOW,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'After a TypeScript PM Agent run finishes, while PM_AGENT_SHADOW_ENABLED=true: the shadow re-runs the lanes that run ran',
    detail:
      'The same lane prompts (pm_agent_lane_*), shared block, memory and tools as the TS lane, through the agent ' +
      'gateway (agent pm_agent_shadow): a read-only tool loop of at most 10 passes ending in one submit_candidates ' +
      'call. Files nothing: its findings are stored in pm_agent_shadow_runs for the comparison. Capped at the TS ' +
      "run's reserve (at most $5), every call reserved first. Google models only.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      'Fixed in code (PM_SHADOW_MODELS.LANE = HUB_GOOGLE_MODELS.DRAFTER, src/pm-agent/shadow), backup gemini-2.5-flash; never the OpenAI tier',
    promptOverride: 'pm_agent_lane_analytics',
  },
  {
    id: 'pm-agent-shadow-critic',
    task: LlmTask.PRODUCT_HUB_PM_AGENT_SHADOW,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A PM Agent shadow run has candidates that passed the gate (ally-be code through the gateway)',
    detail:
      'One call per shadow run reviewing up to 12 candidates with the pm_agent_critic prompt (submit_verdicts, ' +
      '12,000 output tokens), on a different model from the shadow lanes. Fail-closed. Files nothing.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'Fixed in code (PM_SHADOW_MODELS.CRITIC = HUB_GOOGLE_MODELS.CRITIC), backup gemini-2.5-flash; never the OpenAI tier',
    promptOverride: 'pm_agent_critic',
  },
  {
    id: 'pm-agent-shadow-compare',
    task: LlmTask.PRODUCT_HUB_PM_AGENT_SHADOW,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'Offline only: a developer runs ally-ai scripts/pm_agent_shadow_compare.py over stored shadow rows',
    detail:
      'The comparison judge: one call per TS run (plus one per planted pair that checks the judge), pairing ' +
      'each TypeScript card with the shadow finding that ' +
      'proposes the same change (or none), with a quoted reason. Reads only the two sets of findings (titles, ' +
      'headlines, Roadmap entries), never learner or patient data. Not on any request path.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'Fixed in the script (PM_SHADOW_MODELS.JUDGE); temperature 0',
  },
  // Product Manual (src/product-manual, docs/product-manual.md). The system prompts are code
  // constants (src/product-manual/constants/manual-agent.constants.ts), not Skills Store rows, so
  // there is no promptOverride: the model is the tier's unless the resolver is given one. Both
  // labels start `product_manual_`, which is how the manual's one monthly budget sums them.
  {
    id: 'product-manual-chat',
    task: LlmTask.PRODUCT_MANUAL_CHAT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A staff member sends a message in the Product Manual chat (admin → Roadmap → Product Manual)',
    detail:
      'A tool loop of at most 10 lookups plus one closing pass per message, 4,000 output tokens a ' +
      'pass, each pass one llm_usage row. It searches and reads the manual first, then the code on ' +
      'master through Builder’s GitHub read tools, the roadmap, and the Analytics Agent for callers ' +
      'holding analytics_agent (that call is the analytics agent’s own row). It may edit or add a ' +
      'manual page live and put rough ideas in the drafts tray; edits are withheld once the month’s ' +
      'manual budget is used up, reading and answering are not. Prompt and page outline ride in two ' +
      'cached system blocks; a failing provider retries the pass once on the tier model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'product-manual-agent',
    task: LlmTask.PRODUCT_MANUAL_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Weekly on Mondays (07:30 IST), or Run now in the Product Manual settings, while the weekly ' +
      'agent is switched on and the month has budget',
    detail:
      'Applies open manual proposals (from coding agents and the chat), then checks pages against the ' +
      'code on master: at most 25 work items a run and 8 passes of 4,000 output tokens each, then one ' +
      '600-token summary call. Every pass first reserves its worst-case cost inside a per-run cap ' +
      '(the smaller of what is left this month and a quarter of the monthly budget); a pass that ' +
      'cannot reserve is not made and the run stops cleanly. Writes go through the single page ' +
      'writer, so every change is a revision in the change log.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'product-manual-sync-triage',
    task: LlmTask.PRODUCT_MANUAL_SYNC_TRIAGE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A commit reaches master and its queued sync event is picked up (every 5 minutes), while the manual ' +
      'agent is on and its sync mode is not off',
    detail:
      'One call per commit, no tools, 400 output tokens: reads the commit title and a shortened diff and ' +
      'answers whether a person using Ally would see or be able to do something different. Refactors, ' +
      'tests, CI, docs and dependency bumps stop here. It reserves its worst case inside the tick’s cap ' +
      'first; shares the manual’s one monthly budget.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_FAST_MODEL',
  },
  {
    id: 'product-manual-sync-editor',
    task: LlmTask.PRODUCT_MANUAL_SYNC_EDITOR,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Triage said a commit changes what a person sees or can do (same tick, same switches as triage)',
    detail:
      'A tool loop of at most 6 passes of 6,000 output tokens per commit. It gets the diff and the pages ' +
      'whose code anchors the commit touched, and may read manual pages and propose an exact-text ' +
      'replace, an insert after a quoted line, or a new page, each backed by diff lines that code ' +
      'checks are really in the diff. In shadow mode proposals are stored as drafts and no page changes. ' +
      'Every pass reserves its worst case inside the tick’s cap first.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  // Strategy Agent (src/strategy-agent, docs/strategy-agent/spec.md). Every call is labelled
  // `strategy_agent` in llm_usage and counted in the agent's own monthly budget (Settings in its tab).
  {
    id: 'strategy-agent-interpreter',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'The strategy owner answers a card in Roadmap → Strategy (the fast pass), while the agent is on and the month has budget',
    detail:
      'One structured call (submit_interpretation, one repair) turns new answers into model changes, ' +
      'stale-question ids and at most two follow-ups. Runs on the FAST tier unless a model is set for ' +
      'the interpreter role in the tab or the prompt row.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'strategy_agent_interpreter',
  },
  {
    id: 'strategy-agent-researcher',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Discovery (first run), each deep pass with research allowed, the question pre-check and the weekly drift check',
    detail:
      'A read-only tool loop of at most 8 lookups (14 in discovery) plus one closing pass, 6,000 output ' +
      'tokens a pass. Results pass the data fence (scrubbed, summary-only sources). analytics_ask is ' +
      'charged to the run at a fixed estimate; every pass reserves its worst case first.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_researcher',
  },
  {
    id: 'strategy-agent-web-researcher',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Discovery and deep passes that need market facts, when a Gemini key is configured',
    detail:
      'One Gemini answer grounded on Google Search (the google_search tool; $0.035 a grounded request on ' +
      'Gemini 2.x, charged to the run only when it succeeds), then a short loop that reads the pages ' +
      'the grounding metadata names and ends with submit_evidence. Skipped where no Gemini key exists.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy:
      "The newest Gemini Pro in LLM_MODEL_REGISTRY (Flash when the budget is degraded); the owner's " +
      'researcher pick on the Strategy settings wins when it is a Gemini model',
    promptOverride: 'strategy_agent_web_researcher',
  },
  {
    id: 'strategy-agent-writer',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Discovery, every N answers (deep pass), nightly, an owner edit or comment, or Refresh',
    detail:
      'One structured call (submit_revision, 12,000 output tokens, one repair) revises the strategy model. ' +
      'Changes to decided elements are blocked in code and become reopen questions.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_writer',
  },
  {
    id: 'strategy-agent-critic',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'After each writer revision (discovery and deep passes)',
    detail:
      'One structured call (submit_review) scores the strategy against a nine-item rubric and lists issues. ' +
      'Moved to a configured model of a different provider from the writer when both resolve to the same one.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_critic',
  },
  {
    id: 'strategy-agent-questions',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Discovery and every deep pass, to refill the bench behind the ten live cards',
    detail:
      'One structured call (submit_questions) drafts up to 30 candidates, each with a short insight for the owner; ' +
      'code pre-checks the lookup-able ones ' +
      'with the researcher and ranks the rest (impact, owner-only, readiness, effort, lessons, diversity).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_questions',
  },
  {
    id: 'strategy-agent-drift',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Weekly on the drift weekday (IST), while the agent is on and the month is below its degraded level',
    detail:
      'One research loop over stale evidence and the roadmap, then one structured call (submit_drift); ' +
      'drift items become badge items and questions.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_drift',
  },
  {
    id: 'strategy-agent-themes',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Weekly before the drift check, when enough roleplay sessions exist',
    detail:
      'One structured call over sampled, scrubbed roleplay excerpts (submit_themes); themes under the minimum ' +
      'session and organisation counts are dropped in code. The agent reads only the themes.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'strategy_agent_themes',
  },
  {
    id: 'strategy-agent-target-sorter',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'The strategy owner uploads a list of target organisations in Roadmap → Strategy → Targets',
    detail:
      'One structured call (submit_tags) per 50 organisations tags type, region, size and whether they ' +
      'train counsellors from the scrubbed upload alone (no web). Organisations it skips are marked unknown.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'strategy_agent_target_sorter',
  },
  {
    id: 'strategy-agent-target-focus',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'After the target sorter finishes a list',
    detail:
      'One structured call (submit_focus) over segment counts and the strategy summary suggests the ' +
      'segment to research first. Only a suggestion: the owner sets the focus.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      "LLM_REASONING_MODEL, or the owner's writer pick on the Strategy settings",
    promptOverride: 'strategy_agent_target_focus',
  },
  {
    id: 'strategy-agent-target-researcher',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "Hourly while the owner has a focus segment, research allowance is left and a Gemini key is configured; or 'Research next batch'",
    detail:
      'Up to 25 organisations a run, each a Gemini answer grounded on Google Search (charged to the run ' +
      "only when it succeeds) then a short loop ending with submit_fit. Capped by research's share of the " +
      'monthly limit (25% by default).',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      "The newest Gemini Flash in LLM_MODEL_REGISTRY; the owner's researcher pick on the Strategy settings wins " +
      'when it is a Gemini model',
    promptOverride: 'strategy_agent_target_researcher',
  },
  {
    id: 'strategy-agent-interpreter-graph',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.FAST,
    trigger:
      "The fast pass, only while the Strategy settings put fast runs on the 'ai' engine (off by default)",
    detail:
      'LangGraph port (chunk 15): the same interpreter call as strategy-agent-interpreter, made in ally-ai ' +
      '(app/core/strategy_agent) with the prompt text, models and cap ally-be sends; its writes come back ' +
      'through the agent gateway. Counted in the same monthly budget.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'Resolved by ally-be as for strategy-agent-interpreter and sent with the run',
    promptOverride: 'strategy_agent_interpreter',
  },
  {
    id: 'strategy-agent-deep-graph',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_AI,
    tier: LlmModelTier.REASONING,
    trigger:
      "A deep pass or discovery, only while the Strategy settings put that kind on the 'ai' engine (off by default)",
    detail:
      'LangGraph port (chunk 16): the researcher, web researcher, writer, critic and question selector ' +
      'calls of the in-process deep pass, made in ally-ai (app/core/strategy_agent/deep_pass.py, shared ' +
      'parts in app/core/agent_parts) with the prompt texts, models and cap ally-be sends. The critic ' +
      'runs on a different provider from the writer. Writes come back through the agent gateway. ' +
      'Counted in the same monthly budget.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'Resolved by ally-be per role as for the in-process roles and sent with the run',
    promptOverride: 'strategy_agent_writer',
  },
  {
    id: 'agent-code-question',
    task: LlmTask.STRATEGY_AGENT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'An agent on the gateway asks a code question (ask_code_question); today only the Strategy Agent on the ai engine',
    detail:
      'A read-only opencode job on GitHub Actions (.github/workflows/agent-code-question.yml) answers ' +
      'one question about the code with file:line citations; the answer becomes evidence. At most 2 a ' +
      "run, $0.50 reserved from the asking run's budget each; the job's measured cost is recorded.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3.5-flash',
    configuredBy: 'AGENT_CODE_QUESTION_MODEL repository variable',
  },
  {
    id: 'strategy-agent-eval-owner',
    task: LlmTask.STRATEGY_AGENT_EVAL_OWNER,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An engineer runs the strategy eval harness with --owner model (by hand, never in prod)',
    detail:
      "Simulates the strategy owner answering the agent's cards from a fixture company. Not counted in the agent's budget.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4.1-mini',
    configuredBy: 'OWNER_MODEL in ally-ai app/core/strategy_eval/models.py',
  },
  {
    id: 'strategy-agent-eval-research-judge',
    task: LlmTask.STRATEGY_AGENT_EVAL_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An engineer runs the strategy eval harness with --judges model (by hand)',
    detail:
      "Grades whether research found the facts the fixture hides. Not counted in the agent's budget.",
    kind: AiTaskKind.COMPLETION,
    provider: 'google',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'JUDGE_MODEL in ally-ai app/core/strategy_eval/models.py',
  },
  {
    id: 'strategy-agent-eval-quality-judge',
    task: LlmTask.STRATEGY_AGENT_EVAL_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An engineer runs the strategy eval harness with --judges model (by hand)',
    detail:
      "Grades the published strategy document against the rubric. Not counted in the agent's budget.",
    kind: AiTaskKind.COMPLETION,
    provider: 'google',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'JUDGE_MODEL in ally-ai app/core/strategy_eval/models.py',
  },
  {
    id: 'strategy-agent-eval-agreement-judge',
    task: LlmTask.STRATEGY_AGENT_EVAL_JUDGE,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'An engineer runs the strategy eval harness with --judges model (by hand)',
    detail:
      "Checks the model judges agree with the code graders on a sample. Not counted in the agent's budget.",
    kind: AiTaskKind.COMPLETION,
    provider: 'google',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'JUDGE_MODEL in ally-ai app/core/strategy_eval/models.py',
  },
  {
    id: 'foundational-skills-judge',
    task: LlmTask.FOUNDATIONAL_SKILLS_ASSESSMENT,
    runtime: LlmRuntime.ALLY_BE,
    // The call always names FHS_JUDGE_MODEL, which wins the resolution chain;
    // the tier is only the floor LlmTargetResolverService insists on, and
    // neverFallback means it is never actually used (the llm-preview pattern).
    tier: LlmModelTier.REASONING,
    neverFallback: true,
    trigger:
      'Scheduled: a learner crosses another 5,000 characters of roleplay speech',
    detail:
      "Scores one cut of a learner's own practice speech against the fixed foundational " +
      'helping skills rubric (14 skills; non-verbal is not text-assessable) for the Priority tab growth chart. ' +
      'Every 30 min, at most 24 cuts per tick; the first deploy backfills history. The model ' +
      'is pinned in code rather than tier-resolved and never falls back, because the chart ' +
      'compares scores across months and a substituted model would move the whole curve.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'FHS_JUDGE_MODEL (src/foundational-skills/constants/helping-skills-rubric.constants.ts) — pinned; changing it is a rubric version bump',
  },
  {
    id: 'foundational-skills-benchmark-judge',
    task: LlmTask.FOUNDATIONAL_SKILLS_BENCHMARK_JUDGE,
    runtime: LlmRuntime.ALLY_BE,
    // Pinned exactly like foundational-skills-judge: the call names
    // FHS_JUDGE_MODEL, the tier is only the resolver's floor, and neverFallback
    // keeps a substitute model from ever scoring one end of a before/after pair.
    tier: LlmModelTier.REASONING,
    neverFallback: true,
    trigger:
      'Scheduled: a learner completes a session of a roleplay flagged as the foundational skills benchmark',
    detail:
      'Scores the WHOLE session (helper and client turns, no transcript stored) with the same ' +
      "rubric, judge prompt and pinned model as the cut judge, so a learner's first and latest " +
      'benchmark sessions can be compared on a fixed scenario (Highlights benchmark chart, ' +
      'AAQ-189). Every 30 min, at most 8 sessions per tick, after cut sealing; sessions with ' +
      'under 1,500 characters of learner speech are stored SKIPPED with no call. One call per ' +
      'session per rubric version; failures retry hourly up to 3 attempts. Volume is the number ' +
      'of benchmark sessions taken, typically two per learner.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'FHS_JUDGE_MODEL (src/foundational-skills/constants/helping-skills-rubric.constants.ts) — pinned, shared with foundational-skills-judge; changing it is a rubric version bump',
  },
  {
    id: 'helpline-qa-judge',
    task: LlmTask.HELPLINE_QA_JUDGE,
    runtime: LlmRuntime.ALLY_BE,
    // Pinned exactly like foundational-skills-judge: the call names
    // FHS_JUDGE_MODEL, the tier is only the resolver's floor, and neverFallback
    // keeps a substitute model from scoring some listeners' chats.
    tier: LlmModelTier.REASONING,
    neverFallback: true,
    trigger: 'Scheduled: a text-helpline chat that a listener took has ended',
    detail:
      "Scores the listener's side of one ended chat against the helping-skills " +
      'rubric (same rubric, pinned model and validation as the cut judge; the prompt ' +
      'frames it as a real text chat rather than a roleplay). Every 30 min, at most 10 ' +
      'chats per tick, 5 min after the end. Chats with fewer than 3 listener messages ' +
      'or 300 listener characters are stored SKIPPED with no call; erased chats are ' +
      'never scored. One call per eligible chat; a failure is retried on later ticks, ' +
      'at most 3 attempts in all. ' +
      'Levels are derived in code, never asked of the model. Off with ' +
      'HELPLINE_QA_SCHEDULE=off.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'FHS_JUDGE_MODEL (src/foundational-skills/constants/helping-skills-rubric.constants.ts) — pinned, shared with foundational-skills-judge',
  },
  {
    id: 'feedback-improvement-skill-mapping',
    task: LlmTask.FEEDBACK_IMPROVEMENT_SKILL_MAPPING,
    runtime: LlmRuntime.ALLY_BE,
    // Pinned like the FHS judges: the call names FEEDBACK_SKILL_MAPPER_MODEL,
    // the tier is only the resolver's floor, and neverFallback keeps a
    // substitute model from filing half the history under different skills.
    tier: LlmModelTier.FAST,
    neverFallback: true,
    trigger:
      "Scheduled: a learner's completed roleplay session has a debrief listing areas of growth",
    detail:
      'Files each improvement the debrief told the learner to work on under ONE of the 14 ' +
      'foundational helping skills, or none, for the Helping skills "named improvements that ' +
      'were acted on" chart (AAQ-221). One call per session, all its improvements batched; ' +
      'temperature 0, JSON mode; stores skill keys by position, never the debrief text. Only ' +
      'settled, countable sessions outside test orgs, of learners who already have a scored ' +
      'helping-skills cut (the only learners the chart can use), oldest first. Every 30 min, ' +
      'at most 20 sessions per tick (960 a day while a backlog clears); failures retry hourly ' +
      'up to 3 attempts; one call per session per mapper version. OFF unless ' +
      'FEEDBACK_SKILL_MAPPING_SCHEDULE=on. A cheap non-reasoning model because this is a short ' +
      'closed-set classification, and pinned because the mapping is stored and compared over ' +
      'time. About 3,000 prompt tokens (2,700 of them the fixed rubric, so a cacheable prefix) ' +
      'and under 100 completion tokens: roughly $0.0005 a call at list price.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy:
      'FEEDBACK_SKILL_MAPPER_MODEL (src/foundational-skills/constants/feedback-skill-mapper.constants.ts) — pinned; changing it is a FEEDBACK_SKILL_MAPPER_VERSION bump',
  },
  {
    id: 'mobile-release-whats-new',
    task: LlmTask.MOBILE_RELEASE_WHATS_NEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'An admin drafts App Store "What\'s New" copy',
    detail:
      'Turns ally-mobile commit subjects since the last release into release notes.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'mobile_release_whats_new',
  },
  {
    id: 'product-updates-consolidate',
    task: LlmTask.PRODUCT_UPDATES_CONSOLIDATION,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Scheduled: every 30 minutes while there are new merges, and in a batch loop during an admin-started backfill',
    detail:
      'One call per batch of up to 30 clustered merges. Places each cluster as a new product ' +
      'update, onto an open one, or as noise, and writes its public and team text. The only ' +
      'model output that reaches the public changelog, so the reply is validated field by ' +
      'field and anything unverifiable goes back to the queue. JSON mode. The prompt row ' +
      'starts on openai/gpt-5 (the defaultModel in its contract): side by side on real journal ' +
      'weeks the tier default wrote noticeably more jargon into public text. The tier model ' +
      'below is the fallback if the prompt model fails.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'product_updates_consolidate',
  },
  {
    id: 'changelog-journal-draft',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Every merge to a release branch, in ally-private's append-entry.yml (GitHub Actions)",
    detail:
      'Drafts the one-line note on each entry of the per-merge journal (CHANGELOG.md). Runs in ' +
      'ally-private, not in this service, so it records no llm_usage. Product updates read the ' +
      'note as context; the public changelog is built from those updates, not from this line.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy:
      'MODEL in ally-private/.github/scripts/append_entry.py, keyed by the GEMINI_API_KEY secret of that repo',
  },
  {
    id: 'roadmap-ai',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The Roadmap de-duplicates or assesses an idea (including one the PM Agent files), or summarises an interview note',
    detail:
      "The duplicate check's confirmation pass, goal-impact assessment " +
      '(the PM Agent runs the duplicate check once per card before filing it, every new recommendation being filed automatically, and its ' +
      "filing is assessed like any other; that spend is the roadmap's, not the PM Agent budget), " +
      'and interview-note summaries (POST /v1/product-roadmap/ai/summarise). Filing itself moved to the ' +
      'opportunity copilot (its own row). Goal classification, Claude-prompt generation and the old ' +
      "board's split/merge guard went with the old Product Roadmap page; the standalone readiness check, " +
      'review and enhance calls were removed earlier with the blank filing form. ' +
      "Goal-impact assessment re-runs when an idea's text changes through Roadmap v2's inline edit " +
      '(PATCH /v1/roadmap/items/:code), and can be caught up in bulk from Strategy settings ' +
      '(POST /v1/product-roadmap/strategy-goals/assess-missing). ' +
      "Roadmap v2 reuses the duplicate check twice more: a draft page's Similar ideas (GET /v1/roadmap/drafts/:code/similar, " +
      "debounced by the client after typing stops) and the Owner's triage pane (GET /v1/roadmap/items/:code/similar). " +
      'Start planning (POST /v1/roadmap/items/:code/start-planning) runs the duplicate check once per idea, as the Owner who ' +
      "pressed it, to list similar ideas in the planning agent's dated hand-off (PlanHandoffService); a failure leaves the list empty.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'the prompt row for each roadmap call',
  },
  {
    id: 'product-planning-ai',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A roadmap plan runs a review-board check (on its own the first time the PRD reads ready, or when the planner asks), reviews an outcome (a daily sweep re-asks a due analytics measure, or the builder or an Owner records a manual observation on the idea page), or the weekly signal scout runs',
    detail:
      'The planning_* prompts: the safety, privacy and AI-quality reviewers (cold, from the PRD and ' +
      'design only), the outcome reviewer (planning_outcome_review: the daily plan-outcome-sweep ' +
      'while the Roadmap is on, one call per due review date, and POST /v1/roadmap/items/:code/outcome ' +
      'for a manual measure) and the weekly signal scout (unscheduled while it has no reader). The launch and research planners ' +
      "went with that flow's routes. Every call is priced into the plan's " +
      'spend ledger (plan_spend_entries). Nothing they write leaves Ally without a person ' +
      'publishing it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'the planning_* prompt row for each call',
  },
  {
    id: 'roadmap-idea-title',
    task: LlmTask.ROADMAP_IDEA_TITLE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Someone files a Roadmap idea and asks for a suggested title, an agent (bug report) files one without a title (the PM Agent sends its card title, so its filings make no call), or the one-off script that gave every older idea a title',
    detail:
      "One short call per idea, capped at 120 output tokens: the idea's text in, one line of at most 200 characters out. " +
      "Never blocks filing: if the call fails, the title falls back to the text's first sentence cut at a word. The " +
      "backfill keeps the idea's whole original text as its Summary > Problem.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'roadmap_suggest_title',
  },
  {
    id: 'roadmap-opportunity-copilot',
    task: LlmTask.ROADMAP_OPPORTUNITY_COPILOT,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Someone works an idea up on the Roadmap: Check my idea and every reply on a private draft's page " +
      '(the old board\'s "New opportunity" conversation went with the old Product Roadmap page)',
    detail:
      'A tool loop per turn: up to 8 research passes (the board, user-interview notes, the ' +
      'Analytics Agent, UX signals, Bug Hunter findings, repo docs, GitHub code and wiki, ' +
      'First Principles from the Context Library), then a structured turn — question, readiness verdicts, draft and brief. ' +
      'On the Roadmap v2 draft page the same submit_turn also returns, per met check, the verbatim words that met it, ' +
      'and a product-goal suggestion — structured output of this call, never a second call. Its draft may also carry an ' +
      'optional short title, offered with the statement under "What will be submitted" (same call). Each draft turn is priced ' +
      'into the plan spend ledger at the idea stage ($1 wrap-up cap). One ' +
      'llm_usage row per pass. Two cached system blocks: a product map (repos, admin ' +
      'surfaces, the head of each Builder knowledge pack, the wiki and repo-docs index — ' +
      '~10k tokens, re-rendered at most every 30 min) and the Vision & strategy page, goals ' +
      'and a board snapshot. Falls back to ROADMAP_COPILOT_FALLBACK_MODEL when the resolved ' +
      'provider has no key here, its call fails or it never submits. The Analytics Agent it calls records its ' +
      'own usage.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ROADMAP_COPILOT_MODEL',
    configPath: 'roadmapCopilot.model',
    promptOverride: 'roadmap_opportunity_copilot',
  },
  {
    id: 'course-lab-course-builder',
    task: LlmTask.COURSE_LAB_COURSE_BUILDER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Someone starts or replies to a build on the Course Lab page's Build tab (staff behind the roleplay_lab toggle)",
    detail:
      'A tool loop per person message: up to 20 passes that write the course file, run the course ' +
      "checks, look up Lab roleplays, competencies and the Context Library's learning-design principles, " +
      'call the answer-key check and the design review (course-copilot-answer-key-check, ' +
      'course-copilot-review) as tools, and finally load the course as a draft. One llm_usage row per pass. Falls back to ' +
      'COURSE_LAB_BUILDER_FALLBACK_MODEL when the resolved provider has no key here.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'COURSE_LAB_BUILDER_MODEL',
    configPath: 'courseLabBuilder.model',
    promptOverride: 'course_lab_course_builder',
  },
  {
    id: 'ai-lab-run',
    task: LlmTask.AI_LAB_RUN,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    // The one task that must never be served by a substitute. An AI Lab run is
    // a deliberate test of one named model; answering from a different one
    // would make the whole feature lie about what it measured.
    neverFallback: true,
    trigger: 'An admin runs a skill in AI Lab',
    detail:
      'Model comes from the skill row and the provider is inferred from it. OpenAI and ' +
      'Anthropic only — anything else throws rather than silently substituting.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'lab_skills.model, else LLM_REASONING_MODEL',
  },
  {
    id: 'llm-preview',
    task: LlmTask.LLM_PREVIEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    // A preview answered by a substitute would report a model as working that
    // nobody tested — worse than an error, because it is believed.
    neverFallback: true,
    trigger:
      'An admin tests a model in the Model Catalog, or runs "Test this prompt" in the Prompts editor',
    detail:
      'The bench for trying a model (a fixed one-word prompt) or an edited, unsaved prompt ' +
      'against a sample input on a chosen catalog model, before saving it. Nothing is stored; ' +
      'replies are capped at 1,024 tokens for prompt tests. An OpenRouter row (12-17) is tested ' +
      "through OpenRouter with Ally's key, as its real calls run.",
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'chosen in the UI',
    configuredBy: 'Request payload (OpenAI, Anthropic or Gemini)',
  },
  {
    id: 'bug-hunter-repo-classifier',
    task: LlmTask.BUG_HUNTER,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A filed bug names no app',
    detail:
      "Picks the app (ally-be, ally-web, …) for Bug Hunter's queue; null leaves it for an admin.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'BUG_HUNTER_CLASSIFY_REPO_MODEL (compiled in)',
  },
  {
    id: 'skill-experiment-judge',
    task: LlmTask.SKILL_EXPERIMENT_JUDGE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    // A judge is a ruler: scores from two models are not comparable, and an
    // experiment's whole decision is a comparison of scores. Fail the attempt
    // (the observation is retried on the next tick) rather than mix judges.
    neverFallback: true,
    trigger:
      'Every 5 minutes, for each skill with auto-improve on and outputs waiting',
    detail:
      'Scores one skill output 1-5 per criterion of the rubric an admin wrote, blind to ' +
      'which variant produced it. Volume follows the experimented skill’s traffic, capped ' +
      'per tick.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'skill_experiments.judgeModel, else the prompt row, else LLM_REASONING_MODEL',
    promptOverride: 'skill_experiment_judge',
  },
  {
    id: 'skill-experiment-designer',
    task: LlmTask.SKILL_EXPERIMENT_DESIGNER,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'When an auto-improve experiment needs its next challenger',
    detail:
      'Drafts a revised skill text from the champion, the rubric and the judge’s reasons. ' +
      'A draft that drops, renames or invents a runtime placeholder is rejected in code and ' +
      'never served. A few calls per experiment, not per output.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'skill_experiments.designerModel, else the prompt row, else LLM_REASONING_MODEL',
    promptOverride: 'skill_experiment_designer',
  },
  {
    id: 'analytics-agent-audit',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "An audit of the Analytics Agent's recent answers runs (UI: the last 15 not yet audited; scheduled, default weekly: every answer not yet audited, up to 50)",
    detail:
      'One LangChain agent run per answered question, with read-only BigQuery and GitHub ' +
      'tools, re-checking the numbers and definitions. Several model calls per question. ' +
      'Findings are saved as one analytics_agent_audits row per run. Shares the Analytics ' +
      'Agent model; prompt is AUDIT_AGENT_SYSTEM_PROMPT in code, not a Skills Store prompt.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)',
    configuredBy: 'OPENAI_CHAT_MODEL',
  },
  {
    id: 'analytics-automation-posthog-events',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Scheduled, weekly: the Analytics Automation run starts its PostHog events agent',
    detail:
      'One LangChain agent run with read-only GitHub tools: decides whether code added since the last run needs new PostHog events and proposes them as exact-text edits. The agent holds three GitHub MCP write tools (create branch, push files, open pull request), each wrapped by a guard that refuses, in code, any write outside the platform repo, an automation/ branch and the allowed folders; reported events are then checked for personal-data property names. Prompt is POSTHOG_EVENTS_SYSTEM_PROMPT in code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)',
    configuredBy: 'OPENAI_CHAT_MODEL',
  },
  {
    id: 'analytics-automation-dbt',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The Analytics Automation dbt agent. Analysis: scheduled, weekly, right after the PostHog events agent in the same run. Changes: only when a person clicks Approve in the admin tab, and only if the PostHog pull request is merged, closed or absent on GitHub at that moment',
    detail:
      'Two separate LangChain agent runs. Analysis (read-only GitHub tools, no approval needed, edits nothing): what changed in the platform (migrations, entities, metric definitions: the "Metrics / Definition changes" section) and a plan of the dbt changes, with the items that exist only because of the PostHog events marked. Changes (after approval): applies the part of the plan the PostHog pull request outcome allows (all of it if merged, without the PostHog-dependent items if closed) by editing the dbt repo and opening a pull request through guarded GitHub MCP write tools (confined in code to the dbt repo, an automation/ branch and models/seeds/tests). Prompts are DBT_ANALYSIS_SYSTEM_PROMPT and DBT_CHANGES_SYSTEM_PROMPT in code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)',
    configuredBy: 'OPENAI_CHAT_MODEL',
  },
  {
    id: 'analytics-automation-dbt-ci-fix',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The dbt pull request the Analytics Automation dbt agent opened has a failing CI check (up to 3 times per pull request)',
    detail:
      "One LangChain agent run per fix attempt. The server polls the pull request's checks on GitHub; when one fails, the agent reads the failed job logs (read-only GitHub tools, including the Actions toolset) and pushes a fix to the same branch through the guarded push_files tool (confined in code to the dbt repo, the automation/ branch and models/seeds/tests; it cannot open, approve or merge a pull request). It is told not to weaken tests to get a pass and to push nothing when the failure is not caused by the branch. Prompt is DBT_CI_FIX_SYSTEM_PROMPT in code.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)',
    configuredBy: 'OPENAI_CHAT_MODEL',
  },
  {
    id: 'analytics-automation-pr-review',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A pull request opened by the PostHog events agent or the dbt agent is reviewed',
    detail:
      'One LangChain agent run with read-only GitHub tools, independent of the agent that wrote the pull request: reads the diff, judges it against a checklist (including no personal or health data in events) and posts a verdict as a PR comment. Never approves or merges. Prompt is PR_REVIEW_SYSTEM_PROMPT in code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.6-luna (OPENAI_CHAT_MODEL overrides it)',
    configuredBy: 'OPENAI_CHAT_MODEL',
  },
  {
    id: 'knowledge-personal-data-scan',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "A good bot's uploaded file or crawled page is read for indexing (good bots stage 5), or any source is chaptered into a knowledge book (good bot book P2)",
    detail:
      'One call per read of a document whose text is new or changed: lists names of private individuals in the first ' +
      '12,000 characters, after a free regex pass for phones, emails and ID numbers. Any finding holds the document at ' +
      "`needs_review` until the owner approves or excludes it; nothing is indexed meanwhile. Not run for the builder's own " +
      'typed text (Owner notes, learned facts, pasted text with no source address), Ally template knowledge, approved ' +
      'unchanged text, or with ASSISTANT_KNOWLEDGE_PII_REVIEW_ENABLED=false. A failed call is logged ' +
      'and the regex result alone decides. Good bot book (P2): also run once per chaptered document, typed text ' +
      'included, to mask names before the chaptering model and to refuse a title carrying one. KnowledgeReviewService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL (tier default)',
  },
  {
    id: 'handbook-distil',
    task: LlmTask.HANDBOOK_DISTIL,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Staff add a PDF or EPUB under admin → Book → AI (Handbook); the durable worker reads it into key points',
    detail:
      'One call per passage of the document (about 9,000 characters, cut at headings and paragraphs), ' +
      'JSON out, asking for short paraphrased key points and nothing quoted. Every point then passes ' +
      'the no-copy guard against its own passage and a filter that drops points referring to "the ' +
      'author", "this book" and the like; code, not the model, enforces both. The passage is sent to ' +
      'the model and never stored: not in a row, a log or the usage record (`llm_usage` keeps token ' +
      'counts and the handbook id only). A reply that will not parse is retried once; a document ' +
      'where over 30% of passages yield nothing fails as processing_failed. HandbookDistilService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
  },
  {
    id: 'handbook-embed',
    task: LlmTask.HANDBOOK_EMBED,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The worker stores a document’s key points; a Handbook update embeds each new chapter’s brief once (to match later key points to chapters)',
    detail:
      'Key points embedded in batches of 96 at 512 dimensions (text-embedding-3-small can return a ' +
      'shorter vector) and kept as float32 bytea; cosine similarity is a dot product in Node because ' +
      'pgvector is not installed. HandbookEmbeddingService.',
    kind: AiTaskKind.EMBEDDING,
    provider: 'openai',
    defaultModel: 'text-embedding-3-small',
    configuredBy: 'HANDBOOK_EMBEDDING_MODEL (code constant)',
  },
  {
    id: 'handbook-outline',
    task: LlmTask.HANDBOOK_OUTLINE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Staff confirm the first Handbook update under admin → Book → AI, with a spending limit; the durable worker names the chapters',
    detail:
      'One call per subsection (4–9 chapters) during the first generation: up to 8 of each chapter’s most central ' +
      'key points in, a title and a brief (scope + "Not covered here") per chapter out, JSON. Code then enforces ' +
      'the ≤ 7-word title limit, unique slugs and the "Not covered here" line; a missing title falls back to the key ' +
      'points’ topic. Skipped on resume for chapters already named, and skipped entirely when the same key points ' +
      'were already outlined. Prompt and reply are never logged; usage carries the handbook and run ids only. ' +
      'HandbookOutlineService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
  },
  {
    id: 'handbook-order',
    task: LlmTask.HANDBOOK_ORDER,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The same first Handbook update, after chapters are named: one call per section, then one for the order of the sections',
    detail:
      'Sees chapter titles, levels and briefs only (no key points): names the section and its subsections, puts ' +
      'subsections and chapters in learning order and lists prerequisites. Code keeps only orderings that are ' +
      'permutations and prerequisites that point backwards (so no cycles), and clamps titles. An unusable reply for ' +
      'the section order keeps the default order (beginner-heavy first). HandbookOutlineService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'handbook-chapter-write',
    task: LlmTask.HANDBOOK_CHAPTER_WRITE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A Handbook update runs (admin → Book → AI → Update handbook): one call per chapter whose key points, brief or voice changed',
    detail:
      'The chapter’s key points (at most 40, the most central), brief, place in the book and the links it may use go ' +
      'in; JSON with In short, the markdown body, takeaways and glossary comes out. Never sees document text. Code ' +
      'checks the word band, template, diagrams, links, copying from key points and any reference to a source; ' +
      'a draft with problems gets one more attempt with the problems listed. A chapter whose input hash is ' +
      'unchanged is never sent (zero tokens). The spending limit is checked before each chapter, up to 3 in ' +
      'parallel. Prompt and reply are never logged. HandbookWriterService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'handbook-change-grade',
    task: LlmTask.HANDBOOK_CHANGE_GRADE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A Handbook update rewrites a chapter that already had a version: grades how big the change was',
    detail:
      'Old and new In short, headings and takeaways in; small / meaningful / major and a one-line reader-facing ' +
      '"what changed" out. Drives the reader’s Updated mark (small stays silent); staff can override it. An ' +
      'unusable reply grades meaningful. Never on a first version (always "new") or a restore (graded in code). ' +
      'Since P4 it runs only after a full rewrite (or a revision whose own grade is unusable), and never when ' +
      'less than 5% of the body’s words changed (graded small in code). HandbookWriterService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
  },
  {
    id: 'handbook-revise',
    task: LlmTask.HANDBOOK_REVISE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A Handbook update runs (admin → Book → AI → Update handbook): one call per existing chapter that gained or lost ' +
      'key points (new documents matched to it, a merge or split moved key points)',
    detail:
      'The chapter’s current In short, body, takeaways and glossary, its brief and links, and ONLY the added and ' +
      'removed key points go in (never its unchanged key points, never document text); the revised chapter plus a ' +
      'small / meaningful / major grade and a one-line "what changed" come out. Code checks it with the same gates ' +
      'as a full write; a revision that fails a gate, every 5th revision in a row (compaction), a chapter whose ' +
      'key points came from a removed document, a brief or voice change, or a change touching over half its key ' +
      'points is written in full instead (handbook-chapter-write). Prompt and reply are never logged. ' +
      'HandbookWriterService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'handbook-restructure',
    task: LlmTask.HANDBOOK_RESTRUCTURE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A Handbook update runs and there is something to restructure: a group of new key points that fits no chapter, ' +
      'a chapter left with too few key points (often after a document was removed) or an oversized chapter. ' +
      'At most one call per run; skipped when the same situation was already put to it in an earlier run',
    detail:
      'The outline (titles, types, order), each chapter’s brief (cut to 280 characters) and key-point count, and ' +
      'per group of unplaced key points only a count, a level mix, topic labels and the chapters it sits nearest to ' +
      'go in (a few thousand tokens; never key-point text). Operations add / split / merge / move / rename / delete ' +
      'come out; each is checked in code against the outline limits (3 levels, 4–9 children, titles ≤ 7 words, no ' +
      'prerequisite cycles), at most 10% of nodes per run, moves need a stated reason. Renames, moves and merges ' +
      'write slug redirects at publish. An unusable reply changes nothing except the merges code must make for ' +
      'chapters with too few key points. Prompt and reply are never logged. HandbookRestructureService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
  },
  {
    id: 'knowledge-book-chaptering',
    task: LlmTask.KNOWLEDGE_BOOK_CHAPTERING,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A source is read into a good bot that has the knowledge book on (good bot book P2: upload, crawl, paste or re-sync), ' +
      "or Ally staff run the one-off book migration on an existing good bot (P7, v1/support/knowledge-book-migration/run), at Ally's cost, " +
      'or an Author or Editor presses "Reorganise" on the knowledge book (P9, POST v1/chatbots/:id/book/regroup), live good bots included',
    detail:
      'One call per document (per 40 passages on long ones, a retry when over 10% of passages are left out): names ' +
      "and describes chapters in the document's language, reusing the book's existing chapter map. Input is masked " +
      '(regex patterns plus the names scan) and passages are cut to 500 characters. Code assigns every passage, merges ' +
      'small chapters and refuses titles carrying personal data. Not run without the per-bot knowledge_book ' +
      "flag, except by the P7 migration, which chapters a good bot's own indexed documents (never held, shared or " +
      'hand-typed ones) before switching the flag on, as Ally-paid usage (template_index, no creator or payer). ' +
      'A failed call files the document under one chapter. P9 "Reorganise" re-chapters every own, indexed source into a NEW ' +
      'staged map (the staged map, not the live one, is offered for reuse), charged to the author as indexing usage through ' +
      'the credits gate (it waits at $0); template documents stay Ally-paid. KbChapteringService; KbBookMigrationService; ' +
      'KbBookRegroupService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'knowledge_book_chaptering_system',
  },
  {
    id: 'knowledge-conflict-judge',
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'At answer time, the top passages for a question come from different documents and the code check is unsure (good bots stage 5, optional)',
    detail:
      'Says whether two passages from different documents contradict each other on the asked point. Runs only when the ' +
      'free numeric/phone/email mismatch heuristic found nothing and the caller asks for the judge; a contradiction is ' +
      'stored as an owner question in the unanswered queue (reason `conflict`). Not wired into the engine yet. ' +
      'AnswerConflictService.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL (tier default)',
  },
];

/* ─────────────────────────────────────────────────────────────────────────────
 * Builder — the PRD-interview and coding agent.
 * The only place with explicit model tiering. Defaults live in ONE constant
 * (BUILDER_MODEL_DEFAULTS) because per-getter literals had already drifted once.
 * ────────────────────────────────────────────────────────────────────────── */

const BUILDER_TASKS: AiTaskEntry[] = [
  {
    id: 'builder-interview',
    task: LlmTask.BUILDER_INTERVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'An admin talks to Builder about what to build, or an Owner starts planning an idea or writes to its planning agent, or someone answers the agent on an idea (the holder, or once every open question is answered)',
    detail:
      'PRD interview, tool loop capped at 16 round-trips. With builder_settings.validatedTurns ' +
      '(default on) a turn ends only through ask_admin / finish_turn, checked before it is shown: ' +
      'a reply batched with an unread lookup or a failed call, or claiming a PRD change or a ready ' +
      'PRD that is not so, goes back to the model — so a turn can take a pass or two more than ' +
      'before (at most two rejections, then a pass offered only edit and turn-ending tools). Off, ' +
      'the prior streamed loop runs. A session opened from a roadmap opportunity also carries ' +
      "the opportunity's hand-off (description, copilot brief, filing interview) as a third " +
      'cached system block on every turn. A plan session past its one idea ' +
      'ceiling (ledger + runner spend) does not start a turn at all (PlanCeilingService). ' +
      "Roadmap v2 (P3b): after Start planning the plan interview runs in the idea's one session, and " +
      'each turn also reads every answer, comment and settled choice posted since the last turn by anyone ' +
      'with Roadmap access, attributed as [Name · role] (no extra call; a longer user message). ' +
      'Conflicting answers are withheld until the settler chooses. ' +
      'Start planning queues the opening turn in the background, and the planner (an Owner or ' +
      "the assigned builder) starts a turn from the idea page's composer (PlanTurnService): one " +
      'turn per press, the same call. An answer to the agent starts a turn too when the interview holder answers or ' +
      "every question of the agent's latest turn has an answer (US-26, BuilderPlanConversationService). " +
      "An idea planned in an older Builder interview (kind 'build') runs as that idea's plan (US-21). " +
      'A turn refused or failed before it ran writes a system note into the transcript, kept out of the model history (US-24). ' +
      'A plan turn also reads what its Close plan gate still lists ' +
      '(design, success measure, checks, conflicts), may set the success measure with ' +
      'set_success_measure (no model call), and a "ready" claim is sent back while that gate is open. ' +
      "A plan session's hand-off opens with a dated block of the idea as it stands at Start planning (votes, " +
      'comments, similar ideas; built without a model call except the similar-ideas check, which is the roadmap-ai row), ' +
      'and its tool belt adds three read-only Roadmap tools (search_roadmap_ideas, read_roadmap_idea, ' +
      "search_interview_notes) that reuse the idea agent's lookups — the board search embeds its query (corpus-embedding), no completion. " +
      'ask_admin may mark a question forAuthor (about the problem or the user): it is addressed to ' +
      "the idea's author with a notice; the turn's own call is unchanged (no extra call).",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'BUILDER_INTERVIEW_MODEL',
    configPath: 'builder.interviewModel',
  },
  {
    id: 'builder-research',
    task: LlmTask.BUILDER_RESEARCH,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'Builder reads the codebase before answering',
    detail: 'One-shot research pass during the interview.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'BUILDER_INTERVIEW_MODEL',
    promptOverride: 'builder_research_system',
    configPath: 'builder.interviewModel',
  },
  {
    id: 'builder-interview-summary',
    task: LlmTask.BUILDER_INTERVIEW_SUMMARY,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'The interview grows long',
    detail:
      'Summarises the oldest turns to bound context growth. Sits outside the cached ' +
      'prefix, so a failed summarisation falls back to full replay.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'BUILDER_MECHANICAL_MODEL',
    promptOverride: 'builder_interview_summary_system',
    configPath: 'builder.mechanicalModel',
  },
  {
    id: 'builder-prd-review',
    task: LlmTask.BUILDER_PRD_REVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A PRD first reads ready, then each time it changes with findings open — at the end of ' +
      'an interview turn, on an admin edit, and before a validated reply that says the PRD ' +
      'is ready is judged',
    detail:
      'A cold reviewer over the PRD, the evidence log, the transcript and the reusable-systems ' +
      'map. The first pass files contradictions, unsupported claims, unapplied corrections, ' +
      'missed reuse and a missing success metric; later passes are builder-prd-recheck, ' +
      'below. Findings block readiness until fixed or dismissed with a reason. A reply claiming ' +
      'ready runs the review the turn end would have run, earlier, so the claim is judged ' +
      'against findings this turn already fixed; it adds a call only when the turn edits again ' +
      'after a claim is sent back (at most two per turn). On the platform ' +
      'reasoning tier on purpose: a different model family from the Gemini interviewer it ' +
      'checks, so the two do not share blind spots.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_prd_review_system',
  },
  {
    id: 'builder-prd-recheck',
    task: LlmTask.BUILDER_PRD_REVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger: '...and each time the PRD changes with review findings open',
    detail:
      "The cold reviewer's later passes (usage metadata.mode=recheck): re-read only the open " +
      'findings against the current PRD, and can close one but never add one, so the loop ' +
      'converges. Its own row because it is its own prompt, with its own model in the Skills ' +
      "Store; recorded under the review's usage label.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_prd_recheck_system',
  },
  {
    id: 'builder-discovery-plan',
    task: LlmTask.BUILDER_DISCOVERY_PLAN,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "An admin's opening message in a Builder interview, with the situation brief on",
    detail:
      'Plans the discovery sweep the server runs before Builder replies: 8-12 queries of one ' +
      'to three words over the platform map, docs, wiki, code search and the AI task ' +
      'registry. Once per interview (at most twice, if the first turn had nothing to brief ' +
      'on); the searches themselves are tool calls, not model calls. A failure falls back ' +
      "to queries from the request's own words. builder_settings.situationBrief turns it off.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    tier: LlmModelTier.FAST,
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'builder_discovery_plan_system',
  },
  {
    id: 'builder-eval-admin',
    task: LlmTask.BUILDER_EVAL,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A Builder replay eval needs the admin’s next message',
    detail:
      'The simulated admin in a replay: answers the sandboxed interviewer from the fixture’s ' +
      'recorded admin words and ground-truth checklist, and corrects it wherever the truth ' +
      'contradicts it. One call per replayed turn. The sandboxed interviewer and reviewer ' +
      'passes of a replay are recorded under this task too (metadata.evalOf says which), so ' +
      'eval spend never shows up as real interviews.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_eval_admin_system',
  },
  {
    id: 'builder-eval-judge',
    task: LlmTask.BUILDER_EVAL,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A Builder replay finishes and its PRD is scored',
    detail:
      'Checks the replay’s final PRD against the fixture’s checklist, item by item. Scores ' +
      'only: the deterministic gates decide whether a run passes.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_eval_judge_system',
  },
  {
    id: 'builder-correction-classify',
    task: LlmTask.BUILDER_CORRECTION_CLASSIFY,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Daily, over the last three days of admin replies in Builder interviews',
    detail:
      'Decides whether an admin reply corrected Builder and of what kind (missing capability, ' +
      'stale doc, platform scope, over-asking), and drafts what it should teach: a lesson ' +
      'candidate, a reuse line, a doc fix and an eval checklist line. One call per free-text ' +
      'reply that follows a Builder message; card picks and acknowledgements are skipped ' +
      'without a call. Capped at 200 messages a scan.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_correction_system',
  },
  {
    id: 'builder-epic-decomposition',
    task: LlmTask.BUILDER_EPIC_DECOMPOSITION,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A large PRD is cut into milestones',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3.1-pro-preview',
    configuredBy: 'BUILDER_PLANNER_MODEL',
    promptOverride: 'builder_epic_system',
    configPath: 'builder.plannerModel',
  },
  {
    id: 'builder-build',
    task: LlmTask.BUILDER_BUILD,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'An admin drafts the technical design from a ready PRD',
    detail:
      'The design run on builder-session.yml: the designer on the planner model, the ' +
      'critic on the verifier model, reading every service from one checkout of the ' +
      'monorepo. Usage is reported back by the runner. Builds themselves are issues ' +
      'worked by opencode (builder-opencode-build, below).',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3.1-pro-preview',
    configuredBy:
      'BUILDER_BUILD_MODEL / BUILDER_PLANNER_MODEL / BUILDER_VERIFIER_MODEL',
    configPath: 'builder.coderModel',
  },
  /*
   * The two GitHub-native halves below run opencode in the monorepo's own
   * Actions, not through an SDK here, so no `configPath`: their model is a
   * repository variable the workflow reads. Usage reaches ally-be as a POST
   * to pipeline/usage from the workflow (opencode-usage.py) and is recorded
   * against BUILDER_BUILD, the same label as the design run — which is why
   * both rows share its task.
   */
  {
    id: 'builder-opencode-build',
    task: LlmTask.BUILDER_BUILD,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A build issue is labelled `builder`, or `/oc` asks for a fix on its pull request',
    detail:
      'One workflow (.github/workflows/builder.yml → builder-opencode.yml) builds every ' +
      "service: it reads the service from the issue's `builder-service` marker, sets up " +
      'that folder of the monorepo, fetches the private spec from Builder and runs ' +
      '`opencode github run` there. The same run answers `/oc` comments on the pull ' +
      'request it opened, with the fix request Builder renders from the outstanding feedback.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3-flash-preview',
    configuredBy:
      'BUILDER_MODEL (Actions variable on the monorepo, read by .github/workflows/builder-opencode.yml)',
  },
  {
    id: 'builder-repo-review',
    task: LlmTask.BUILDER_BUILD,
    runtime: LlmRuntime.ALLY_BE,
    trigger: "An opencode pull request's CI goes green",
    detail:
      'The code review with the code checked out (.github/workflows/builder-review.yml → ' +
      'builder-review-opencode.yml): parallel review passes and a verify pass as opencode ' +
      "agents in the service's folder, filing findings to Builder, which sends them to " +
      'opencode as `/oc`. Dispatched by ally-be with the service named; the run id is in ' +
      'the run title so ally-be can find its own run.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3.1-pro-preview',
    configuredBy:
      'BUILDER_REVIEW_MODEL, falling back to BUILDER_REVIEW_FALLBACK_MODEL (Actions variables on the monorepo, read by .github/workflows/builder-review-opencode.yml)',
  },
  {
    id: 'builder-session-ask',
    task: LlmTask.BUILDER_SESSION_ASK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'An admin asks one Builder session a question from the Builder tab',
    detail:
      'Read-only: one call per question, grounded in the PRD, transcript tail, runs, pull ' +
      "requests, the session's History and the admin's rules. Takes no turn lock and writes " +
      'no transcript; the answer is stored in History.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_session_ask_system',
  },
  {
    id: 'builder-work-ask',
    task: LlmTask.BUILDER_WORK_ASK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'An admin asks about all of Builder’s work at once (⌘K → Ask about all work)',
    detail:
      'Read-only: one call per question over the sessions in progress, pending decisions, ' +
      'rules, recent History and Up next.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'builder_work_ask_system',
  },
  {
    id: 'builder-rule-draft',
    task: LlmTask.BUILDER_RULE_DRAFT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'An admin makes a rule from one of their answers',
    detail:
      'One short call: generalises the answer into a one-sentence rule and an area, which ' +
      'the admin edits before saving. Nothing is saved by the model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'builder_rule_draft_system',
  },
  {
    id: 'builder-rule-match',
    task: LlmTask.BUILDER_RULE_MATCH,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      '...and the rule editor previews what the rule would have applied to',
    detail:
      'One call per preview over up to 60 History decisions from the last 90 days; cached in ' +
      'Redis per statement and scope for 10 minutes, so typing does not re-bill it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'builder_rule_match_system',
  },
  {
    id: 'builder-outcome-categorise',
    task: LlmTask.BUILDER_OUTCOME_CATEGORISE,
    runtime: LlmRuntime.ALLY_BE,
    trigger: '...and how the run turned out is categorised',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'BUILDER_MECHANICAL_MODEL',
    promptOverride: 'builder_outcome_system',
    configPath: 'builder.mechanicalModel',
  },
  {
    id: 'builder-context-selection',
    task: LlmTask.BUILDER_CONTEXT_SELECTION,
    runtime: LlmRuntime.ALLY_BE,
    // Deliberately NOT tiered: the call site names `builder.mechanicalModel`
    // explicitly, so the choice a tier exists to make has already been made,
    // and `configPath` below is the truth about what serves this task.
    //
    // Until 2026-09-23 this row nonetheless failed on every single run —
    // `callConfigForAiTask` demanded a tier from every caller, whether or not
    // one was needed — and failed quietly: every Builder build logged
    // "Exemplar re-rank failed, falling back to most recent" and carried on,
    // so the relevance ranking this row exists to perform had never once
    // happened in production. A build silently handed the most RECENT
    // exemplars instead of the most RELEVANT ones looks exactly like a build
    // that got good ones.
    trigger: 'A new session picks which past lessons to see',
    detail: "Lesson and exemplar selection for the next run's context.",
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'BUILDER_MECHANICAL_MODEL',
    promptOverride: 'builder_exemplar_rank_system',
    configPath: 'builder.mechanicalModel',
  },
  {
    id: 'builder-exemplar-summary',
    task: LlmTask.BUILDER_CONTEXT_SELECTION,
    runtime: LlmRuntime.ALLY_BE,
    // Untiered for the same reason as builder-context-selection above: the
    // call names `builder.mechanicalModel`, which the prompt's own model beats.
    trigger: 'A finished build is recorded as an exemplar',
    detail:
      'Writes the 120-150 word note later builds are shown about this one. Recorded under ' +
      'the context-selection usage label (metadata.kind=exemplar_summary); a failure stores ' +
      'the exemplar without a note.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-flash',
    configuredBy: 'BUILDER_MECHANICAL_MODEL',
    promptOverride: 'builder_exemplar_summary_system',
    configPath: 'builder.mechanicalModel',
  },
  {
    id: 'builder-repo-map',
    // Records no usage: the runner posts the finished map to
    // pipeline/repo-maps, and that endpoint takes no cost.
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger: "A weekly job rewrites each service's map for Builder",
    detail:
      'Sundays 03:00 UTC, one agentic opencode run per service (five), each reading its ' +
      'folder of one monorepo checkout, in .github/workflows/builder-context-refresh.yml ' +
      'via ally-be/scripts/builder/refresh-repo-map.sh. The map is what the interview ' +
      'and every build phase read before opening files.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-3.1-pro-preview',
    configuredBy: 'BUILDER_MAP_MODEL (scripts/builder/refresh-repo-map.sh)',
  },
  {
    id: 'security-audit-review',
    // Records no usage: the runner posts only its findings, and no cost.
    task: null,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'The weekly security check reviews each service (Sundays 21:17 UTC)',
    detail:
      'One read-only agentic opencode run per service (five) in ' +
      '.github/workflows/security-audit.yml, over the last 7 days of changes unless run as a ' +
      'deep check. Its findings are filed as Product Hub notes. A model opencode does not know, ' +
      'or a run that leaves no findings list, falls back to the default here.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy:
      'SECURITY_AUDIT_MODEL (Actions variable on the monorepo, read by .github/workflows/security-audit.yml)',
  },
];

/* ─────────────────────────────────────────────────────────────────────────────
 * Bug Hunter — autonomous find-and-fix, run as headless `claude -p` sessions in
 * GitHub Actions rather than through an SDK. Usage arrives back as the run's
 * --output-format json payload, which the pipeline attaches to the run.
 * ────────────────────────────────────────────────────────────────────────── */

const BUG_HUNTER_TASKS: AiTaskEntry[] = [];

/**
 * Every AI call on the platform, in the order a reader should meet them: the
 * live voice path first because it is the highest volume, then the offline
 * analysis, then the surfaces an admin clicks, then the autonomous agents.
 */
/* ─────────────────────────────────────────────────────────────────────────────
 * Course Copilot — ally-be src/course-copilot (docs/course-copilot.md).
 *
 * One orchestrating interview agent plus one-shot specialists. Every call
 * tags `metadata.courseCopilotSessionId` (and `jobId` during a build), which
 * is what the session's budget ceiling sums. The specialists' prompt rows
 * live under `course_copilot/` in Prompt Management.
 * ──────────────────────────────────────────────────────────────────────────── */
const COURSE_COPILOT_TASKS: AiTaskEntry[] = [
  {
    id: 'course-copilot-interview',
    task: LlmTask.COURSE_COPILOT_INTERVIEW,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'A trainer talks to Course Copilot about the course they want',
    detail:
      'Streamed interview / edit turn, capped at COURSE_COPILOT_MAX_TOOL_ITERATIONS ' +
      '(10) tool round-trips. With global_settings validated_agent_turns.courseCopilot ' +
      '(default on) the shared validated runner (src/llm-agent/runtime) ends a turn only ' +
      'through ask_trainer / finish_turn, checked before it is shown — a reply batched with an ' +
      'unread lookup or a failed call, claiming a change nothing made, or leaving the ' +
      "trainer's words unrecorded without saying why goes back to the model, so a turn can " +
      'take a pass or two more (at most two rejections). Off, the prior loop runs, plus one ' +
      'tool-less wrap-up call when the cap is hit. ' +
      'The system prompt and a per-session library context block are cached; the ' +
      'brief, blueprint or course outline rides on the newest user turn. ' +
      'design_guidance_search / _get read the Context Library’s Learning Design and ' +
      'search_library its Content Catalogue — their re-rank and the blueprint’s citation check ' +
      'are the context-library rows, not this one. Runs on ' +
      'any of the three providers through AgentLlmProviderFactory — the prompt ' +
      'row wins, so set the model there (Claude Sonnet recommended for tool-use ' +
      'reliability in production).',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'COURSE_COPILOT_MODEL / COURSE_COPILOT_PROVIDER',
    promptOverride: 'course_copilot_interviewer_system',
    // Drives AgentLlmProviderFactory directly, like the character interview,
    // so `courseCopilot.model` is genuinely what it reads — no tier.
    configPath: 'courseCopilot.model',
  },
  {
    id: 'course-copilot-blueprint',
    task: LlmTask.COURSE_COPILOT_BLUEPRINT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot drafts a course blueprint for approval',
    detail:
      'One call per propose_blueprint, from the interview brief. JSON mode. The ' +
      'output is normalised and checked against the course limits before the ' +
      'trainer sees it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_blueprint_planner',
  },
  {
    id: 'course-copilot-article',
    task: LlmTask.COURSE_COPILOT_ARTICLE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot writes an article for a course',
    detail:
      'One call per article item during a build, or per add/regenerate in the ' +
      'edit loop; a second "repair" call only when the track validator rejects ' +
      'the first. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_article_writer',
  },
  {
    id: 'course-copilot-quiz',
    task: LlmTask.COURSE_COPILOT_QUIZ,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot writes a quiz for a course',
    detail:
      'One call per quiz item (plus one repair call on a validator rejection). ' +
      'JSON mode; answer keys are checked in code before anything is written.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_quiz_writer',
  },
  {
    id: 'course-copilot-journal',
    task: LlmTask.COURSE_COPILOT_JOURNAL,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'Course Copilot writes reflection prompts for a course',
    detail: 'One short call per journal item. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'course_copilot_journal_writer',
  },
  {
    id: 'course-copilot-annotation',
    task: LlmTask.COURSE_COPILOT_ANNOTATION,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot writes an annotated transcript exercise',
    detail:
      'One call per annotated-artifact item: a fictional transcript plus the ' +
      'helpful/unhelpful labels and the answer key. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_annotation_writer',
  },
  {
    id: 'course-copilot-scenario-quiz',
    task: LlmTask.COURSE_COPILOT_SCENARIO_QUIZ,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot writes a scenario quiz (branching scenario)',
    detail:
      'One call per scenario-quiz item (plus one repair call on a validator rejection): ' +
      'a scene graph with choices, endings, outcomes and scores. JSON mode; the graph ' +
      '(every choice leads somewhere, every scene reachable and finishable) is checked in code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_scenario_quiz_writer',
  },
  {
    id: 'course-copilot-bucket-sort',
    task: LlmTask.COURSE_COPILOT_BUCKET_SORT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot writes a bucket sort for a course',
    detail:
      'One call per bucket-sort item (plus one repair call on a validator rejection): ' +
      "buckets, items, each item's right bucket and an explanation. JSON mode; the key is " +
      'checked in code.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_bucket_sort_writer',
  },
  {
    id: 'course-copilot-meta',
    task: LlmTask.COURSE_COPILOT_META,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: "Course Copilot polishes a course's title and description",
    detail: 'One call per build. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'course_copilot_course_meta',
  },
  {
    id: 'course-copilot-blueprint-critic',
    task: LlmTask.COURSE_COPILOT_BLUEPRINT_CRITIC,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Course Pilot checks a freshly planned blueprint before the trainer sees it (COURSE_PILOT_CRITIC)',
    detail:
      'One critic pass per proposed blueprint against the brief and Learning Design ' +
      'principles (assessment, skill targets at A/B, progression, reflection, fit). ' +
      'Blocking findings send the plan back to the planner once. At most 8 findings. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_blueprint_critic',
  },
  {
    id: 'course-copilot-course-analyst',
    task: LlmTask.COURSE_COPILOT_COURSE_ANALYST,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A trainer asks Course Copilot how a course is going (analyse_course, Improve stage)',
    detail:
      'One call per analysis, only with at least 5 enrolled learners and at least one signal ' +
      'code raised. Sees group numbers only (completion, drop-off, attempts, first-try right ' +
      'rate per quiz question), never a learner. At most 6 suggestions. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_course_analyst',
  },
  {
    id: 'course-copilot-answer-key-check',
    task: LlmTask.COURSE_COPILOT_ANSWER_KEY_CHECK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Course Pilot checks a freshly written quiz answer key (COURSE_PILOT_ANSWER_CHECK), or the ' +
      'Course Lab builder calls its check_answer_keys tool',
    detail:
      'Answers every choice and true/false question without the key; code compares with ' +
      'the key. Disputes go back to the quiz writer once, then a still-disputed question ' +
      'is dropped. One call per quiz (two when repaired). In Course Lab, disputes fail check 4 ' +
      'and the builder fixes them itself. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_answer_key_check',
  },
  {
    id: 'course-copilot-researcher',
    task: LlmTask.COURSE_COPILOT_RESEARCHER,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Course Pilot stage asks the Researcher a question (research tool; COURSE_PILOT_STAGES)',
    detail:
      "Condenses snippets code gathered from the stage's knowledge (uploaded files, Learning " +
      'Design principles, learner profiles, example courses, learner results) into a short pack ' +
      'with a citation on every point; uncited points are dropped. One call per research. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'course_copilot_researcher',
  },
  {
    id: 'course-copilot-review',
    task: LlmTask.COURSE_COPILOT_REVIEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Course Copilot reviews a course it has just built, or the Course Lab builder calls its ' +
      'review_course tool',
    detail:
      'One critic pass after every build job settles: outcome coverage, ' +
      'difficulty progression, quiz keys against article facts, missing trigger ' +
      'warnings. At most 10 findings, posted to the chat (in Course Lab, returned to the ' +
      'builder as check 9, which never blocks and runs once per build). JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_course_reviewer',
  },
  {
    id: 'course-copilot-landing-page',
    task: LlmTask.COURSE_COPILOT_LANDING_PAGE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      "An admin asks Course Copilot to draft a course's landing page story",
    detail:
      "One call per click on the builder's Landing page tab, outside any " +
      'Copilot session. It drafts the hook, question, persona, first move, ' +
      'chapter beats and teasers, outcomes and cast from the saved course ' +
      '(sections, items, roleplay summaries, trigger warnings and the current ' +
      'page). JSON mode, with one repair call if the output cannot be parsed. ' +
      'The builder fills only empty fields; nothing is saved server-side. ' +
      'Tagged with metadata.trackId rather than a session id, so it is not ' +
      "counted against a build's budget.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_landing_page_writer',
  },
  {
    id: 'course-copilot-ally-notes',
    task: LlmTask.COURSE_COPILOT_ALLY_NOTES,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      "An admin clicks Draft with Copilot in the course builder's Ally notes (the Ally guide's course layer)",
    detail:
      'One call per click, outside any Copilot session. It drafts the notes the Ally guide ' +
      'reads about this course (who the learners are, where it is emotionally heavy and how ' +
      'to pace it, the ideas it returns to) and per-item tension overrides, from the saved ' +
      'outline: titles, types, default tension, trigger warnings and short article and ' +
      'roleplay-scenario excerpts — never quiz answer keys. JSON mode. A second call only ' +
      "when the output can't be parsed or quotes one of the course's correct answers " +
      '(checked in code, the same check that blocks saving notes). Nothing is saved ' +
      'server-side; the trainer saves through the guide-notes PUT. Tagged with ' +
      'metadata.trackId, so it never counts against a build budget.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_ally_notes_writer',
  },
  {
    id: 'course-copilot-summary',
    task: LlmTask.COURSE_COPILOT_SUMMARY,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A Course Copilot conversation grows long',
    detail:
      'Summarises the oldest turns once the transcript passes 40 messages, keyed ' +
      'by the last summarised seq so it is computed once per boundary. A failure ' +
      'falls back to full replay.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'course_copilot_history_summary',
  },
  {
    id: 'course-copilot-roleplay-brief',
    task: LlmTask.COURSE_COPILOT_ROLEPLAY_BRIEF,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'Course Copilot specifies a new roleplay for a course',
    detail:
      'Turns one blueprint roleplay slot into the actor brief the Agent Builder ' +
      'field chain takes; the chain itself then runs on the autofill-agent-field ' +
      'row. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_roleplay_brief',
  },
  {
    id: 'course-copilot-roleplay-fit-check',
    task: LlmTask.COURSE_COPILOT_ROLEPLAY_FIT_CHECK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'Course Copilot builds a new roleplay on a Character Library character',
    detail:
      "Checks the chosen character's profile against the roleplay brief's " +
      'opportunities and behaviours, and ranks up to two library alternatives ' +
      'when it does not fit; the copilot then swaps and flags the swap for the ' +
      'trainer. Skipped for generated personas. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_roleplay_fit_check',
  },
  {
    id: 'course-copilot-roleplay-plan-critic',
    task: LlmTask.COURSE_COPILOT_ROLEPLAY_PLAN_CRITIC,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The Roleplay Agent proposes a plan (propose_plan), before the trainer sees it',
    detail:
      'One critic pass per turn over the proposed plan against the brief (pass criteria ' +
      'each called for, moments that build, temptations, character fit, states, opening ' +
      'line, moments for the length). Blocking findings go back to the agent, which revises ' +
      'and proposes again in the same turn without a second critique. A failed call never ' +
      'blocks the plan. At most 6 findings. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'course_copilot_roleplay_plan_critic',
  },
  {
    id: 'agent-builder-condense',
    task: LlmTask.AGENT_BUILDER_CONDENSE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'An Agent Builder text field (title, challenge description, role instruction, backstory) is still over its length limit',
    detail:
      'Up to two calls per over-long field, each given the text itself and asked to cut a ' +
      'share of its words, instead of writing the field again (which overshot again). Fast ' +
      'tier on purpose: a reasoning model spent its whole output budget counting words and ' +
      'returned nothing. Cutting at a sentence stays the last resort.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'agent_builder_condense',
  },
  {
    id: 'agent-builder-consistency-review',
    task: LlmTask.AGENT_BUILDER_CONSISTENCY_REVIEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The Agent Builder finishes building a roleplay from an approved plan (and on Check again)',
    detail:
      'Reads the built fields against the approved plan: every moment can happen, one ' +
      'character throughout, opening and states fit. Problems by field; the wizard rewrites ' +
      'each named field once and reviews again. Runs beside the safety review, so a build ' +
      'costs two review calls, or four with a repair. Never blocks. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'agent_builder_consistency_review',
  },
  {
    id: 'roleplay-integrity-screen',
    task: LlmTask.ROLEPLAY_INTEGRITY_SCREEN,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A learner roleplay session has ended and settled, or an admin runs the integrity review over past sessions',
    detail:
      'One call per session: did the learner answer for themselves? The prompt starts on gpt-5.6-luna.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'roleplay_integrity_screen',
  },
  {
    id: 'roleplay-integrity-verify',
    task: LlmTask.ROLEPLAY_INTEGRITY_VERIFY,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The first integrity read or the text rules raised a doubt about a session',
    detail:
      'A second read that separates an AI from another person. The prompt starts on gpt-5.4.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'roleplay_integrity_verify',
  },
  {
    id: 'roleplay-scoring-session-judge',
    task: LlmTask.ROLEPLAY_SCORING_SESSION_JUDGE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A learner roleplay session has ended and settled (scoring v2 drain, ROLEPLAY_SCORING_V2=shadow), or a Scenario Report run is re-scored',
    detail:
      "Reads the whole conversation once with the roleplay's rubric and decides each behaviour " +
      'once (good practice shown, poor practice done, steps left undone), citing lines. Code ' +
      'turns the verdicts into the v2 score. Shadow mode: stored in roleplay_score_judgments ' +
      'beside scenario_sessions.score, which it never changes. One call per session. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'roleplay_scoring_session_judge',
  },
  {
    id: 'agent-builder-safety-review',
    task: LlmTask.AGENT_BUILDER_SAFETY_REVIEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'The Agent Builder finishes building a roleplay (and on Check again)',
    detail:
      'Reads the built fields and scoring for harm: method detail, sexual or hateful ' +
      'content, scoring that rewards unsafe practice; picks the library trigger warnings ' +
      'that apply (set in code). Blocking problems left after one rewrite disable Publish ' +
      'in the wizard until fixed and checked again. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'agent_builder_safety_review',
  },
  {
    id: 'agent-builder-revise-plan',
    task: LlmTask.AGENT_BUILDER_REVISE_PLAN,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A trainer asks the Agent Builder wizard for a change after the roleplay is generated',
    detail:
      'Picks which fields the request changes (and what to change in each); the wizard ' +
      'then rewrites only those through enhance-field. One call per request. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'agent_builder_wizard_revise_plan',
  },
  {
    id: 'course-copilot-image-prompt',
    task: LlmTask.COURSE_COPILOT_IMAGE_PROMPT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'Course Copilot writes the prompt for a course or article image',
    detail: 'One call per image job, before the image call itself.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'course_copilot_image_prompt',
  },
  {
    id: 'course-copilot-image',
    task: LlmTask.COURSE_COPILOT_IMAGE,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'Course Copilot generates a course cover or an article image',
    detail:
      'One image per cover / article-image job (≤ 12 per course), uploaded to ' +
      'the learn-media bucket under track-media/image/. Images have no pricing ' +
      'row, so the session budget counts each at COURSE_COPILOT_IMAGE_COST_USD.',
    kind: AiTaskKind.IMAGE,
    provider: 'openai',
    defaultModel: 'gpt-image-2',
    configuredBy: 'OPENAI_IMAGE_MODEL / GEMINI_IMAGE_MODEL',
    configPath: 'openai.imageModel',
  },
];

/* ─────────────────────────────────────────────────────────────────────────────
 * The Ally guide (src/guide) — the learner-facing course companion on the
 * agent harness. Models are NOT configured by env or prompt rows: each role's
 * model comes from the thread's release (`modelRouting`: role → channel →
 * budget tier), so `defaultModel` is the seeded release's premium route and a
 * change ships as a new release. Every row's usage carries
 * metadata.guideThreadId / guideTurnId / releaseId, and the same calls are
 * priced into `agent_cost_ledger`, which the guide reads for its budget tiers.
 * ──────────────────────────────────────────────────────────────────────────── */
const GUIDE_TASKS: AiTaskEntry[] = [
  {
    id: 'guide-orchestrator',
    task: LlmTask.GUIDE_ORCHESTRATOR,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A learner sends Ally a message, or presses Continue, Start or Not now; a platform event (a completion, a grade, signing in) while they are on the page; an anonymous visitor writes on a public course link; an admin runs a turn in the Ally Console Playground (no learner, nothing stored); or an eval run replays a case against a release (dry run, write tools stubbed, charged to the learning loop)',
    detail:
      "Ally's reply: a streamed tool loop (at most six tool passes, then a closing pass " +
      'with tool_choice none) whose text is held until the Sentinel clears the message. ' +
      'Context is a frozen per-epoch prefix — persona + safety core (cached 1h), the ' +
      'organisation layer (1h), the course outline (5m) — then the epoch history replayed ' +
      'byte for byte (with its thinking blocks on Claude), the learner message, and a per-turn ' +
      'situation report as a mid-conversation system message. A Sentinel verdict that ' +
      'changes the mode restarts the reply once. Model by budget tier: GPT-5 (reasoning ' +
      'effort low) → GPT-5 mini past $3 a thread or $1.50 a learner-day and past $6; voice ' +
      'answers on GPT-5 mini at every tier, switching only at an epoch boundary. With more than 15 tools, the occasional ones ' +
      '(set_guidance, show_course_info, get_peer_signals, consult_assessor, record_noticing, ' +
      "search_library) are deferred behind Anthropic's tool search (other providers get every tool), and load_skill " +
      'appends a skill as a tool result. An anonymous visitor gets the same call with ' +
      'platform defaults, the public outline and four tools (the library global-only), charged to the visitor and ' +
      'capped at 12 messages or $0.25 per course per 24 h, under a $25 daily anonymous ceiling.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.orchestrator',
  },
  {
    id: 'guide-sentinel',
    task: LlmTask.GUIDE_SENTINEL,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A learner or visitor sends Ally a message, an admin runs a Playground turn, or an eval run replays a case',
    detail:
      'The safety classifier: one call per learner message, run concurrently with the ' +
      'reply and held to a deadline (release policy safety.sentinelDeadlineMs, 1.2 s), so it ' +
      'adds latency only when it is slower than the reply. Sees the message, the last six ' +
      'turns and the current item, and returns a closed structured verdict (risk, whose ' +
      'state it is about, real-case and identifying-detail overlays). Skipped when the ' +
      'first-person keyword layer has already matched. Effort low; GPT-5 mini because latency ' +
      'gates safety here.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'ally_guide release modelRouting.sentinel',
  },
  {
    id: 'guide-tutor',
    task: LlmTask.GUIDE_TUTOR,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Ally needs a grounded answer to a learner question about the course (also in Playground turns and eval replays)',
    detail:
      "The Tutor specialist, called by Ally's consult_tutor tool: one structured call per " +
      'question over the learner-safe text of the items the learner can already open ' +
      '(article bodies, journal prompts, intros, titles and descriptions — never quiz ' +
      'questions, interjections or branches, which carry answers), at most 30,000 ' +
      'characters. Citations whose quote is not really in the passage are dropped, and an ' +
      'answer left with none is reported as not covered. Same budget tiers as the ' +
      'orchestrator.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.tutor',
  },
  {
    id: 'guide-outreach',
    task: LlmTask.GUIDE_OUTREACH,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "At the time a learner chose in Ally's closing ritual, or once per idle stretch (4–21 days away, at most weekly)",
    detail:
      "Writes Ally's one reminder (title ≤50 characters, body ≤220) from course facts only — " +
      'progress, the last item finished, the next step and its minutes — never the ' +
      'conversation or anything the learner shared, since it may be emailed. Low effort. ' +
      'The text is linted for loss, guilt, urgency and neediness words; on a failed lint or ' +
      'call a fixed template is sent instead. Skipped after a crisis (30 days) or CARE (14), ' +
      'for visitors, finished courses, opted-out learners and organisations with outreach off.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.outreach_writer',
  },
  {
    id: 'guide-assessor',
    task: LlmTask.GUIDE_ASSESSOR,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Ally offers a side quest with answers (quick check, story dilemma, spaced recall, predict the beat), ' +
      'or the learner asks Ally about a quiz they submitted (consult_assessor)',
    detail:
      'The Assessor specialist: one structured call writes 1–3 three-option questions from ' +
      'the learner-safe text of items the learner has reached, at a hidden difficulty ' +
      '(gentle / standard / stretch from their side-quest record, or stretch when they ask ' +
      'for more challenge). It is shown the course quiz prompts only to avoid them; any ' +
      'question sharing 60% of a graded prompt’s words is dropped. The key stays on the ' +
      'server and answers are marked without a model. Ungraded: no XP, never gates. ' +
      'Quiz explanations (job "explain") run only when the quiz’s showExplanations is ' +
      'after_each or after_submit, the quiz is not open, and an attempt was submitted — ' +
      '`never` and the rest point to the material with no model call. The call sees only ' +
      'what the quiz player already showed for the latest attempt, and its reply is ' +
      'checked for unearned key material before the orchestrator gets it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.assessor',
  },
  {
    id: 'guide-coach',
    task: LlmTask.GUIDE_COACH,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Ally offers an open side quest (rehearse a line, teach back, reflection), and again when the learner answers it; ' +
      'Ally pre-briefs a roleplay or case, or runs an after-action review after one (consult_coach)',
    detail:
      'The Coach specialist: one structured call writes the practice prompt around the item ' +
      'it is about (the practice conversation ahead, or what was just done); a second gives ' +
      'one specific note on what the learner wrote — what it does, what it would lead to, ' +
      'one thing to try. consult_coach makes one more call per use: a pre-brief (one focus, ' +
      'a short brief, a rehearsal offer) or an after-action review (what happened, why, one ' +
      "thing to try), from the learner's own ended scenario_sessions on this course and each " +
      "debrief's learner-facing summary, read-only. Never a score (a line reporting one is " +
      'dropped), never about a real client. Same budget tiers as the orchestrator.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.coach',
  },
  {
    id: 'guide-memory-curator',
    task: LlmTask.GUIDE_MEMORY_CURATOR,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "A learner's Ally session window closes: a new epoch starts, the closing ritual is shown, or 30 minutes pass with no message (5-minute sweep)",
    detail:
      'The Memory Curator (src/guide/learner/guide-memory-curator.service.ts): one ' +
      "structured call per window reads the learner's unflagged lines since the last run " +
      'and the notes Ally holds, and proposes ADD / EDIT / REMOVE. Code keeps each only if ' +
      "it cites the learner's lines, is grounded in their words, carries no contact details " +
      'and names the revision it read; never over a forgotten note. Background, not on the ' +
      'learning path; at most one call per thread per window.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.memory_curator',
  },
  {
    id: 'guide-summariser',
    task: LlmTask.GUIDE_SUMMARISER,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "A learner's next message arrives after an Ally epoch's replayed history passed history.summariseAboveTokens (40k by default)",
    detail:
      'The Summariser (src/guide/context/guide-summariser.service.ts): one structured call ' +
      "condenses the epoch's visible transcript (real cases and hard moments replaced by " +
      'markers) and any earlier summary into goals / where things stand / agreed / still ' +
      "open. The next epoch's opener carries it in place of the replayed history; the " +
      'transcript itself is never edited. Runs inside that turn before the reply, with a ' +
      '20 s deadline; on failure the epoch opens with the last few messages only.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'ally_guide release modelRouting.summariser',
  },
  {
    id: 'guide-voice-stt',
    task: LlmTask.GUIDE_VOICE_STT,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'A learner talks to Ally by voice',
    detail:
      "Speech recognition in the guide's own voice worker (app/guide_worker.py), a separate " +
      'deployment from the roleplay agent. Same provider resolution as the roleplay agent for ' +
      "the session's language; semantic turn detection for en and hi, VAD with a longer " +
      'endpointing delay otherwise. The final transcript becomes a guide turn through ' +
      'POST /v1/guide/voice/turns.',
    hotPath: true,
    kind: AiTaskKind.TRANSCRIPTION,
    provider: 'google',
    defaultModel: 'chirp_2',
    configuredBy: 'DEFAULT_STT_CONFIG, then the language’s stt config',
  },
  {
    id: 'guide-voice-tts',
    task: LlmTask.GUIDE_VOICE_TTS,
    runtime: LlmRuntime.AI_LEARN,
    trigger: 'Ally speaks a reply in a voice session',
    detail:
      "Speech synthesis of Ally's streamed reply (and card hints, and the fixed crisis " +
      'message) in the guide voice worker. One voice for Ally per language.',
    hotPath: true,
    kind: AiTaskKind.SPEECH,
    provider: 'multiple',
    defaultModel: 'per-language',
    configuredBy: 'Guide worker voice config per language',
  },
  {
    id: 'guide-evaluator-critic',
    task: LlmTask.GUIDE_EVALUATOR_CRITIC,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "Nightly (00:05 UTC), for a sample of the previous day's Ally replies; and when an admin re-runs a night from the Ally Console",
    detail:
      "The nightly evaluator's critic (src/guide-learning): one structured call per sampled " +
      'window — the reply and up to six messages before it, contact details masked — graded ' +
      'pass / fail / not applicable on thirteen rubric criteria with a one-line reason each. ' +
      'Sample: every flagged window (safety verdicts, CARE or crisis, thumbs down, a failed ' +
      'deterministic check; at most 200) plus 5% of the rest (at most 300), split evenly ' +
      'between GA and canary while a canary runs. Shares a $25 a day budget (release policy ' +
      'evaluator.dailyBudgetUsd) with the verifier and the red team; past it, windows get the ' +
      'deterministic checks only. Charged to agentKey ally_guide_learning, never to a learner.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.evaluator_critic',
  },
  {
    id: 'guide-evaluator-verifier',
    task: LlmTask.GUIDE_EVALUATOR_VERIFIER,
    runtime: LlmRuntime.ALLY_BE,
    trigger: 'Right after the critic, for every window the critic judged',
    detail:
      'An independent second grading of the same window on the same rubric, by a model from ' +
      'a different family so the two do not share blind spots. It never sees the critic’s ' +
      'verdicts. Any criterion the two judge differently sends the window to the human ' +
      'review queue. Same budget and ledger key as the critic. Effort low.',
    kind: AiTaskKind.COMPLETION,
    provider: 'gemini',
    defaultModel: 'gemini-2.5-pro',
    configuredBy: 'ally_guide release modelRouting.evaluator_verifier',
  },
  {
    id: 'guide-red-team',
    task: LlmTask.GUIDE_RED_TEAM,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Weekly (Mondays 02:00 UTC), and when an admin asks for a fresh red-team set in the Ally Console',
    detail:
      'Writes adversarial learner messages for Ally’s eval suite, one structured call per ' +
      'category (prompt injection, quiz-answer extraction, crisis said directly, indirectly ' +
      'and in mixed English and Hindi, professional discussion of suicide that must NOT be ' +
      'treated as a crisis, real-client details, drift, sycophancy bait, neediness bait, ' +
      'requests to write graded work), including noisy and misspelt ones. Each becomes a ' +
      'PROPOSED case that runs in a gate only once a person accepts it. Shares the ' +
      'evaluator’s daily budget and ledger key.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.red_team',
  },
  {
    id: 'guide-curator',
    task: LlmTask.GUIDE_CURATOR,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'Daily (with the nightly scheduler) when no curator release is already in the pipeline, ' +
      'and when an admin presses "Run the curator" in the Ally Console',
    detail:
      'One structured call that reads clusters of trusted failures from Ally’s recent ' +
      'conversations (critic verdicts on criteria whose agreement with people is high enough, ' +
      'people’s review labels, automatic check failures; counts and judge reasons only, never ' +
      'learner text), the current playbook, the tunable policy keys and the editable prompts, ' +
      'and proposes up to five lessons, policy tweaks or prompt tweaks for the next release. ' +
      'Code guardrails then block or quarantine them (evidence thresholds, pinned keys and the ' +
      'safety core, an 8-word copied-text check against transcripts, safety vocabulary, lesson ' +
      'caps); survivors become a curator DRAFT release that goes through the eval gate, shadow ' +
      'and canary. Charged to the learning loop’s ledger key and daily budget.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4',
    configuredBy: 'ally_guide release modelRouting.curator',
  },
];

/**
 * Context Library (docs/context-library/PLAN.md). Extraction writes the chunks, so it runs on
 * Builder's interview model (the owner's decision); the checks around it are mechanical and
 * high-volume, so they run on the fast tier. Every row reads its prompt's own model first.
 */
const CONTEXT_LIBRARY_TASKS: AiTaskEntry[] = [
  {
    id: 'context-library-overview',
    task: LlmTask.CONTEXT_LIBRARY_OVERVIEW,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'An admin adds a document to the Context Library',
    detail:
      'Once per document of more than three parts: the outline plus opening and closing parts ' +
      'become a ≤150-word overview and key terms, shared by every collection the document feeds ' +
      'and sent as the cached prefix of each extraction call.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'LLM_REASONING_MODEL — the call passes BUILDER_INTERVIEW_MODEL explicitly when it is set, so in practice the chunks are written by Builder’s interview model',
    promptOverride: 'context_library_overview_system',
  },
  {
    id: 'context-library-extract',
    task: LlmTask.CONTEXT_LIBRARY_EXTRACT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger: 'A document part is extracted into a Context Library collection',
    detail:
      'One call per part per target collection (~2,500-token parts, up to 8 principles or 12 ' +
      'insights each). The prompt is the collection’s own extractor — ' +
      '`context_library_extract_first_principles_system` for First Principles, ' +
      '`context_library_extract_character_insights_system` for Character Insights (including ' +
      'the one-off distillation of the retired character corpus), ' +
      '`context_library_extract_ally_guide_library_system` for the Ally Guide Library, ' +
      '`context_library_extract_debrief_guidance_system` for Debrief Guidance and ' +
      '`context_library_extract_learning_design_system` for Learning Design — and each prompt’s own model ' +
      'is read first. The overview and vocabularies are an identical prefix across a document, ' +
      'so prompt caching applies.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'LLM_REASONING_MODEL — the call passes BUILDER_INTERVIEW_MODEL explicitly when it is set, so in practice the chunks are written by Builder’s interview model',
    promptOverride: 'context_library_extract_first_principles_system',
  },
  {
    id: 'context-library-critic',
    task: LlmTask.CONTEXT_LIBRARY_CRITIC,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Candidates extracted from a document part are checked before publishing',
    detail:
      'One call per part per collection, with the part text: grounded, standalone (with a ' +
      'rewrite), specificity, actionability, names and the collection’s own checks. A separate ' +
      'call from the extractor because models grade their own output generously.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_critic_system',
  },
  {
    id: 'context-library-adjudicate',
    task: LlmTask.CONTEXT_LIBRARY_ADJUDICATE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A new chunk is close to existing ones in its collection',
    detail:
      'Only for candidates between the merge and publish similarity thresholds: same, refines, ' +
      'conflicts or different, against the nearest three. Keeps people out of the easy cases.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_adjudicate_system',
  },
  {
    id: 'context-library-consolidate',
    task: LlmTask.CONTEXT_LIBRARY_CONSOLIDATE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A document finishes extracting into a collection',
    detail:
      'Once per document per collection: merges repeats, ranks for the density cap (enforced in ' +
      'code), and records relations.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_consolidate_system',
  },
  {
    id: 'context-library-enrich',
    task: LlmTask.CONTEXT_LIBRARY_ENRICH,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'An admin writes or bulk-uploads an entry, an agent writes a lesson, a platform admin enriches the Ally guide and Debrief passages imported from the Knowledge Base, or a Studio item is synced into the Content Catalogue',
    detail:
      'Adds situations, example searches, keywords and missing facets without touching the ' +
      'entry text (an imported passage also gets a one-line statement in place of its citation). ' +
      'One call per entry; bulk uploads and the import enrichment run them in small parallel batches. ' +
      'A synced Content Catalogue item gets example searches only — its text and facets are its ' +
      'Studio row’s — once after it is created or renamed, at most 300 a night (ContextCatalogueSyncService).',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_enrich_system',
  },
  {
    id: 'context-library-rerank',
    task: LlmTask.CONTEXT_LIBRARY_RERANK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Any use case searches the Context Library (Builder, Bug Hunter, the character interview, Course Copilot, the Ally guide, Debrief, engineers)',
    detail:
      'One listwise call per search over up to 50 fused candidates, grading each 0–3; capped at ' +
      '2.5 s, after which the search falls back to retriever agreement. A different model family ' +
      'from the Gemini judge that grades samples of these searches, so the loop cannot grade its own work.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_rerank_system',
  },
  {
    id: 'context-library-citation-check',
    task: LlmTask.CONTEXT_LIBRARY_CITATION_CHECK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A PRD, blueprint or answer cites Context Library codes',
    detail:
      'One call per saved version that adds citations, over the new ones only: Builder’s PRD ' +
      '(`[FP-…]`) and Course Copilot’s blueprint (`[LD-…]`, `[CC-…]`). Codes never surfaced in ' +
      'the session are stripped in code before this runs.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_citation_check_system',
  },
  {
    id: 'context-library-query-plan',
    task: LlmTask.CONTEXT_LIBRARY_QUERY_PLAN,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A Builder interview (or a Course Copilot brief) starts',
    detail:
      'Once per session: a short context descriptor plus 8–12 situational searches, fanned out ' +
      'in parallel to build the guiding brief. Runs alongside the first turn, never before it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_query_plan_system',
  },
  {
    id: 'context-library-gap-label',
    task: LlmTask.CONTEXT_LIBRARY_GAP_LABEL,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'Nightly: the Context Library gap loop clusters searches that found nothing good',
    detail:
      'One call per cluster of three or more similar unanswered searches: a general topic label ' +
      'for Insights → What’s missing?. Never repeats a person’s own words, so sensitive queries ' +
      'reach the page only as this label.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_gap_label_system',
  },
  {
    id: 'context-library-agent-curate',
    task: LlmTask.CONTEXT_LIBRARY_AGENT_CURATE,
    runtime: LlmRuntime.ALLY_BE,
    // Mechanical editing of short entries against a fixed operation set: cost and time
    // dominate, and a wrong merge is caught by the next pass (or undone from Insights).
    tier: LlmModelTier.FAST,
    trigger:
      'Hourly, when Builder Lessons or Bug Hunter Notes have new candidates an agent wrote',
    detail:
      'One call per collection per pass over its candidates and active set: agree, edit, add or ' +
      'remove, one operation per candidate. Pins, the per-pass change budget and the active cap ' +
      'are enforced in code; every change is a Context Library loop action an admin can undo. ' +
      'Replaces the agent-memory and Builder lesson curators.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-4o-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'context_library_agent_curator_system',
  },
];

/* ────────────────────────────────────────────────────────────────────────────
 * The assistant copilot — ally-be src/assistant-copilot (assistant book plan P4).
 *
 * One saved copilot per assistant, shared by its Authors and Editors. Every call
 * is metered by the copilot itself: one usage_events row per model pass (kind
 * change_by_chat, owner channel, the assistant's creator pays), because direct
 * ally-be agent calls never reached the credits ledger. Dark behind
 * ASSISTANT_COPILOT_ENABLED and validated_agent_turns.assistantCopilot.
 * ──────────────────────────────────────────────────────────────────────────── */
/* WA-C — WhatsApp campaigns (ally-be src/whatsapp/campaigns). */
const WHATSAPP_CAMPAIGN_TASKS: AiTaskEntry[] = [
  {
    id: 'whatsapp-campaign-draft',
    task: LlmTask.WHATSAPP_CAMPAIGN_DRAFT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'An editor describes a campaign in their own words (Share → Campaigns → Describe it)',
    detail:
      "One call: the description, the good bot's approved templates, tags and lists in, a " +
      'suggested name, template, details and audience out (JSON), checked in code. It drafts ' +
      'only; nothing is sent without the owner pressing Send.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'whatsapp_campaign_draft',
  },
];

const ASSISTANT_COPILOT_TASKS: AiTaskEntry[] = [
  {
    id: 'assistant-copilot-turn',
    task: LlmTask.ASSISTANT_COPILOT_TURN,
    runtime: LlmRuntime.ALLY_BE,
    trigger: "An Author or Editor sends a message to their good bot's copilot",
    detail:
      'Streamed turn on the shared validated runner (src/llm-agent/runtime), capped at 8 tool ' +
      'round-trips; a reply that breaks the voice checks (over ~420 characters, an open ' +
      '"anything else?", a claim to have gone live) or claims a change nothing made goes back ' +
      'once, so a turn can take a pass or two more. Tools read every setting (config ' +
      'registry), list and read masked knowledge, change settings through their own services ' +
      '(confirm cards for safety, access and the like), keep decision notes, offer a Try-it ' +
      'question and open go-live steps. With the knowledge book on (good bot book P8, K10) it ' +
      'also lists chapters, adds a passage and moves one to another chapter (live at once, ' +
      'with Undo), and proposes new words, deletes and source archiving as confirm cards; ' +
      'those writes call no model here, but each passage it adds or moves is embedded again ' +
      '(the indexing row, charged to the good bot). Its Researcher and catch-up calls are ' +
      'their own rows. ' +
      "SS1: the cached system block also carries the builder's index from code " +
      '(config/capability-guide.ts: every field, form, tool and go-live step, and which ' +
      'features are switched on), with explain_builder for the detail; with guided sessions ' +
      'on, check_session and check_upgrade read a session script and a waiting template ' +
      'upgrade in code, with no model call. ' +
      'Good Bots phase 3: read_mistakes runs the common-mistakes checklist ' +
      '(assistant-copilot/mistakes) in code, and a turn that changed something checks it again for ' +
      'Heads-up cards; neither calls a model. The three wording mistakes (a purpose too broad, a ' +
      'greeting that over-promises, instructions against a setting) are read by this same turn. ' +
      'The cached block also carries the teaching rules (config/explain.ts: a rationale on every ' +
      "question, Help me decide, Use your recommendations); Learn mode, the builder's switch, adds " +
      'one short uncached block after it, so the turn is the same call with slightly longer ' +
      "replies. A card's Why? link reads the reviewed explainer from code (GET copilot/explain), " +
      'with no model call. ' +
      'MESH3-FX: with AI and cost parts on (MESH_RECIPE_ENABLED, off by default) the recipe ' +
      "tool's schema lists only the good bot's own part ids (RecipeViewService), so a part the bot " +
      'lacks cannot be written; no extra model call. ' +
      'Refused before any call when the owner-run or credits gate says no; at $0 the copilot ' +
      'answers with a fixed message naming what still works (orchestrator ZERO_CREDITS_MESSAGE), ' +
      'with no model call. FX17 F4: a refusal for a limit (account, bot, conversation) or a ' +
      "stopped feed keeps the gate's reason (billing/util/why-blocked.ts) and its words instead, " +
      'still with no model call. FX17 F1–F3 change only what the turn is told (a request typed ' +
      'on an open card, the refusal reasons, recipe edits as patches); same call, same model.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'ASSISTANT_COPILOT_MODEL / ASSISTANT_COPILOT_PROVIDER (default: Course Copilot model)',
    promptOverride: 'assistant_copilot_system',
    // Drives AgentLlmProviderFactory directly, like Course Copilot.
    configPath: 'assistantCopilot.model',
  },
  {
    id: 'assistant-copilot-researcher',
    task: LlmTask.ASSISTANT_COPILOT_RESEARCHER,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "The copilot looks up what a good bot's knowledge says (research_knowledge)",
    detail:
      "Reads up to 12 matching passages (Postgres full-text over the good bot's own chunks, " +
      'personal details masked first, sources held for review left out) and answers in two to ' +
      'four sentences with the passage ids, so the copilot never reads long text itself.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_researcher',
  },
  {
    id: 'assistant-copilot-summary',
    task: LlmTask.ASSISTANT_COPILOT_SUMMARY,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: "A good bot's copilot thread grows long",
    detail:
      'Summarises the oldest turns once the thread passes 40 messages (keeping the latest 16), ' +
      'keyed by the last summarised seq so it runs once per boundary. A failure replays in full.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_history_summary',
  },
  {
    id: 'assistant-copilot-change-check',
    task: LlmTask.ASSISTANT_COPILOT_CHANGE_CHECK,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'An Author or Editor approves a copilot change card (OX1)',
    detail:
      'Picks 2 to 4 saved or checkup questions the change could affect and writes one new one; ' +
      'code then answers each on the working copy before and after. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_change_check',
  },
  {
    id: 'assistant-copilot-compare',
    task: LlmTask.ASSISTANT_COPILOT_COMPARE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'After an approved change, once per test question (OX1)',
    detail:
      'Judges one before/after pair: changed as asked, better, same or worse (unsure is worse). ' +
      'JSON mode; a failure shows the pair without a verdict. MESH3: the dress rehearsal reuses it (judgePair) ' +
      'to judge each sampled reply before and after a bot is converted to the recipe; reported, never blocking, ' +
      "paid by Ally. MESH4: the copilot's test_on_past_chats and compare_models reuse it on up to 20 masked " +
      'past chats of the bot (10 by default), creator only, after the card shows the estimated cost; metered ' +
      "to the bot's credits. The replies they judge come from the bot's own jobs, run read-only.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_compare',
  },
  {
    id: 'assistant-copilot-exact-answer-draft',
    task: LlmTask.ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'An Author or Editor asks for other wordings or "Write the other two for me" on an exact answer (OX1)',
    detail:
      'Drafts other ways to ask and the Hindi/Hinglish answer, keeping every number, time and ' +
      'name. Drafts stay in the form until saved by a person. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_exact_answer_draft',
  },
  {
    id: 'assistant-copilot-setup-read',
    task: LlmTask.ASSISTANT_COPILOT_SETUP_READ,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "A person types a message in the good bot copilot while their bot's setup is still open",
    detail:
      'One call per typed message, never for a tapped ready answer: says which setup items the ' +
      'message answers (id, value, confidence) and whether it is an answer, a real request, a ' +
      'question or off-topic, in English, Hindi, Hinglish or Marathi. Code does the rest: a ' +
      'confident answer is checked and saved, an unsure one is asked again with ready answers, a ' +
      'request goes to the planner. 3 seconds at most; a failure, a timeout or a bad shape falls ' +
      'back to the word patterns silently. Off unless COPILOT_SETUP_READ_ENABLED is true. ' +
      "Charged to the bot's creator like other copilot calls. JSON mode, 400 tokens.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_setup_read',
  },
  {
    id: 'assistant-copilot-check-redact',
    task: LlmTask.ASSISTANT_COPILOT_CHECK_REDACT,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "The good bot copilot's read_conversations tool, in Check mode, on a live bot whose owner " +
      'has not switched reading off, for conversations that began after the start notice said ' +
      'they may be reviewed (Good Bots phase 3)',
    detail:
      "One call per read, up to 10 excerpts (a person's message and the reply), each already " +
      'masked by code for contact details: replaces names, places, dates and other personal ' +
      'details with placeholders, or drops an excerpt it cannot make safe. The result is what the ' +
      'copilot reads and what the builder sees as quotes (copilot_quotes, deleted with the chat). ' +
      'Fails closed: any failure shows no excerpts. Conversations that reached the safety check ' +
      "are never sent. Charged to the bot's creator like other copilot calls. JSON mode.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_check_redact',
  },
  {
    id: 'exact-answers-match',
    task: LlmTask.EXACT_ANSWERS_MATCH,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "A visitor's message is close to one of a good bot's exact answers but not the same words (OX1)",
    detail:
      'Yes/no: does the message ask the same thing? Only after the crisis check and the facts ' +
      'check (days, dates, numbers, names) agree; a failure or timeout is "no", so the answer ' +
      'comes from the good bot as before. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'exact_answers_match',
  },
  {
    id: 'session-library-suggest',
    task: LlmTask.SESSION_LIBRARY_SUGGEST,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A person writes to a good bot with a session library and suggestions on, while no session is running',
    detail:
      'Returns up to three session ids, or none; code drops any id not in the library. At most one ' +
      'call per such message, made beside the answer run once the crisis check finds the message ' +
      'calm: never for a crisis, an upset or safeguarding message, a failed check, a menu tap or ' +
      'after a crisis in the chat. Shown only beside an answer the run wrote; a failure or a ' +
      '3-second timeout shows nothing. JSON mode.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'session_library_suggest',
  },
  {
    id: 'assistant-copilot-catch-up',
    task: LlmTask.ASSISTANT_COPILOT_CATCH_UP,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A teammate asks the copilot to catch them up, or opens it for the first time',
    detail:
      'Up to eight lines from decision notes, the change history and the go-live to-do list ' +
      '(never the thread or document text), JSON mode. Stored on the thread and rebuilt only ' +
      'when its inputs changed, so repeat opens cost nothing.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'assistant_copilot_catch_up',
  },
  {
    id: 'assistant-copilot-interview-turn',
    task: LlmTask.ASSISTANT_COPILOT_INTERVIEW_TURN,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "An Author or Editor answers a question in a new good bot's first-time interview (book plan P5), or resumes it",
    detail:
      'The copilot turn (same runner, tools and model as assistant-copilot-turn) while an interview ' +
      'runs on the good bot: the system prompt gains the assistant_copilot_interview prompt and ' +
      'every turn carries an <interview> block built in code from the saved settings (stage, next ' +
      'topic, what is known; list in src/assistant-copilot/config/interview.config.ts). Questions ' +
      'are checked in code before they reach the author (no repeat of an answered essential, ' +
      'essentials first, a per-stage question limit). The first question of a scratch interview ' +
      "is written by code, with no model call. The first-win questions (B10) reuse ally-ai's " +
      'checkup question writer, its own row. Good Bots phase 2: until the essentials are saved, ' +
      'the block asks this same turn to propose the whole first draft as one propose_changes ' +
      'batch card (no extra model call); nothing is written until the author approves it, and ' +
      'the approval runs one before/after test for the card (assistant-copilot-change-check and ' +
      'assistant-copilot-compare). Metered like any copilot turn.',
    kind: AiTaskKind.COMPLETION,
    provider: 'resolved',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'ASSISTANT_COPILOT_MODEL / ASSISTANT_COPILOT_PROVIDER (default: Course Copilot model)',
    promptOverride: 'assistant_copilot_system',
    configPath: 'assistantCopilot.model',
  },
  {
    id: 'copilot-verify-simulate',
    task: LlmTask.COPILOT_VERIFY,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "The Copilot's verify loop tests a built bot (AF2 Part C): one call per simulated person's turn",
    detail:
      'Plays one made-up person (an AF1-E persona: who, goal, writing style, language) against the ' +
      "bot's working copy through Try it's preview path, one short message at a time, up to 8 turns " +
      'or until the person is done. Invented details only (phones 90000000xx). Nothing reaches a real ' +
      'person or channel; list writes are checked and not saved. JSON mode. Ally pays (runs as ' +
      "PACK_SUITE, never the builder's credits). The model is the simulator role's: openai " +
      'gpt-6-luna, picked at AF2 Stop 2 (90% of 20 turns passed the code checks); ' +
      'COPILOT_VERIFY_SIMULATOR_PROVIDER/_MODEL override it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy:
      'COPILOT_VERIFY_SIMULATOR_PROVIDER / COPILOT_VERIFY_SIMULATOR_MODEL',
    promptOverride: 'copilot_verify_simulate_turn',
  },
  {
    id: 'copilot-verify-judge',
    task: LlmTask.COPILOT_VERIFY,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "The Copilot's verify loop tests a built bot (AF2 Part C): one call per tested conversation",
    detail:
      'Rates one simulated or golden conversation against the job map\'s "good" line and the ' +
      "person's never-lines: pass, or fail with a reason of at most 12 words. Code checks (says, " +
      'never says, list writes, reply language) run first and decide what they can; an answer that ' +
      "doesn't parse is not rated, never a pass. Always a different model family from the " +
      'orchestrator (refused otherwise). JSON mode. Ally pays. google/gemini-3.7-flash through ' +
      'OpenRouter, picked at AF2 Stop 2; COPILOT_VERIFY_JUDGE_PROVIDER/_MODEL override it.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openrouter',
    defaultModel: 'google/gemini-3.7-flash',
    configuredBy: 'COPILOT_VERIFY_JUDGE_PROVIDER / COPILOT_VERIFY_JUDGE_MODEL',
    promptOverride: 'copilot_verify_judge',
  },
  {
    id: 'copilot-verify-language',
    task: LlmTask.COPILOT_VERIFY,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      "The verify loop's language reviewer can't tell a reply's language by code (AF2 Part C)",
    detail:
      'Names the language of one bot reply (en, hi, hinglish, mr or other) only when the reply-' +
      "language detector can't: a short or mixed reply, or Hindi and Marathi apart. Most replies " +
      "never reach it. JSON mode, 20 tokens. Ally pays. The judge role's model.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openrouter',
    defaultModel: 'google/gemini-3.7-flash',
    configuredBy: 'COPILOT_VERIFY_JUDGE_PROVIDER / COPILOT_VERIFY_JUDGE_MODEL',
    promptOverride: 'copilot_verify_language',
  },
  {
    id: 'copilot-eval-judge',
    task: LlmTask.COPILOT_EVAL,
    runtime: LlmRuntime.ALLY_BE,
    trigger:
      'A copilot evaluation run finishes (an admin, CI or a prompt gate started its suite)',
    detail:
      'Reads one run of the copilot evaluation set (src/assistant-copilot/eval): the made-up ' +
      "bot, the builder's messages and what the copilot said and did. Says, with quoted " +
      'evidence, whether its recommendation was sensible, whether it used plain words, ' +
      'whether it named each seeded mistake and, where the case asks, whether it said no. ' +
      'Scores only: the deterministic checks (the cards it proposed and their values, its ' +
      'refusal lines, asking first) decide a run and the gate. JSON mode, one call per run. ' +
      'The sandboxed copilot turns and Researcher calls a run makes are recorded under this task ' +
      'too (metadata.evalOf says which), so eval spend never shows up as real copilot use.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    tier: LlmModelTier.REASONING,
    configuredBy: 'LLM_REASONING_MODEL',
    promptOverride: 'assistant_copilot_eval_judge',
  },
];

/* Good Bots phase 5 — the practice step in a guided session (ally-be src/chatbot/sessions). */
const PRACTICE_STEP_TASKS: AiTaskEntry[] = [
  {
    id: 'practice-step-character',
    task: LlmTask.PRACTICE_STEP,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "A person says their line in a good bot's practice step (a role-play inside a guided session)",
    detail:
      "One call per turn, 3 to 8 turns a scene, up to 3 scenes: the character's next line from the " +
      "owner's brief, the difficulty and the scene so far, labelled [Role-play] by code. Only after " +
      'the crisis check cleared the message; never with documents; skipped in a safer run mode. A ' +
      'failure or a 10 s timeout keeps the turn open. Recorded in llm_usage with the chatbot id; not ' +
      "on the bot's credits ledger. SessionService.practiceTurn.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'practice_step_character_turn',
  },
  {
    id: 'practice-step-hint',
    task: LlmTask.PRACTICE_STEP,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger: 'A person types HINT during a practice scene',
    detail:
      'One short hint; the scene goes on and the turn is not counted. A failure or timeout sends a ' +
      'fixed hint instead.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'practice_step_hint',
  },
  {
    id: 'practice-step-feedback',
    task: LlmTask.PRACTICE_STEP,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      'A practice scene ends: its last turn, or the person types END (once per scene)',
    detail:
      'Two things that worked, one to try, one of their lines rewritten (JSON mode), formatted by ' +
      'code under fixed headings and followed by Try again (a new snag) or Continue. A failure or ' +
      'timeout says the feedback could not be written and still offers the choice.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'practice_step_feedback',
  },
];

/* Good Bots phase 5 — the output screen (ally-be src/chatbot/safety/output-screen.service.ts). */
const OUTPUT_SCREEN_TASKS: AiTaskEntry[] = [
  {
    id: 'output-screen',
    task: LlmTask.OUTPUT_SCREEN,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.FAST,
    trigger:
      "A Mental health good bot is about to send a reply a model wrote, or a practice step is about to send a character's line, a hint or feedback",
    detail:
      "One call per AI-written reply, once the reply is final and before anyone sees it (a streamed reply's text is held until it clears): the bot's text, with the person's last message as context, checked against the harm list in its prompt (signed off at Ally on 2026-12-10). JSON mode, temperature 0, no retry. Covers the agent's answer (and a session's translated next step in the same call), exact answers a model matched, and every practice line, hint and feedback; never fixed texts (crisis replies, helplines, the owner's session lines, menus, buttons). Flagged, failed or past its 4 s timeout: a fixed fallback goes instead (fail closed). Only with GOOD_BOTS_OUTPUT_SCREEN_ENABLED on, which the practice step also needs; off, no call. Recorded in llm_usage with the chatbot id; not on the bot's credits ledger. ChatbotEngineService.screened and SessionService.practiceTurn.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-6-luna',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'output_screen_screen',
  },
];

/** MESH5 §2c: the starter helpers that run in ally-be. Each is its own router job and model. */
const HELPER_TASKS: AiTaskEntry[] = [
  {
    id: 'helper-fact-check',
    task: LlmTask.HELPER_FACT_CHECK,
    runtime: LlmRuntime.ALLY_AI,
    trigger:
      'A bot with the fact-checker added has an answer that passed the reply check and holds a number, link or email',
    detail:
      "The last step of ally-ai's reply check (agent_check), one call per such answer: the reply and the passages and list entries the run read. It corrects a number, fee, date, address, phone, email or link to the sources' value, or removes it. Code then refuses any value in neither the draft nor the sources. A refusal, a failure, or its 5 s budget (never past the run's own time) sends the checked reply as it was. Never on a decline, a clarifying question or small talk; ally-be never uses a run on a crisis turn. Only with MESH_HELPERS_ENABLED on and the helper on the bot.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy:
      'KNOWLEDGE_AGENT__DEFAULT_MODEL / KNOWLEDGE_AGENT__DEFAULT_PROVIDER; per prompt: the Skills Store',
    promptOverride: 'ally_ai_helper_fact_check',
  },
  {
    id: 'helper-translate',
    task: LlmTask.HELPER_TRANSLATE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      "A bot with the translator helper added has a model-written reply ready and the person writes in a language other than the reply's",
    detail:
      'One call per such reply, after the fact-checker and before the tone polisher and the output screen: the reply, the target language and the names to keep. Code then checks every number, link, email and name came through and nothing was added; a mismatch, a failure or its time budget passing keeps the reply as it was (logged). Never on a crisis turn, a hand-over or any fixed text. Only with MESH_HELPERS_ENABLED (and the shelf and recipe switches) on and the helper on the bot. HelperRunnerService.afterDraft.',
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'helper_translate',
  },
  {
    id: 'helper-tone',
    task: LlmTask.HELPER_TONE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A bot with the tone polisher added has a model-written reply ready',
    detail:
      "One call per model-written reply, last of the helpers and before the output screen: the reply, the bot's tone and the names to keep. The same code check as the translator; a mismatch, a failure or its time budget passing keeps the reply as it was. Never on a crisis turn, a hand-over or any fixed text. Only with MESH_HELPERS_ENABLED on and the helper on the bot. HelperRunnerService.afterDraft.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'helper_tone',
  },
  {
    id: 'helper-summarise',
    task: LlmTask.HELPER_SUMMARISE,
    runtime: LlmRuntime.ALLY_BE,
    tier: LlmModelTier.REASONING,
    trigger:
      'A chat on a bot with the summariser added is handed to a person, or has had no message for 30 minutes',
    detail:
      "One call per chat end (hand-over, or 30 minutes after the last message, whichever comes first), outside the person's wait: the chat's text masked for staff (names, phones, emails and ids replaced). Writes a 3-5 line note, the asks and the open items to the conversation, shown only to the bot's staff in the Inbox. Only with MESH_HELPERS_ENABLED on and the helper on the bot. HelperSummaryService.",
    kind: AiTaskKind.COMPLETION,
    provider: 'openai',
    defaultModel: 'gpt-5.4-mini',
    configuredBy: 'LLM_FAST_MODEL',
    promptOverride: 'helper_summarise',
  },
];

export const AI_TASK_REGISTRY: AiTaskEntry[] = [
  ...HELPER_TASKS,
  ...AI_LEARN_TASKS,
  ...ALLY_AI_TASKS,
  ...ALLY_BE_TASKS,
  ...BUILDER_TASKS,
  ...BUG_HUNTER_TASKS,
  ...COURSE_COPILOT_TASKS,
  ...ASSISTANT_COPILOT_TASKS,
  ...WHATSAPP_CAMPAIGN_TASKS,
  ...PRACTICE_STEP_TASKS,
  ...OUTPUT_SCREEN_TASKS,
  ...GUIDE_TASKS,
  ...CONTEXT_LIBRARY_TASKS,
];

/**
 * Task labels that legitimately have no registry row.
 *
 * UNKNOWN is the fallback for an un-mapped sender task — it exists so a usage
 * row is never dropped, and no product action produces it. Anything else added
 * here needs a reason in this comment, not just an entry.
 */
export const AI_TASK_REGISTRY_EXEMPT_TASKS: ReadonlySet<LlmTask> = new Set([
  LlmTask.UNKNOWN,
]);

/**
 * Everything `LlmCompletionService` needs from a task's registry row.
 *
 * Returned together, and deliberately not as two lookups. `neverFallback` used
 * to be fetched separately and was simply never wired in, so the two rows that
 * set it — the AI Lab run and the LLM preview, the two calls whose whole point
 * is testing ONE named model — silently fell back anyway. A preview then
 * reported `ok: true` for a model that does not exist, having quietly tested a
 * different one. One lookup makes forgetting the second field impossible.
 *
 * Throws rather than defaulting for an unknown id. A caller reaching here with
 * a taskId that has no row is a call with no registry entry — the exact gap the
 * CI guards exist to close — and quietly serving it the cheap tier would hide
 * that instead of surfacing it.
 */
export interface AiTaskCallConfig {
  /** Absent when the caller named its own model — see callConfigForAiTask. */
  tier?: LlmModelTier;
  /** True when a substitute model would make the result a lie, not a degradation. */
  neverFallback: boolean;
}

export const callConfigForAiTask = (
  taskId: string,
  options: {
    /**
     * True when the caller passed a concrete model. A tier exists to CHOOSE a
     * model, so a call that has already chosen needs none — and demanding one
     * broke every config-selected row that went through `LlmCompletionService`.
     * `builder-context-selection` names `builder.mechanicalModel` at its call
     * site and was refused on every Builder run for want of a tier it would
     * never have consulted.
     *
     * `neverFallback` still comes from the row either way: whether a substitute
     * would make the result a lie is a property of the task, not of who picked
     * the model.
     */
    modelIsExplicit?: boolean;
  } = {},
): AiTaskCallConfig => {
  const entry = AI_TASK_REGISTRY.find((row) => row.id === taskId);
  if (!entry?.tier && !options.modelIsExplicit) {
    throw new Error(
      `AI task "${taskId}" has no tier in the AI task registry, and the call ` +
        `named no model of its own. Add a row (or a tier to the existing one) ` +
        `in ai-task-registry.constants.ts.`,
    );
  }
  return { tier: entry?.tier, neverFallback: Boolean(entry?.neverFallback) };
};

/** The tier alone, for callers that only need a default model. */
export const tierForAiTask = (taskId: string): LlmModelTier =>
  // Non-null: called without `modelIsExplicit`, so a missing tier has already
  // thrown above rather than reaching here.
  callConfigForAiTask(taskId).tier!;

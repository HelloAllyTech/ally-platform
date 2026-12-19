from enum import Enum


class LLMTask(str, Enum):
    """Task labels for token-usage analytics. Must match ally-be's LlmTask enum.
    The live agent produces the labels below; other tasks come from ally-ai."""

    AGENT_TURN = "agent_turn"
    # Episodic-memory summarizer (compaction + end-of-session final fold).
    ROLLING_SUMMARY = "rolling_summary"
    # Live supervisor notes: one call per committed learner turn deciding
    # whether to send a coaching hint. Kept separate from AGENT_TURN because it
    # runs at the same frequency on a deliberately cheaper model.
    SUPERVISOR_NOTE = "supervisor_note"
    # Client working memory: one detached call per learner turn deriving the
    # actor's inner state. Same cadence as AGENT_TURN but off the reply path,
    # so it must be separable from turn cost when arguing the feature's worth.
    CLIENT_WORKING_MEMORY = "client_working_memory"
    # Stage Director: the same detached call per learner turn for scenarios on
    # Main Agent Prompt — Stage Director, writing one paragraph of thoughts.
    STAGE_DIRECTOR = "stage_director"
    # Back-channel phrases: one call per session, at session start, generating
    # the listener affirmations played while the learner holds the floor. Kept
    # separate from AGENT_TURN because it is a per-simulation opt-in, so its
    # spend has to be readable on its own.
    BACKCHANNEL_PHRASES = "backchannel_phrases"

    # ---- Latency-masking layer (per-simulation opt-ins, each on its own
    # dedicated or clip instance, so each is separable on the cost dashboard).
    # Predictive interim reply: one fast-model call per long learner turn.
    INTERIM_REPLY = "interim_reply"
    # Dynamic thinking-fillers: seed (session start), exchange (between turns)
    # and in-turn (mid-utterance) generations share one label.
    THINKING_FILLER = "thinking_filler"
    # Clip TTS: the ISOLATED TTS instance that renders filler / back-channel /
    # interim clips. Not the AgentSession's TTS, so LiveKit's metrics hook
    # (agent_tts) never sees it. Recorded per real synthesis; a clip-cache hit
    # costs nothing and records nothing.
    CLIP_TTS = "clip_tts"

    # ---- Per-turn graph calls outside the reply itself.
    # RAG title selection over the scenario knowledge base.
    KNOWLEDGE_RETRIEVAL = "knowledge_retrieval"
    # <llm_response(...)> substitution inside a branching instruction.
    BRANCHING_INSTRUCTION = "branching_instruction"
    # <chat_summary> substitution inside a branching instruction.
    BRANCHING_CHAT_SUMMARY = "branching_chat_summary"
    # Scored behaviour-instruction classification (one call per instruction).
    BEHAVIOUR_DETECTION = "behaviour_detection"
    # Guardrail classification, including the STT coherence guard.
    GUARDRAIL_CHECK = "guardrail_check"
    # Binary-classifier events, batched or single.
    BINARY_CLASSIFIER = "binary_classifier"
    # Helper-paraphrased event evaluation.
    HELPER_PARAPHRASED = "helper_paraphrased"

    # ---- Embeddings (prompt_tokens = input tokens, completion 0).
    # Semantic-similarity events: target sentences once, learner utterances.
    EVENT_EMBEDDING = "event_embedding"
    # Client working memory: backstory pool at setup, one recall query a turn.
    WORKING_MEMORY_EMBEDDING = "working_memory_embedding"

    # ---- After the session.
    # Goal-based actor-quality evaluation of a real session (HTTP request from
    # ally-be; attributed by scenario_session_id, not a room).
    ACTOR_EVALUATION = "actor_evaluation"

    # ---- Studio rehearsal (scenario report): a simulated conversation with no
    # learner, run from an HTTP request. No session exists, so these record
    # under the report id as room (as the rehearsal's graph-node calls already
    # do) with metadata.report_id.
    # The simulated counsellor: one call per rehearsal turn.
    SCENARIO_REPORT_COUNSELOR = "scenario_report_counselor"
    # The LLM judge over the finished rehearsal transcript: one call per report.
    SCENARIO_REPORT_EVALUATION = "scenario_report_evaluation"

    # ---- V2V tester: the simulated learner that joins a real session's room.
    # Recorded against that room and session, under labels of their own so
    # tester spend is never read as the session's delivery cost.
    # The tester's reply: one call per exchange.
    V2V_TESTER_REPLY = "v2v_tester_reply"
    # End-of-run judge counting tester turns that broke the counsellor role.
    V2V_ROLE_FIDELITY_JUDGE = "v2v_role_fidelity_judge"

    # ---- Ally guide voice worker (app/guide_worker.py): speech only — every
    # reply is written by ally-be, so these are its only AI calls. Recorded
    # against the guide- room with metadata.guideThreadId.
    GUIDE_VOICE_STT = "guide_voice_stt"
    GUIDE_VOICE_TTS = "guide_voice_tts"

    # ---- Roleplay Lab (app/core/roleplay_lab, roleplays in app/roleplays, both
    # in the private Lab repository and laid in at build time; app/core/lab_hook.py):
    # code-authored roleplays played from the admin Roleplay Lab tab. Each
    # roleplay has its own cast, so labels are by lane, not by agent; every row
    # carries metadata.roleplayId, and model rows metadata.agent. Recorded
    # against the lab- room, or the case- or practice- room of a test case
    # (ING-028) Claude Code runs, where a practice player's counselor lines are
    # ROLEPLAY_LAB_PRACTICE and the judge's verdicts ROLEPLAY_LAB_JUDGE.
    ROLEPLAY_LAB_TURN = "roleplay_lab_turn"
    ROLEPLAY_LAB_AGENT = "roleplay_lab_agent"
    ROLEPLAY_LAB_STT = "roleplay_lab_stt"
    ROLEPLAY_LAB_TTS = "roleplay_lab_tts"
    ROLEPLAY_LAB_PRACTICE = "roleplay_lab_practice"
    ROLEPLAY_LAB_JUDGE = "roleplay_lab_judge"
    # The realism judge (ING-031): is a character line what a real caller
    # would say? Off any call path: variants, the builder benchmark and its
    # calibration against staff ratings.
    ROLEPLAY_LAB_REALISM = "roleplay_lab_realism"
    # A roleplay's portrait (scripts/make_portrait.py), made once by an
    # engineer from a working copy; no room.
    ROLEPLAY_LAB_PORTRAIT = "roleplay_lab_portrait"

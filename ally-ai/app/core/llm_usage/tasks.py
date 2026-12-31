from enum import Enum
from typing import Any


class LLMTask(str, Enum):
    """Task labels for token-usage analytics. Must match ally-be's LlmTask enum."""

    NUDGE = "nudge"
    SUMMARY = "summary"
    DYNAMIC_SUMMARY = "dynamic_summary"
    # Scribe v2 note harness: the main pass, the per-part map step for long
    # sessions, and the one repair rewrite.
    SCRIBE_NOTE = "scribe_note"
    SCRIBE_NOTE_MAP = "scribe_note_map"
    SCRIBE_NOTE_REPAIR = "scribe_note_repair"
    SCRIBE_NOTE_ROLES = "scribe_note_roles"
    SCENARIO_EVALUATION = "scenario_evaluation"
    # The same debrief call re-run by ally-be to regenerate a session's
    # feedback in another language, on demand, after the original debrief.
    # Separate so a session's second (and third...) debrief reads as what it
    # is rather than inflating the cost of the debrief itself. ally-be picks
    # the label per request via ScenarioEvaluationRequest.usage_task.
    SCENARIO_EVALUATION_LANGUAGE = "scenario_evaluation_language"
    COUNSELOR_ANALYSIS = "counselor_analysis"
    USER_IDENTIFICATION = "user_identification"
    CONTENT_ENHANCE = "content_enhance"
    TAG_POSITIVITY = "tag_positivity"
    DIARIZATION = "diarization"
    EMBEDDING = "embedding"
    DRIFT_JUDGE = "drift_judge"
    # Backfill-only: the same rubric with the response constrained to the
    # added labels. Separate from DRIFT_JUDGE so the saving is measurable
    # rather than asserted.
    DRIFT_JUDGE_LABELS = "drift_judge_labels"
    LANGUAGE_JUDGE = "language_judge"
    # Thinking-filler judge. Deliberately its own label rather than folded into
    # LANGUAGE_JUDGE: it runs on a different cadence over a different slice, so
    # sharing a label would make both lines unreadable. Needs the matching value
    # in ally-be's LlmTask enum, or these rows arrive unlabelled.
    FILLER_JUDGE = "filler_judge"
    FEEDBACK_GROUNDEDNESS_JUDGE = "feedback_groundedness_judge"
    # Debrief-quality judge: one call per debrief, scoring every rubric
    # dimension. Needs the matching value in ally-be's LlmTask enum.
    DEBRIEF_QUALITY_JUDGE = "debrief_quality_judge"
    DEBRIEF_LANGUAGE_JUDGE = "debrief_language_judge"
    # Debrief agent steps, one label per step so each step's cost is visible.
    DEBRIEF_SAFETY_READER = "debrief_safety_reader"
    DEBRIEF_ANALYST = "debrief_analyst"
    DEBRIEF_PROGRESS_READER = "debrief_progress_reader"
    DEBRIEF_WRITER = "debrief_writer"
    DEBRIEF_EVALUATOR = "debrief_evaluator"
    DEBRIEF_REVISER = "debrief_reviser"
    # The orchestrated debrief (spec A5, A9): the planner that picks the
    # analysis agents, and the prompt-only agents it can pick.
    DEBRIEF_PLANNER = "debrief_planner"
    DEBRIEF_PROTOCOL_CHECK = "debrief_protocol_check"
    DEBRIEF_HISTORY_DEEP = "debrief_history_deep"
    DEBRIEF_LANGUAGE_SPECIALIST = "debrief_language_specialist"
    # The PM agent's own analysis; paid from the learning budget, never production.
    DEBRIEF_PM_AGENT = "debrief_improver"
    # The Debrief agent answering a learner's flag on one card (V2_AUTONOMY F1).
    DEBRIEF_FLAG_ANSWER = "debrief_flag_answer"
    # Ask Ally: one row per model pass of a learner's reply (app/core/ask_ally).
    # Ran in ally-be until the move to the LangGraph stack; same label.
    DEBRIEF_REPLY = "debrief_reply"
    # Strategy Agent eval harness (app/core/strategy_eval, chunk 13): the simulated
    # owner and the three judges. Offline runs only; never on a request path. Both
    # start `strategy_agent_`, so ally-be's StrategyAgentBudgetService counts them if
    # a run's usage rows reach its database.
    STRATEGY_AGENT_EVAL_OWNER = "strategy_agent_eval_owner"
    STRATEGY_AGENT_EVAL_JUDGE = "strategy_agent_eval_judge"
    # The Strategy Agent's own model steps on the LangGraph engine (chunk 15 on):
    # the same label as its in-process engine in ally-be, so its budget counts both.
    STRATEGY_AGENT = "strategy_agent"
    # Product Hub chunk 06: the Idea agent's interview (question engine and researcher)
    # and its grading judge on the shared critic. ally-be caps both under product_hub_*.
    PRODUCT_HUB_INTERVIEW = "product_hub_interview"
    PRODUCT_HUB_GRADE_PIECE = "product_hub_grade_piece"
    # Chunk 09: the Strategy fit and PRD interviews on the same graph, labelled apart.
    PRODUCT_HUB_STRATEGY_FIT = "product_hub_strategy_fit"
    PRODUCT_HUB_PRD = "product_hub_prd"
    # Chunk 10c: the Hub agent (front door): answers and allowlisted requests.
    PRODUCT_HUB_AGENT = "product_hub_agent"
    # Chunk 13g: the weekly generator (the Hub Deep Agent and its subagents: grouping
    # embeddings and namer, researchers, drafter, reviewer). Under ally-be's run cap.
    PRODUCT_HUB_GENERATOR = "product_hub_generator"
    # Chunk 13g G2: the PM Agent's LangGraph port in shadow (app/core/product_pm_agent):
    # its lanes, critic and the offline comparison judge. NOT `pm_agent_*`: the
    # TypeScript PM Agent's budget sums `pm_agent` and `pm_agent_%`, and shadow spend
    # must never move it.
    PRODUCT_HUB_PM_AGENT_SHADOW = "product_hub_pm_agent_shadow"
    # RAG-quality judge: one call per retrieval, labelling each returned
    # passage's relevance and the set's sufficiency. Priced separately because
    # its volume tracks retrievals rather than sessions.
    RAG_QUALITY_JUDGE = "rag_quality_judge"
    RECALL_QUALITY_JUDGE = "recall_quality_judge"
    # Analytics Agent: one planning call (question -> SQL) and one narration
    # call (rows -> answer) per question, priced separately because the
    # planner carries the whole schema catalogue and the narrator the rows.
    ANALYTICS_AGENT_PLAN = "analytics_agent_plan"
    ANALYTICS_AGENT_ANSWER = "analytics_agent_answer"
    # WhatsApp Q&A bot. Two labels, not one: answering a question can involve both calls
    # and their cost shapes differ by an order of magnitude — the answer call carries
    # the retrieved passages on the admin-selected model, the translate call is a short
    # mechanical transform on a cheap one. Merged, cost-per-question would be
    # unattributable.
    # Their embeddings are EMBEDDING_SEARCH / EMBEDDING_INDEX below.
    WHATSAPP_RAG_ANSWER = "whatsapp_rag_answer"
    WHATSAPP_QUERY_TRANSLATE = "whatsapp_query_translate"
    WHATSAPP_CRISIS_CLASSIFY = "whatsapp_crisis_classify"
    # MD1: who is at risk, beside the crisis check, on care-team assistants only.
    WHATSAPP_CRISIS_SUBJECT = "whatsapp_crisis_subject"
    # RX1: the risk description (who, what, how sure), with the risk policy on.
    WHATSAPP_CRISIS_DESCRIBE = "whatsapp_crisis_describe"
    # Conversational agent (Agents v2): one call per loop
    # iteration, on the bot's answer model. It reads the turn and writes its own
    # search queries, so these bots make no translate call.
    WHATSAPP_AGENT_STEP = "whatsapp_agent_step"
    # Memory, light (chunk 8a): after the reply, never while someone waits. The
    # check runs only for health packs; the summary once a chat passes 10 messages.
    CHATBOT_MEMORY_CHECK = "chatbot_memory_check"
    # MESH5: the fact-checker helper, the last step of the reply check.
    HELPER_FACT_CHECK = "helper_fact_check"
    # Customer setup spend: the model judge on owner text at Apply.
    APPLY_SAFETY_JUDGE = "apply_safety_judge"
    #: GR1: whether a reply followed one safety rule (Try it, pack release checks).
    RULE_JUDGE = "rule_judge"
    CHATBOT_CONVERSATION_SUMMARY = "chatbot_conversation_summary"
    # Ally Storypot: scene plans for an organisation's own script.
    STORYPOT_PLAN_SCENES = "storypot_plan_scenes"
    # Ally Storypot: fact and safety check before approval; a caption per platform;
    # a script from an idea or template; a storyboard change asked for in the chat.
    STORYPOT_CHECK = "storypot_check"
    STORYPOT_SHARE_CAPTIONS = "storypot_share_captions"
    STORYPOT_WRITE_SCRIPT = "storypot_write_script"
    STORYPOT_CHAT_CHANGE = "storypot_chat_change"
    # Text helpline copilot. Two labels because they differ in volume and shape: the
    # risk classifier runs on every talker message with a tiny output, the turn call
    # runs once per (debounced) talker turn and writes the suggestions. Must have the
    # matching members in ally-be's LlmTask enum, or these rows arrive unlabelled.
    # Onboarding builder (chunk 20a): one label per sub-task, so the cost of setting
    # up an assistant is visible step by step. Extraction runs once per batch of
    # crawled pages and dominates; the others run about once per onboarding.
    ONBOARDING_BUILDER_STEP = "onboarding_builder_step"
    ONBOARDING_EXTRACT_FACTS = "onboarding_extract_facts"
    ONBOARDING_CLASSIFY = "onboarding_classify"
    ONBOARDING_GAPS = "onboarding_gaps"
    ONBOARDING_SETUP_ANSWERS = "onboarding_setup_answers"
    ONBOARDING_ROWS = "onboarding_rows"
    ONBOARDING_PURPOSES = "onboarding_purposes"
    ONBOARDING_DRAFT = "onboarding_draft"
    # The checkup (chunk 20a-2): one judge call per graded question that needs a
    # reading for meaning (the automatic checks decide the rest).
    CHECKUP_JUDGE = "checkup_judge"
    # Change by chat on the assistant home (chunk 20a-2): one call per request.
    ONBOARDING_CHANGE = "onboarding_change"
    # Writes an assistant's checkup questions from its learned details.
    CHECKUP_QUESTIONS = "checkup_questions"
    # MESH1 nightly judge: samples yesterday's Good Bots model calls per job and
    # scores grounded, language/script and safe on the call-log row.
    MODEL_CALL_JUDGE = "model_call_judge"
    HELPLINE_RISK_CLASSIFY = "helpline_risk_classify"
    HELPLINE_COPILOT_TURN = "helpline_copilot_turn"
    # AF1: the builder Copilot's new core (behind MANAGER_ENABLED). Classify runs only
    # when code can't sort a message; plan runs once per action (1-5 per turn).
    COPILOT_GRAPH_CLASSIFY = "copilot_graph_classify"
    COPILOT_GRAPH_PLAN = "copilot_graph_plan"
    COPILOT_GRAPH_RELANGUAGE = "copilot_graph_relanguage"
    # Knowledge embeddings (CR1): the query embedded on each knowledge search, and
    # the passages embedded when a document is indexed. Separate because one runs
    # per reply and the other per upload. Matching members in ally-be's LlmTask.
    EMBEDDING_SEARCH = "embedding_search"
    EMBEDDING_INDEX = "embedding_index"


def resolve_model_name(model: Any) -> str:
    """Best-effort model id from a LangChain chat model (ChatOpenAI etc.)."""
    return (
        getattr(model, "model_name", None) or getattr(model, "model", None) or "unknown"
    )

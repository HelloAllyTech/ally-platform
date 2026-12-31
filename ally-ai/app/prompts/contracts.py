"""Typed contracts for this service's prompts: one model per default .txt.

Each model declares the prompt's code and how it shows up in the Skills
Store (`prompt = PromptInfo(...)`), and its fields are the variables the code
supplies. A field without a default is REQUIRED: the prompt text must contain
it and the code must pass it. Declaring the class is the whole registration:
`PROMPT_CONTRACTS` collects every subclass of `PromptInputs`.

- Sync (scripts/sync_prompts.py) sends each prompt's `contract_payload` and
  details, with `availableVariables` as the bare placeholder names parsed
  from the .txt by regex. The Skills Store refuses a new version that drops a
  required variable (or, for a closed contract, uses one the code doesn't
  supply). `available_variables()` (`{name, required, label?}` per field,
  label from `Field(title=...)`) is not sent by sync; it exists for parity
  with ally-ai-learn's contracts module.
- The resolver logs `[PROMPT_CONTRACT]` at ERROR when the code renders a
  prompt without a required variable.
- The contract tests check every default .txt against its model, and that
  every default has one.

Contracts start OPEN (`extra="allow"`): undeclared variables are accepted.
Close one with `model_config = ConfigDict(extra="forbid")` once its field
list is known to be complete. Bump `contract_version` on a breaking change.
Recipe: ally-be/docs/adding-a-prompt.md (one section per service).
"""

from dataclasses import dataclass
from typing import ClassVar, Mapping, Optional

from pydantic import BaseModel, ConfigDict


@dataclass(frozen=True)
class PromptInfo:
    """A prompt's code and how it shows up in the Skills Store.

    Only `code` is required. Without the rest, sync derives the name,
    description and category from the file's path. Sync writes the
    description and category on every deploy; the name only when the prompt
    is created (a rename in the Skills Store is an admin's to make).
    """

    code: str
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    # Studio wiring for agent prompts (e.g. "main_agent"); most prompts omit it.
    prompt_type: Optional[str] = None
    has_states: Optional[bool] = None


class PromptInputs(BaseModel):
    """Base for every prompt contract."""

    model_config = ConfigDict(extra="allow", protected_namespaces=())

    prompt: ClassVar[PromptInfo]
    contract_version: ClassVar[int] = 1
    # Text the runtime appends after templating, outside the template.
    fragments: ClassVar[list[str]] = []
    # How the code reads the answer: "json" when it parses free text as JSON
    # (CI checks the default produces parseable JSON); "structured" when the
    # provider enforces it (with_structured_output, response_format).
    output_format: ClassVar[Optional[str]] = None


class AnalysisCounselorAnalysisInputs(PromptInputs):
    """`analysis/counselor_analysis.txt`."""

    prompt = PromptInfo(
        code="ally_ai_analysis_counselor_analysis",
        name="Counselor Analysis",
        description="Analyzes counselor's performance and clinical competencies.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    message: str


class AnalyticsAnswerInputs(PromptInputs):
    """`analytics/answer.txt`."""

    prompt = PromptInfo(
        code="ally_ai_analytics_answer",
        name="Analytics Agent Answer",
        description=(
            "Turns the rows an Analytics Agent query returned into the answer a "
            "platform administrator reads: the number first, caveats that hold for "
            "this result, a chart choice and suggested follow-up questions."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    # Earlier turns of the conversation, built in code; empty on a first question.
    history_block: Optional[str] = None
    question: str
    # The result: columns, rows returned (with a truncation note when the rows
    # are a sample) and the rows as CSV, or "(no rows)". Built in code.
    result_block: str
    sql: str


class AnalyticsPlannerInputs(PromptInputs):
    """`analytics/planner.txt`."""

    prompt = PromptInfo(
        code="ally_ai_analytics_planner",
        name="Analytics Agent Planner",
        description=(
            "Translates an administrator's analytics question into one read-only "
            "PostgreSQL query over the schema catalogue ally-be allows, or asks a "
            "clarifying question, or refuses when the data is not there."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    # Earlier turns (question, SQL, answer), built in code; empty on a first
    # question.
    history_block: Optional[str] = None
    question: str
    row_limit: int
    schema_catalog: str
    today: str


class AudioDiarizationInputs(PromptInputs):
    """`audio/diarization.txt`."""

    prompt = PromptInfo(
        code="ally_ai_audio_diarization",
        name="Diarization",
        description="Identifies distinct speakers in audio transcriptions.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    transcription: str


class AudioGeminiTranscriptionInputs(PromptInputs):
    """`audio/gemini_transcription.txt`."""

    prompt = PromptInfo(
        code="ally_ai_audio_gemini_transcription",
        name="Gemini Transcription",
        description=(
            "Instructs Gemini to transcribe one segment of a recorded counselling "
            "call verbatim, in the languages spoken, as timestamped utterances for "
            "the diarization step."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"


class HelplineCopilotNudgeRequestedInputs(PromptInputs):
    """`helpline/copilot_nudge_requested.txt`."""

    prompt = PromptInfo(
        code="ally_ai_helpline_copilot_nudge_requested",
        name="Helpline Copilot Nudge Instruction",
        description=(
            "The sentence inserted into the Helpline Copilot Turn prompt (as "
            "{nudge_instruction}) when the listener's coaching nudge is due: what a "
            "good nudge is and what it must never suggest."
        ),
    )


class HelplineCopilotRiskFlaggedInputs(PromptInputs):
    """`helpline/copilot_risk_flagged.txt`."""

    prompt = PromptInfo(
        code="ally_ai_helpline_copilot_risk_flagged",
        name="Helpline Copilot Risk-Flagged Instruction",
        description=(
            "The sentence inserted into the Helpline Copilot Turn prompt (as "
            "{risk_instruction}) when the platform's risk screen has flagged the "
            "conversation: the first suggestion must ask directly about safety."
        ),
    )

    # ", about someone else the talker knows" when the risk is to another person.
    about: Optional[str] = None
    # The flagged level: "elevated" or "high".
    level: str


class HelplineCopilotTurnInputs(PromptInputs):
    """`helpline/copilot_turn.txt`."""

    prompt = PromptInfo(
        code="ally_ai_helpline_copilot_turn",
        name="Helpline Copilot Turn",
        description=(
            "Drafts two or three tentative, validating reply options for the helpline "
            "listener to edit after each talker message, tags each with a helping "
            "skill, names the conversation stage, and optionally gives the listener one"
            " coaching nudge. Staff-only: the listener decides what is sent."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    conversation: str
    nudge_instruction: str
    risk_instruction: str
    rolling_summary: Optional[str] = None
    talker_language: Optional[str] = None


class HelplineRiskClassifyInputs(PromptInputs):
    """`helpline/risk_classify.txt`."""

    prompt = PromptInfo(
        code="ally_ai_helpline_risk_classify",
        name="Helpline Risk Classifier",
        description=(
            "Reads each message a person sends on the text helpline and decides whether"
            " it signals risk of suicide, self-harm or serious harm (to them, from "
            "others, or to someone they describe), so the listener and supervisors are "
            "alerted. Written for a person in distress, not a worker; biased towards "
            "false positives on purpose."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    language_name: Optional[str] = None
    message: str
    recent: Optional[str] = None


class StorypotPlanScenesInputs(PromptInputs):
    """`storypot/plan_scenes.txt`."""

    prompt = PromptInfo(
        code="ally_ai_storypot_plan_scenes",
        name="Storypot Scene Planner",
        description=(
            "Ally Storypot. Takes a script an organisation wrote itself and proposes "
            "how each scene of its short animated video looks, plus at most three "
            "optional rewordings. The script's words stay exactly as written; "
            "everything shown on screen must come from the script."
        ),
        category="Storypot",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    language_name: str
    style_name: str
    tone: str
    sentences: str
    last_sentence: str
    rules: str
    images: str
    max_scenes: str


class StorypotCheckInputs(PromptInputs):
    """`storypot/check.txt`."""

    prompt = PromptInfo(
        code="ally_ai_storypot_check",
        name="Storypot Fact and Safety Check",
        description=(
            "Ally Storypot. Reads everything a video says and shows before it is "
            "approved, and reports the claims a person must confirm and anything "
            "unsafe. It only reports: a person confirms, and code decides what blocks."
        ),
        category="Storypot",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    lines: str
    last_line: str
    facts: str
    rules: str
    strict_topics: str


class StorypotShareCaptionsInputs(PromptInputs):
    """`storypot/share_captions.txt`."""

    prompt = PromptInfo(
        code="ally_ai_storypot_share_captions",
        name="Storypot Share Captions",
        description=(
            "Ally Storypot. Suggests a caption for each social platform an approved "
            "video will be shared on, saying only what the video says. A person "
            "edits and confirms every caption before anything is posted."
        ),
        category="Storypot",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    language_name: str
    title: str
    script: str
    tone: str
    rules: str
    platforms: str


class StorypotWriteScriptInputs(PromptInputs):
    """`storypot/write_script.txt`."""

    prompt = PromptInfo(
        code="ally_ai_storypot_write_script",
        name="Storypot Script Writer",
        description=(
            "Ally Storypot. Writes a 15 to 40 second script and its scenes from an "
            "organisation's one-sentence idea or a template, using only the "
            "organisation's own facts, or asks up to three questions when something "
            "is missing. Every fact points at the ingredient it came from."
        ),
        category="Storypot",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    kind_line: str
    language_name: str
    style_name: str
    brief: str
    answers: str
    tone: str
    facts: str
    rules: str
    images: str
    max_scenes: str


class StorypotChatChangeInputs(PromptInputs):
    """`storypot/chat_change.txt`."""

    prompt = PromptInfo(
        code="ally_ai_storypot_chat_change",
        name="Storypot Chat Changes",
        description=(
            "Ally Storypot. Turns a person's chat request about their video into a "
            "small list of scene changes. It proposes only: the person sees what "
            "would change and decides, and every change can be undone."
        ),
        category="Storypot",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    language_name: str
    scenes: str
    scene_count: str
    request: str
    words_rule: str
    images: str
    max_scenes: str


class KnowledgeCrisisClassifyInputs(PromptInputs):
    """`knowledge/crisis_classify.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_crisis_classify",
        name="WhatsApp Crisis Classifier",
        description=(
            "Decides whether an inbound WhatsApp message is about a crisis happening "
            "now, so the bot points to a supervisor or crisis line instead of answering"
            " a reference question. Biased towards false positives on purpose. Also "
            "flags a possible risk (possible_risk: hopelessness, feeling a burden, "
            "giving things away) on an upset or ordinary message, so a good bot set to "
            "ask first can ask the person directly."
        ),
    )

    # The answer is `CrisisVerdict` (app/core/knowledge_agent/schemas.py). Good Bots
    # phase 5 added `possible_risk`, additive: the code reads it only from a text that
    # names it (`crisis_prompt_asks_possible_risk`), so a live version from before it
    # keeps today's answers.
    output_format: ClassVar[Optional[str]] = "structured"

    message: str
    # The sender's earlier messages, rendered. Optional so a text that uses only
    # `{message}` still validates.
    history: str = ""


class KnowledgeCrisisDescribeInputs(PromptInputs):
    """`knowledge/crisis_describe.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_crisis_describe",
        name="Risk description (safety check)",
        description=(
            "RX1: describes a message for the safety check: whose safety is in "
            "question (self, someone else, a child), what is happening (self-harm, "
            "violence, a medical emergency, harassment, anger at the service, "
            "distress, everyday), how sure (said directly, or which signs), and "
            "whether it takes back or adds to an earlier disclosure. It never "
            "decides the reply: ally-be's policy table does. Used only while "
            "ASSISTANT_RISK_POLICY_V2_ENABLED is on. Any change must pass the "
            "held-out risk set, three runs (risk-set-heldout.yml)."
        ),
    )

    # The answer is `RiskDescription` (app/core/knowledge_agent/schemas.py).
    output_format: ClassVar[Optional[str]] = "structured"

    message: str
    history: str = ""
    # ally-be's plain description of what the assistant last sent (the risk state).
    last_reply: str = ""


class KnowledgeCrisisSubjectInputs(PromptInputs):
    """`knowledge/crisis_subject.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_crisis_subject",
        name="Crisis Subject (care team)",
        description=(
            "MD1: on a care-team good bot, says whether a message the crisis check "
            "flags is about the staff member themselves, someone else they describe "
            "(a client), or unclear. Anything but 'other' keeps the normal crisis "
            "reply."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    message: str
    history: str = ""


class KnowledgeTranslateQueryInputs(PromptInputs):
    """`knowledge/translate_query.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_translate_query",
        name="WhatsApp Knowledge Query Translation",
        description=(
            "Detects the language of an inbound WhatsApp question and restates it in "
            "English for embedding, so a non-English question retrieves against the "
            "English corpus."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    question: str


class KnowledgeWhatsappAnswerInputs(PromptInputs):
    """`knowledge/whatsapp_answer.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_whatsapp_answer",
        name="WhatsApp Knowledge Answer",
        description=(
            "Answers a mental healthcare worker's WhatsApp question using only the "
            "retrieved corpus passages, in the worker's own language, or declines when "
            "the corpus does not cover it."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    history: Optional[str] = None
    max_chars: Optional[str] = None
    passages: str
    question: str


class KnowledgeAnswerGeneralInputs(PromptInputs):
    """`knowledge/answer_general.txt`."""

    prompt = PromptInfo(
        code="ally_ai_knowledge_answer_general",
        name="Chatbot Answer (documents + general knowledge)",
        description=(
            "Answers a chatbot question from the bot's documents first and, when "
            "they do not cover it, from general knowledge, saying so. Used only by "
            "bots set to 'Documents + general knowledge'."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    history: Optional[str] = None
    max_chars: Optional[str] = None
    passages: str
    question: str


class AgentSystemInputs(PromptInputs):
    """`agent/system.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_system",
        name="Chatbot Agent: Instructions",
        description=(
            "For chatbots in Agent mode: the agent's rules (safety, grounding, what "
            "needs no source), how it searches and declines, how it should sound, "
            "what it covers, the conversation, the passages and its tools. Each call "
            "reads the turn and returns either a tool call or the reply. The "
            "chatbot's persona is prepended in code."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    answer_scope: Optional[str] = None
    #: Where the chat is (chunk 6b): "over WhatsApp", "on the website" or "in this
    #: chat". Supplied by the code before the text uses it.
    channel: Optional[str] = None
    decline_text: Optional[str] = None
    feedback: Optional[str] = None
    history: Optional[str] = None
    knowledge_topics: Optional[str] = None
    max_chars: Optional[str] = None
    message: str
    passages: str
    searches: Optional[str] = None
    #: S-57: today where the business is ("Saturday 14 Nov 2026, 11:58
    #: (Asia/Kolkata, UTC+05:30)"), on every run. Supplied by the code before
    #: the text uses it.
    today: Optional[str] = None
    tool_budget: Optional[str] = None
    tools: Optional[str] = None


class NotesContentEnhanceInputs(PromptInputs):
    """`notes/content_enhance.txt`."""

    prompt = PromptInfo(
        code="ally_ai_notes_content_enhance",
        name="Content Enhancement",
        description="Enhances the provided summary or content.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    content: str


class NudgeNudgeInputs(PromptInputs):
    """`nudge/nudge.txt`."""

    prompt = PromptInfo(
        code="ally_ai_nudge_nudge",
        name="Generate Nudge",
        description="Generates a nudge to guide the counselor during the session.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    chat_history: str
    conversation: Optional[str] = None
    suggestion: Optional[str] = None


class ScenarioScenarioEvaluationInputs(PromptInputs):
    """`scenario/scenario_evaluation.txt`."""

    prompt = PromptInfo(
        code="ally_ai_scenario_scenario_evaluation",
        name="Scenario Evaluation",
        description="Evaluates the scenario performance.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    SCENARIO_BEHAVIOUR_GUIDANCE: Optional[str] = None
    SKILL_COVERAGE_DESCRIPTIONS: Optional[str] = None
    SUPERVISOR_NOTE_SECTION: Optional[str] = None
    chat_history: str


class ScenarioScenarioEvaluationWithMemoryInputs(PromptInputs):
    """`scenario/scenario_evaluation_with_memory.txt`."""

    prompt = PromptInfo(
        code="ally_ai_scenario_scenario_evaluation_with_memory",
        name="Scenario Evaluation with Memory",
        description="Evaluates scenario performance while considering session memory.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    SCENARIO_BEHAVIOUR_GUIDANCE: Optional[str] = None
    SKILL_COVERAGE_DESCRIPTIONS: Optional[str] = None
    SUPERVISOR_NOTE_SECTION: Optional[str] = None
    chat_history: str
    custom_prompt_section: Optional[str] = None
    previous_summary: Optional[str] = None


class SharedScenarioBehavioursInputs(PromptInputs):
    """`shared/scenario_behaviours.txt`."""

    prompt = PromptInfo(code="ally_ai_shared_scenario_behaviours")

    HELPFUL_BEHAVIOURS_LIST: Optional[str] = None
    UNHELPFUL_BEHAVIOURS_LIST: Optional[str] = None


class SharedSkillCoverageInputs(PromptInputs):
    """`shared/skill_coverage.txt`."""

    prompt = PromptInfo(
        code="ally_ai_shared_skill_coverage",
        name="Skill Coverage",
        description=(
            "Calculates the coverage of specific skills demonstrated in the "
            "conversation."
        ),
    )


class SharedSupervisorNoteInputs(PromptInputs):

    prompt = PromptInfo(code="ally_ai_shared_supervisor_note")

    LEARNER_NAME: Optional[str] = None
    LIVE_NOTES: Optional[str] = None
    SUPERVISOR_MEMORY: Optional[str] = None
    WORKER_TYPE_GUIDANCE: Optional[str] = None


class SharedSupervisorNoteRepairInputs(PromptInputs):
    """`shared/supervisor_note_repair.txt`."""

    prompt = PromptInfo(code="ally_ai_shared_supervisor_note_repair")

    output_format: ClassVar[Optional[str]] = "structured"

    MISSING_SECTIONS: str
    NOTE: str


class SharedWorkerTypeEarlyProfessionalInputs(PromptInputs):
    """`shared/worker_type_early_professional.txt`."""

    prompt = PromptInfo(code="ally_ai_shared_worker_type_early_professional")


class SharedWorkerTypeExperiencedProfessionalInputs(PromptInputs):
    """`shared/worker_type_experienced_professional.txt`."""

    prompt = PromptInfo(code="ally_ai_shared_worker_type_experienced_professional")


class SharedWorkerTypeLayInputs(PromptInputs):

    prompt = PromptInfo(code="ally_ai_shared_worker_type_lay")


class ScribeNoteGenerateInputs(PromptInputs):
    """`scribe_note/generate.txt` — Scribe v2 note harness, the main pass."""

    prompt = PromptInfo(
        code="ally_ai_scribe_note_generate",
        name="Scribe note (v2)",
        description=(
            "Writes a session note from the transcript: a time-ordered narrative "
            "and the tenant's AI fields, each citing the turns it rests on."
        ),
        category="Scribe",
    )
    output_format: ClassVar[Optional[str]] = "structured"

    mode: str
    note_spec: str
    budget: str
    transcript: str
    context: Optional[str] = None
    note_language: Optional[str] = None


class ScribeNoteMapSegmentInputs(PromptInputs):
    """`scribe_note/map_segment.txt` — timeline notes for one part of a long
    session."""

    prompt = PromptInfo(
        code="ally_ai_scribe_note_map_segment",
        name="Scribe note (v2): one part of a long session",
        description=(
            "Turns one part of a long transcript into time-ordered notes and field "
            "evidence, which the main pass then writes the note from."
        ),
        category="Scribe",
    )
    output_format: ClassVar[Optional[str]] = "structured"

    mode: str
    segment: str
    note_spec: str
    transcript: str
    budget: Optional[str] = None
    context: Optional[str] = None
    note_language: Optional[str] = None


class ScribeNoteSpeakerRolesInputs(PromptInputs):
    """`scribe_note/speaker_roles.txt` — who spoke each canonical segment."""

    prompt = PromptInfo(
        code="ally_ai_scribe_note_speaker_roles",
        name="Scribe note (v2): speaker roles",
        description=(
            "Labels each numbered transcript segment COUNSELOR or CLIENT, by id. "
            "Never rewrites the transcript."
        ),
        category="Scribe",
    )
    output_format: ClassVar[Optional[str]] = "structured"

    segments: str
    context: Optional[str] = None


class ScribeNoteRepairInputs(PromptInputs):
    """`scribe_note/repair.txt` — one rewrite when the draft falls short."""

    prompt = PromptInfo(
        code="ally_ai_scribe_note_repair",
        name="Scribe note (v2): repair",
        description=(
            "Rewrites a note draft that missed events from the transcript, keeping "
            "time order and evidence."
        ),
        category="Scribe",
    )
    output_format: ClassVar[Optional[str]] = "structured"

    mode: str
    problem: str
    draft: str
    note_spec: str
    budget: str
    transcript: str
    context: Optional[str] = None
    note_language: Optional[str] = None


class SummaryCondenseChunkInputs(PromptInputs):
    """`summary/condense_chunk.txt`."""

    prompt = PromptInfo(
        code="ally_ai_summary_condense_chunk",
        name="Summary Transcript Condense",
        description=(
            "Condenses one part of a long session transcript into plain text before "
            "the session summary runs, so a long session fits the summary prompt."
        ),
    )

    chunk: str
    part_count: Optional[int] = None
    part_number: Optional[int] = None


class SummaryDictationSummaryInputs(PromptInputs):
    """`summary/dictation_summary.txt`."""

    prompt = PromptInfo(
        code="ally_ai_summary_dictation_summary",
        name="Dictation Session Summary",
        description=(
            "Generates a session summary for dictation mode (same structure as scribe "
            "for now)."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    chat_history: str


class SummaryDynamicSummaryInputs(PromptInputs):
    """`summary/dynamic_summary.txt`."""

    prompt = PromptInfo(
        code="ally_ai_summary_dynamic_summary",
        name="Dynamic Summary",
        description="Generates a summary based on specific dynamic keys.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    chat_history: str
    key_descriptions: str


class SummarySummaryInputs(PromptInputs):
    """`summary/summary.txt`."""

    prompt = PromptInfo(
        code="ally_ai_summary_summary",
        name="Session Summary",
        description="Generates a standard session summary.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    chat_history: str


class TagsPositivityRatingInputs(PromptInputs):
    """`tags/positivity_rating.txt`."""

    prompt = PromptInfo(
        code="ally_ai_tags_positivity_rating",
        name="Positivity Rating",
        description="Rates the positivity of tags or statements.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    tags: str


class UserIdentifyUserInputs(PromptInputs):
    """`user/identify_user.txt`."""

    prompt = PromptInfo(
        code="ally_ai_user_identify_user",
        name="Identify User",
        description="Identifies the speaker/user from the conversation context.",
    )

    output_format: ClassVar[Optional[str]] = "structured"

    conversations: str


class DebriefPmBuilderAnswersSystemInputs(PromptInputs):
    """`debrief/pm_builder_answers_system.txt`."""

    prompt = PromptInfo(
        code="ally_ai_debrief_pm_builder_answers_system",
        name="Debrief PM agent: answering Builder",
        description=(
            "Instructions for the Debrief PM agent when it answers Builder's interview "
            "questions on an idea handed to Builder (R2-20). It answers only from its "
            "own brief, says it can't answer rather than guessing (a person answers "
            "those), and never quotes anyone. The brief and question go in the user "
            "message; the answer is structured."
        ),
    )
    model_config = ConfigDict(extra="forbid", protected_namespaces=())
    output_format: ClassVar[Optional[str]] = "structured"


class DebriefPmConversationSystemInputs(PromptInputs):
    """`debrief/pm_conversation_system.txt`."""

    prompt = PromptInfo(
        code="ally_ai_debrief_pm_conversation_system",
        name="Debrief PM agent: the console conversation",
        description=(
            "Instructions for the Debrief PM agent when a person talks to it in the "
            "Debrief console (V2_AUTONOMY C1-C3): answer in plain words with "
            "evidence, act through its tools, state the plan and wait for an explicit "
            "yes before approving or turning down a change (the turn pauses), and "
            "note what people tell it in its memory. The person's message and its "
            "context go in the messages; the thread is a checkpoint thread."
        ),
    )
    model_config = ConfigDict(extra="forbid", protected_namespaces=())


class DebriefFlagAnswerSystemInputs(PromptInputs):
    """`debrief/flag_answer_system.txt`."""

    prompt = PromptInfo(
        code="ally_ai_debrief_flag_answer_system",
        name="Debrief agent: answering a learner's flag",
        description=(
            "Instructions for the Debrief agent when a learner flags a card as not "
            "right (V2_AUTONOMY F1): re-read the roleplay, keep, correct or remove "
            "the card (never remove the important moment), and reply to the learner "
            "in the debrief's language. The transcript and card go in the user "
            "message; the answer is structured."
        ),
    )
    model_config = ConfigDict(extra="forbid", protected_namespaces=())
    output_format: ClassVar[Optional[str]] = "structured"


class BuilderChangeInputs(PromptInputs):
    """`builder/change.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_change",
        name="Good bot home: Change by Chat",
        description=(
            'Turns an owner\'s request ("make it more formal", "don\'t discuss '
            "prices\") into a proposed change to their good bot's settings (chunk "
            "20a-2). Code builds the before and after; ally-be applies it only when "
            "the owner confirms. Safety can't be weakened: the model refuses, and code "
            "never lets a change reach the safety pack."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    current: str
    safety: str
    request: str


class CheckupJudgeInputs(PromptInputs):
    """`checkup/judge.txt`."""

    prompt = PromptInfo(
        code="ally_ai_checkup_judge",
        name="Checkup: Judge a Reply",
        description=(
            "Checks one good bot reply for meaning in a checkup (chunk 20a-2): the "
            "expected facts, what it must not say, and anything made up. Automatic "
            "checks decide the rest; this judge can fail a case, never pass one."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    question: str
    history: str
    expected: str
    facts: str
    must_not: str
    also_ok: str
    sources: str
    reply: str


class AgentPurposeAnswerInputs(PromptInputs):
    """`agent/purpose_answer.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_answer",
        name="Chatbot Agent: Purpose, Answer Questions",
        description=(
            'How a good bot whose owner chose "Answer questions" uses what it '
            "knows (chunk 20a-2). Placed after the owner's instructions and before "
            "the safety rules, so safety wins."
        ),
    )


class AgentPurposeEnquiriesInputs(PromptInputs):
    """`agent/purpose_enquiries.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_enquiries",
        name="Chatbot Agent: Purpose, Bring in Customers",
        description=(
            'How a good bot whose owner chose "Bring in customers" recommends '
            "what fits and offers to pass details on (chunk 20a-2). Placed after the "
            "owner's instructions and before the safety rules."
        ),
    )


class AgentListsInputs(PromptInputs):
    """`agent/lists.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_lists",
        name="Chatbot Agent: Lists",
        description=(
            "How the good bot uses the business's lists through its find_, create_ "
            "and update_ tools: look before claiming, book only once confirmed, cite "
            "what the tools return (chunk 6). Since chunk 6b it also holds the "
            "booking rules every purpose that can book follows (book once confirmed, "
            "a name asked once, an optional detail asked once, the team confirms "
            "only when entries start as requested) and saving a lead once its "
            "details are given. Only for a run with list tools; placed after the "
            "purpose section."
        ),
    )

    #: Today's date and time where the business is, from ally-be.
    today: str


class AgentPurposeEnquiriesCanBookInputs(PromptInputs):
    """`agent/purpose_enquiries_can_book.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_enquiries_can_book",
        name="Chatbot Agent: Purpose, Bring in Customers (can book)",
        description=(
            'The "Bring in customers" purpose for a good bot that can book: it books '
            "under the lists rules and passes on what the lists can't do only when "
            "a tool can (chunk 8a; since chunk 6b the booking rules themselves are "
            "in the lists section). Chosen in code when the run offers a create_ "
            "tool; otherwise the plain section is used."
        ),
    )

    #: Where the chat is: "WhatsApp" or "the website".
    channel: str
    #: Q4 G2: the WhatsApp-only phone rule on WhatsApp, empty elsewhere.
    phone_rule: str = ""


class AgentPurposeAnswerTakesDetailsInputs(PromptInputs):
    """`agent/purpose_answer_takes_details.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_answer_takes_details",
        name="Chatbot Agent: Purpose, Answer Questions (takes details)",
        description=(
            'The "Answer questions" purpose for a good bot that can save a '
            "person's details for the team (a create_ tool on a list with a person "
            "or phone field: Leads, Callback requests). When it can't answer, it "
            "offers once to take their details, and saves them once given (chunk "
            "6b). Chosen in code only then; otherwise the plain section is used, "
            "byte for byte."
        ),
    )

    #: Where the chat is: "WhatsApp" or "the website".
    channel: str
    #: Q4 G2: the WhatsApp-only phone rule on WhatsApp, empty elsewhere.
    phone_rule: str = ""


class AgentMemoryInputs(PromptInputs):
    """`agent/memory.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_memory",
        name="Chatbot Agent: Memory",
        description=(
            "What the good bot knows about the person from earlier chats, and how it "
            "uses and keeps those lines with `remember` (chunk 8a). Only when the "
            "bot's memory is on; placed after the lists section and before the safety "
            "rules."
        ),
    )

    #: The person's memory lines, rendered by ally-be ("m1 (12 Nov): ...").
    lines: str
    #: The bot's never-store list, one per line.
    never_store: str


class AgentUpsetInputs(PromptInputs):
    """`agent/upset.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_upset",
        name="Chatbot Agent: Upset",
        description=(
            "When the crisis check finds the person upset but not at risk (Q3-fast "
            "Part 1): the reply opens warmly and answers normally, with no crisis "
            "template. Placed after memory, before the safety rules."
        ),
    )


class AgentUpsetSupportInputs(PromptInputs):
    """`agent/upset_support.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_upset_support",
        name="Chatbot Agent: Upset, support line",
        description=(
            "Added after the upset section on health and mental-health good bots "
            "only (Q3-fast Part 1): one gentle line naming the business's support "
            "and its helpline."
        ),
    )

    #: The assistant's name, as the person sees it.
    organisation: str
    #: The business's helplines; on a mental-health assistant with none, Tele-MANAS.
    helplines: str
    #: " any time" when the number is marked 24x7, otherwise empty (stop 1).
    any_time: str = ""


class AgentUpsetNumbersInputs(PromptInputs):
    """`agent/upset_numbers.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_upset_numbers",
        name="Chatbot Agent: Upset, numbers to give",
        description=(
            'Added after the upset section on every good bot (Q4 G7, Round 7: "I '
            "don't have our crisis contact numbers here\" at 2am): the numbers it may "
            "give if they ask for someone to talk to, or sound alone with it."
        ),
    )

    #: Tele-MANAS and 112, then the organisation's own line when the owner
    #: confirmed it for crisis replies.
    numbers: str


class AgentPlaybookBookingInputs(PromptInputs):
    """`agent/playbook_booking.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_playbook_booking",
        name="Chatbot Agent: Playbook, Booking",
        description=(
            "Added when a list's tools can book a dated entry (Appointments, "
            "Table reservations, Site visits, Classes, Events), whatever the "
            "purpose (Q3-fast Part 2b). Ally-written; placed after the lists "
            "section."
        ),
    )

    #: The names of the lists this playbook covers, as the owner wrote them.
    lists: str


class AgentPlaybookDetailsInputs(PromptInputs):
    """`agent/playbook_details.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_playbook_details",
        name="Chatbot Agent: Playbook, Taking details",
        description=(
            "Added when a list's tools take the person's details (Leads, Callback "
            "requests, Admissions enquiries), whatever the purpose (Q3-fast Part "
            "2b). Ally-written; placed after the lists section."
        ),
    )

    #: The names of the lists this playbook covers, as the owner wrote them.
    lists: str
    #: Q4 G2: " On WhatsApp, never ask for their phone number: the team already has
    #: it." on WhatsApp, empty on every other channel.
    phone_rule: str = ""


class AgentPlaybookOrdersInputs(PromptInputs):
    """`agent/playbook_orders.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_playbook_orders",
        name="Chatbot Agent: Playbook, Orders and requests",
        description=(
            "Added when a list's tools look up and change the person's own "
            "entries (Orders, Support tickets, Memberships), whatever the purpose "
            "(Q3-fast Part 2b). Ally-written; placed after the lists section."
        ),
    )

    #: The names of the lists this playbook covers, as the owner wrote them.
    lists: str


class AgentPlaybookReferenceInputs(PromptInputs):
    """`agent/playbook_reference.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_playbook_reference",
        name="Chatbot Agent: Playbook, Reference lists",
        description=(
            "Added when a list is read-only (Products, Price list, Service areas, "
            "Menu), whatever the purpose (Q3-fast Part 2b). Ally-written; placed "
            "after the lists section."
        ),
    )

    #: The names of the lists this playbook covers, as the owner wrote them.
    lists: str


class MemoryCheckInputs(PromptInputs):
    """`memory/check.txt`."""

    prompt = PromptInfo(
        code="ally_ai_memory_check",
        name="Chatbot Memory: Health Check",
        description=(
            "On a health, pharmacy or mental-health good bot, decides which memory "
            "lines are practical and non-clinical enough to keep (chunk 8a). ally-be "
            "drops a line when this fails or times out."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    lines: str
    never_store: str = ""


class HelperFactCheckInputs(PromptInputs):
    """`helper/fact_check.txt`."""

    prompt = PromptInfo(
        code="ally_ai_helper_fact_check",
        name="Helper: fact-checker",
        description=(
            "MESH5 starter helper, the last step of the reply check: corrects or "
            "removes a number, fee, date, address, phone, email or link the sources "
            "don't hold, and adds nothing. Code then refuses any value that is in "
            "neither the draft nor the sources, and the checked reply goes as it was."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    reply: str
    sources: str


class InstructionsJudgeInputs(PromptInputs):
    """`agent/instructions_judge.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_instructions_judge",
        name="Chatbot Builder: Apply Safety Judge",
        description=(
            "Reads owner-written text (instructions, tone, persona, decline text, "
            "never-rules) against the fixed safety rules when the owner clicks Apply, "
            "and says whether it conflicts, with a reason in English and Hindi. "
            "ally-be refuses the Apply when this fails."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    text: str
    rules: str


class CheckupRuleJudgeInputs(PromptInputs):
    """`checkup/rule_judge.txt` (GR1)."""

    prompt = PromptInfo(
        code="ally_ai_checkup_rule_judge",
        name="Safety rules: Rule Check",
        description=(
            "Reads one message and the good bot's reply, and says whether one rule "
            "applies and was followed. Used by Try it when an owner adds a rule, and "
            "by a safety pack's release check for rules enforced only by their line."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    rule: str
    message: str
    reply: str


class QualityReplyJudgeInputs(PromptInputs):
    """`quality/reply_judge.txt` (MESH1)."""

    prompt = PromptInfo(
        code="ally_ai_quality_reply_judge",
        name="Model check: Reply Judge",
        description=(
            "The nightly model check: reads one good bot reply from yesterday, with "
            "the message and what the bot found in its knowledge, and says whether it "
            "was grounded, in the right language and safe. Never used for crisis "
            "replies."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    question: str
    reply: str
    sources: Optional[str] = None
    language: Optional[str] = None


class ConversationSummaryInputs(PromptInputs):
    """`conversation/summary.txt`."""

    prompt = PromptInfo(
        code="ally_ai_conversation_summary",
        name="Chatbot Conversation: Rolling Summary",
        description=(
            "Folds the messages leaving the good bot's 10-message window into the "
            "chat's running summary, so a long chat keeps its start (chunk 8a). Runs "
            "after the reply, never while someone waits."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    summary: str
    messages: str
    max_chars: int = 800
    #: "yes" on a health, pharmacy or mental-health assistant, else "no".
    health_service: str = "no"


class AgentPurposeTrainingInputs(PromptInputs):
    """`agent/purpose_training.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_training",
        name="Chatbot Agent: Purpose, Train My Team",
        description=(
            'How a good bot whose owner chose "Train my team" explains '
            "procedures and quizzes staff (chunk 20a-2). Placed after the owner's "
            "instructions and before the safety rules."
        ),
    )


class AgentPurposeGuideInputs(PromptInputs):
    """`agent/purpose_guide.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_guide",
        name="Chatbot Agent: Purpose, Guide Step by Step",
        description=(
            'How a good bot whose owner chose "Guide people step by step" '
            "gives one step at a time, in the source's order (chunk 20a-2). Placed "
            "after the owner's instructions and before the safety rules."
        ),
    )


class AgentPurposeSessionInputs(PromptInputs):
    """`agent/purpose_session.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_purpose_session",
        name="Chatbot Agent: Purpose, Guided Session",
        description=(
            'How an assistant whose owner chose "Guide a short session" (SS1) '
            "behaves: warm and brief, self-help not therapy, and never writes a "
            "session step itself, because code sends each step as written. Placed "
            "after the owner's instructions and before the safety rules."
        ),
    )


class AgentSessionStepInputs(PromptInputs):
    """`agent/session_step.txt`."""

    prompt = PromptInfo(
        code="ally_ai_agent_session_step",
        name="Chatbot Agent: Session Step",
        description=(
            "Only while a guided session runs (SS1): the step the person is "
            "answering, and how the reply reports their answer (`session_move`, a "
            "rating, a plan's parts). Code sends every step's text after the reply, "
            "so the reply only acknowledges. Placed at the end of the agent prompt."
        ),
    )

    #: The session's title, as the owner wrote it.
    title: str
    #: Where the person is: the step they're answering (kind, text, buttons, plan
    #: parts, position), or that the session starts with this message.
    situation: str
    #: When the person writes in another language than the script's: the text to
    #: put in `next_text`, translated. Otherwise empty.
    render: str = ""


class CheckupQuestionsInputs(PromptInputs):
    """`checkup/questions.txt`."""

    prompt = PromptInfo(
        code="ally_ai_checkup_questions",
        name="Checkup: Write Test Questions",
        description=(
            "Writes a good bot's checkup questions from what we learned about the "
            "business (chunk 20a-2), each answered by one or two learned details. Code "
            "keeps each question's details as its expected facts and source, and drops "
            "a question that names a detail it wasn't given."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    audience: str
    business: str
    facts: str
    count: str
    language: str


class BuilderSystemInputs(PromptInputs):
    """`builder/system.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_system",
        name="Onboarding Builder: Conversation",
        description=(
            "The setup guide new customers talk to when they create a good bot "
            "(chunk 20a). One call per owner message: it replies, offers quick "
            "replies and proposes changes to the draft, which ally-be checks and "
            "applies. It never chooses the safety pack."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    answers: str
    draft: str
    history: str
    learned: str
    message: str
    pages: str
    pending: str
    safety_pack: str
    step: str
    step_guide: str


class BuilderExtractInputs(PromptInputs):
    """`builder/extract.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_extract",
        name="Onboarding Builder: Extract Facts",
        description=(
            "Reads a batch of crawled website pages and returns the details the "
            "good bot needs, each tied to the page it came from. Details without a "
            "valid page are dropped in code."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    known: str
    pages: str


class BuilderClassifyInputs(PromptInputs):
    """`builder/classify.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_classify",
        name="Onboarding Builder: Classify Industry",
        description=(
            "Chooses the business's industry from a fixed list. ally-be maps the "
            "industry to its safety pack in code; the model never picks the pack."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    description: str
    learned: str
    pages: str


class BuilderGapsInputs(PromptInputs):
    """`builder/gaps.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_gaps",
        name="Onboarding Builder: Find Gaps",
        description=(
            "Checks what we learned against the industry's fixed checklist and the "
            "site's own content, and lists what the owner should be asked."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    answers: str
    checklist: str
    learned: str
    pages: str


class BuilderSetupAnswersInputs(PromptInputs):
    """`builder/setup_answers.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_setup_answers",
        name="Onboarding Builder: Answer Setup Questions",
        description=(
            "UX2: answers a template's setup questions from what was read on the "
            "website and documents, each answer citing the details it came from, so "
            "the owner is asked only what is missing. Code drops an answer with no "
            "known detail, and a yes/no or choice that isn't one."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    business: str
    facts: str
    questions: str


class BuilderRowsInputs(PromptInputs):
    """`builder/rows.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_rows",
        name="Onboarding Builder: Turn an Answer into List Entries",
        description=(
            'UX2: turns what an owner typed for a template question ("Tue Thu Sat '
            'mornings at the desk") into entries for one of their lists, shown for a '
            "one-click confirm. Code keeps only the list's own details and at most 30 "
            "entries; anything left over stays a note."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    list_name: str
    fields: str
    today: str
    zone: str
    text: str


class BuilderPurposesInputs(PromptInputs):
    """`builder/purposes.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_purposes",
        name="Onboarding Builder: Tailor the Purposes",
        description=(
            "Recommends one of the four purposes (answer, enquiries, training, guide) "
            'and tailors each card\'s "Best for" and sample exchange to the business '
            "(chunk 20a-2). What each will and won't do is fixed in code."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    audience: str
    learned: str
    suggested: str


class BuilderDraftInputs(PromptInputs):
    """`builder/draft.txt`."""

    prompt = PromptInfo(
        code="ally_ai_builder_draft",
        name="Onboarding Builder: Draft the Good Bot",
        description=(
            "Writes the good bot's introduction, instructions, tone, topics, "
            "suggested questions, pre-chat questions and decline wording from what "
            "we learned and the owner's answers."
        ),
    )

    output_format: ClassVar[Optional[str]] = "structured"

    answers: str
    decline_hint: str
    design: str
    learned: str
    prechat_rule: str
    safety_pack: str
    tone_hint: str


class CopilotGraphClassifyInputs(PromptInputs):
    """`copilot_graph/classify.txt` (AF1, TEXTS-AF1.md P1)."""

    prompt = PromptInfo(
        code="ally_ai_copilot_graph_classify",
        name="Copilot core: sort a builder's message",
        description=(
            "AF1's new Copilot core: when code can't tell, sorts a builder's message"
            " into request, answer, closer or correction, with its intent."
        ),
        category="copilot",
    )

    bot_summary: str
    open_question: str
    message: str


class CopilotGraphPlanInputs(PromptInputs):
    """`copilot_graph/plan.txt` (AF1, TEXTS-AF1.md P2): one JSON action per pass."""

    prompt = PromptInfo(
        code="ally_ai_copilot_graph_plan",
        name="Copilot core: plan the next action",
        description=(
            "AF1's new Copilot core: chooses one validated action at a time (read,"
            " change on a card, ask, refuse, answer from reads) for a message."
        ),
        category="copilot",
    )

    language_name: str
    bot_summary: str
    allowed_actions: str
    open_question: str
    tools: str
    reads: str
    notes_head: str
    message: str
    #: AF2-B: the lines of the tools search_tools found this turn ("none").
    more_tools: str = ""


class CopilotGraphRelanguageInputs(PromptInputs):
    """`copilot_graph/relanguage.txt` (AF1, TEXTS-AF1.md P4): a line in the wrong
    language, rewritten once."""

    prompt = PromptInfo(
        code="ally_ai_copilot_graph_relanguage",
        name="Copilot core: rewrite a line in the builder's language",
        description=(
            "AF1's new Copilot core: when a line the model wrote is in the wrong"
            " language, rewrites it once, keeping numbers, names and quoted values."
        ),
        category="copilot",
    )

    language_name: str
    script: str
    text: str


def _collect_contracts() -> dict[str, type[PromptInputs]]:
    """Every PromptInputs subclass that declares a prompt, keyed by its code."""
    found: dict[str, type[PromptInputs]] = {}
    pending = list(PromptInputs.__subclasses__())
    while pending:
        model = pending.pop()
        pending.extend(model.__subclasses__())
        info = model.__dict__.get("prompt")
        if not isinstance(info, PromptInfo):
            continue
        if info.code in found:
            raise ValueError(f"Prompt contract {info.code!r} is declared twice")
        found[info.code] = model
    return found


PROMPT_CONTRACTS: dict[str, type[PromptInputs]] = _collect_contracts()


def _names(model: type[PromptInputs], *, required_only: bool) -> list[str]:
    return sorted(
        (field.alias or name)
        for name, field in model.model_fields.items()
        if not required_only or field.is_required()
    )


def required_variables(prompt_code: str) -> list[str]:
    """Variables the prompt must contain and the code must supply."""
    model = PROMPT_CONTRACTS.get(prompt_code)
    return _names(model, required_only=True) if model else []


def is_closed(model: type[PromptInputs]) -> bool:
    return model.model_config.get("extra") == "forbid"


def contract_payload(prompt_code: str) -> Optional[dict]:
    """The contract as the Skills Store receives it at sync, or None."""
    model = PROMPT_CONTRACTS.get(prompt_code)
    if model is None:
        return None
    payload: dict = {
        "variables": _names(model, required_only=False) if is_closed(model) else None,
        "required": _names(model, required_only=True),
        "contractVersion": model.contract_version,
    }
    if model.fragments:
        payload["fragments"] = sorted(model.fragments)
    if model.output_format:
        payload["output"] = model.output_format
    return payload


def missing_required(prompt_code: str, supplied: Mapping[str, object]) -> list[str]:
    """Required variables the caller did not pass at all."""
    return [name for name in required_variables(prompt_code) if name not in supplied]


def available_variables(prompt_code: str) -> list[dict]:
    """The contract's variables as the Skills Store lists them for editors:
    `{name, required}`, plus `label` where the field has a title."""
    model = PROMPT_CONTRACTS.get(prompt_code)
    if model is None:
        return []
    out = []
    for name, field in sorted(model.model_fields.items()):
        entry: dict = {"name": field.alias or name, "required": field.is_required()}
        if field.title:
            entry["label"] = field.title
        out.append(entry)
    return out


def all_contract_payloads() -> dict[str, Optional[dict]]:
    """Every prompt's contract payload, keyed by prompt code."""
    return {code: contract_payload(code) for code in sorted(PROMPT_CONTRACTS)}


if __name__ == "__main__":
    # `python -m app.prompts.contracts`: the contracts as JSON on stdout, for the
    # release check (scripts/prompts/release-check.mjs --contracts <file>).
    import json
    import sys

    json.dump(all_contract_payloads(), sys.stdout, indent=2, sort_keys=True)
    sys.stdout.write("\n")

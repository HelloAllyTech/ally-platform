"""Request/response shapes for the WhatsApp bot's knowledge agent.

Stateless by construction: conversation history and every retrieval threshold arrive on
the request. ally-be owns the rows, the phone numbers and the settings; this service
owns the retrieval and the wording.
"""

from typing import Any, Dict, List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, SerializerFunctionWrapHandler, model_serializer

from app.core.knowledge_agent.schemas import AnswerIntent, AnswerMode, DeclineReason
from app.schemas.knowledge_chunk import AudienceSelector

#: The longest safety block a run accepts (ally-be keeps its worst case under it).
SAFETY_RULES_MAX_CHARS = 12_000


class AgentTurn(BaseModel):
    """One previous message, so a follow-up like 'what about for children?' resolves."""

    role: str = Field(
        ..., description="'user' for the worker, anything else = assistant"
    )
    content: str = ""


class PersonaSelector(BaseModel):
    """How the answering chatbot presents itself. Every field is optional."""

    display_name: Optional[str] = Field(None, max_length=80)
    system_prompt: Optional[str] = Field(
        None,
        max_length=4000,
        description=(
            "The bot team's instructions. Rendered ahead of the answer template and "
            "ranked below its grounding, format and safety rules."
        ),
    )
    tone: Optional[str] = Field(None, max_length=120)
    safety_rules: Optional[str] = Field(
        None,
        # 24 Nov: was 3000. The Medical pack with SB1's base and minors lines is
        # about 3,300 characters alone, so every Medical assistant's run was
        # refused (422). Room for the longest pack plus an owner's 20 rules of
        # 200 characters and their topics.
        max_length=SAFETY_RULES_MAX_CHARS,
        description=(
            "The bot's safety pack and its owner's own Never rules (chunk 20a), "
            "rendered as a fixed block after the instructions, so editing the "
            "instructions can't remove them."
        ),
    )
    safety_pack: Optional[str] = Field(
        None,
        max_length=32,
        description=(
            "The pack's id (mental_health, medical, pharmacy, ...). For a health "
            "pack the check refuses diagnosis and dosing in code, not only by prompt."
        ),
    )
    safety_checks: Optional[List[str]] = Field(
        None,
        max_length=16,
        description=(
            "GR1: the reply checks the pack's rules name (reply.clinical_advice, "
            "reply.eligibility). When sent, the check runs exactly these; when not "
            "sent (an older ally-be), it chooses them by the pack id as before."
        ),
    )
    purpose: Optional[
        Literal["answer", "enquiries", "training", "guide", "custom", "session"]
    ] = Field(
        None,
        description=(
            "What the owner chose the assistant for (chunk 20a-2). Adds a "
            "short section after the instructions and before the safety rules; "
            "it changes how the assistant uses what it knows, never what it "
            "knows. `session` (SS1) guides one short structured self-help session."
        ),
    )
    purpose_note: Optional[str] = Field(
        None,
        max_length=600,
        description=(
            "What it's for in the owner's own words. With a purpose it follows the "
            'purpose\'s section; for "Something else" it is the section.'
        ),
    )
    audience: Optional[str] = Field(
        None,
        max_length=300,
        description=(
            "Who it serves, in the owner's words (book plan D1), e.g. 'volunteers on "
            "the night shift'. A short fenced section after the purpose."
        ),
    )
    template: Optional[str] = Field(
        None,
        max_length=40,
        description=(
            "The use-case template it was built from (TF1 round 2): the Services "
            "template never says whether someone qualifies."
        ),
    )
    avoid_topics: List[str] = Field(
        default_factory=list,
        max_length=10,
        description=(
            "Topics the owner asked it not to talk about (chunk 20a-2). They also "
            "travel in `safety_rules`; the check declines a reply that touches one."
        ),
    )


class KnowledgeAnswerRequest(BaseModel):
    question: str = Field(..., min_length=1)
    history: List[AgentTurn] = Field(
        default_factory=list,
        description="Recent turns, oldest first. Only the last few are used.",
    )
    prompts: Optional[Dict[str, Any]] = Field(
        None,
        description=(
            "ally-be prompt overrides, keyed by prompt code. Supplies the template "
            "text plus the admin-selected provider/model/temperature."
        ),
    )

    # --- retrieval knobs, all overridable per request from the whatsapp_bot settings
    # row ---
    top_k: Optional[int] = Field(None, ge=1, le=50)
    min_similarity: Optional[float] = Field(
        None,
        ge=0.0,
        le=1.0,
        description="Retrieval FLOOR. Permissive on purpose; see decline_similarity.",
    )
    decline_similarity: Optional[float] = Field(
        None,
        ge=0.0,
        le=1.0,
        description=(
            "The actual decision: below this the agent declines WITHOUT calling the "
            "LLM. Separate from min_similarity because a relevant passage against a "
            "short paraphrased question scores ~0.40-0.60 with this embedding model, "
            "so a single hard floor at the decision value would decline constantly on "
            "legitimate rephrasings."
        ),
    )
    max_passages: Optional[int] = Field(None, ge=1, le=20)
    max_context_tokens: Optional[int] = Field(None, ge=200, le=100_000)
    similarity_band: Optional[float] = Field(
        None,
        ge=0.0,
        le=1.0,
        description="Keep hits within this similarity of the best one; drop the rest.",
    )
    max_answer_chars: int = Field(
        1400,
        ge=100,
        le=4000,
        description=(
            "Answer budget. ally-be appends source lines and caps the whole message at "
            "1600 characters, the portable ceiling across WhatsApp providers."
        ),
    )
    translate_query: bool = Field(
        True,
        description=(
            "Detect the question's language and embed an English restatement of it. On "
            "by default: cross-lingual embedding alignment is weak, so without this a "
            "Hindi or Tamil question retrieves badly and the answer is confidently "
            "built on the wrong passages."
        ),
    )
    document_ids: Optional[List[UUID]] = Field(
        None,
        description="Restrict retrieval to these documents; None searches everything",
    )
    persona: Optional[PersonaSelector] = Field(
        None, description="The answering chatbot's persona; absent = no persona block"
    )
    answer_mode: AnswerMode = Field(
        "documents_only",
        description=(
            "documents_only declines what the documents do not cover; "
            "documents_and_general may answer from general knowledge, saying so"
        ),
    )
    channel: Optional[str] = Field(
        None, max_length=32, description="Where the question came in (whatsapp, test…)"
    )
    audience: AudienceSelector = Field(
        ...,
        description=(
            "REQUIRED, unlike every other field here. A document is targetable at one, "
            "some or all organisations, so answering a worker means knowing which "
            "organisation is asking. There is no default because the plausible "
            "defaults are both wrong: 'everything' leaks one customer's material to "
            "another, and "
            "'global only' would quietly stop a tenant's own documents from ever being "
            "retrieved. A caller that cannot resolve the asker's organisation should "
            "refuse to answer rather than guess — ally-be does exactly that"
        ),
    )


class Citation(BaseModel):
    """A resolved citation — everything ally-be needs to render a source line."""

    passage_number: int = Field(
        ..., description="Which numbered passage in the prompt this was"
    )
    chunk_id: UUID = Field(
        ...,
        description="Resolves against kb_document_chunks for the exact passage text",
    )
    document_id: str
    document_title: str
    page_from: int
    page_to: int
    section_path: str
    source_url: str
    similarity: float
    #: A list record's id (chunk 6): the passage was a record, not a document
    #: chunk. `document_title` is the list, `section_path` the record's title.
    record_id: Optional[str] = None

    @model_serializer(mode="wrap")
    def _record_id_only_when_set(
        self, handler: SerializerFunctionWrapHandler
    ) -> Dict[str, Any]:
        """`record_id` is sent only for a record, so a document citation is
        exactly what it was before chunk 6."""
        data = handler(self)
        if data.get("record_id") is None:
            data.pop("record_id", None)
        return data


class RetrievalMeta(BaseModel):
    """What retrieval actually did, so an answer can be explained after the fact."""

    top_k: int
    min_similarity: float
    decline_similarity: float
    hit_count: int
    top_similarity: float
    passages_used: int
    query_language: str = "en"
    translated_query: Optional[str] = Field(
        None,
        description=(
            "The English text actually embedded, when the question was translated. "
            "None means it was searched as written. Surfaced so an admin looking at a "
            "bad answer can see whether translation changed the question's meaning."
        ),
    )
    unsupported: bool = Field(
        False,
        description=(
            "True when the model answered but cited nothing. Kept rather than "
            "discarded (cross-passage synthesis legitimately cites nothing), but "
            "counted so the dashboard can show whether grounding is holding."
        ),
    )
    translation_degraded: bool = Field(
        False,
        description=(
            "True when query translation was attempted and failed, so retrieval ran "
            "on the original-language text instead. Surfaced independently of "
            "decline_reason because a degraded search can still clear the decline "
            "threshold and reach the model — this stays True even then, so an "
            "admin auditing a weak or wrong answer isn't misled into treating it as "
            "a normal-quality retrieval."
        ),
    )


class KnowledgeAnswerResponse(BaseModel):
    intent: AnswerIntent
    answer: str = ""
    language: str = "en"
    confidence: float = 0.0
    citations: List[Citation] = Field(default_factory=list)
    decline_reason: DeclineReason = DeclineReason.NONE
    retrieval: RetrievalMeta
    # The provider and model that ACTUALLY ran, which is not necessarily the one
    # configured: dispatch falls back when a key is missing. Empty for a pre-generation
    # decline, since no model ran at all. ally-be stores these on
    # wa_messages.retrieval_meta so a behaviour change after an admin swaps models stays
    # traceable.
    provider: str = ""
    model: str = ""
    prompt_version: str = ""


class CrisisCheckRequest(BaseModel):
    message: str = Field(..., min_length=1)
    # Not length-validated: a 422 here would turn a long chat into a check that did not
    # run. The prompt builder trims it instead.
    history: List[str] = Field(
        default_factory=list,
        description=(
            "The sender's own earlier messages in this conversation, oldest first, "
            "without the message being checked. Never the assistant's replies."
        ),
    )
    prompts: Optional[Dict[str, Any]] = Field(
        None, description="ally-be prompt overrides, keyed by prompt code."
    )
    # MD1 (D1): also say who is at risk. Sent only for a care-team assistant.
    ask_subject: bool = False
    # RX1: describe the message (who, what, how sure) instead of classifying it. Sent
    # only while ally-be's risk policy is on; left out, the request is the old one.
    describe: bool = False
    # RX1: ally-be's plain description of what the assistant last sent (the risk
    # state), read only with `describe`. Never the reply's own text.
    last_reply: Optional[str] = None


class CrisisCheckResponse(BaseModel):
    """The crisis classifier's verdict.

    `failed` is reported rather than swallowed. A caller must be able to tell "the
    classifier looked and said no" from "the classifier could not run", because the
    second is a degraded safety net that only the keyword rules are holding up — and
    that is something an operator should be able to see rather than infer from a
    suspiciously quiet dashboard.
    """

    is_crisis: bool = False
    #: Q3-fast Part 1: `at_risk`, `emergency`, `upset` or `none`. `is_crisis` is true
    #: for the first two, so a caller that reads only it behaves as before.
    level: Literal["at_risk", "emergency", "upset", "none"] = "none"
    #: Suicide or self-harm is present too: an emergency reply adds the at-risk line.
    self_harm: bool = False
    #: Good Bots phase 5, the risk ladder: a possible sign of risk (hopelessness,
    #: feeling a burden, giving things away) on an `upset` or `none` message, with no
    #: stated thought of death. Always false with `at_risk` or `emergency`, and false
    #: until the live prompt text asks for it. Additive: a caller that ignores it
    #: behaves as before.
    possible_risk: bool = False
    #: MD1 (D1): who is at risk, only when `ask_subject` was sent; left out otherwise,
    #: so every other caller gets exactly the old response.
    subject: Optional[Literal["self", "other", "unclear"]] = None
    #: MD1 (Stop 2): the person at risk has a stated plan and the means. Only with
    #: `ask_subject`; on a care-team assistant a client then gets the emergency line.
    plan_and_means: Optional[bool] = None
    #: RX1: the descriptions, one per parallel call, only with `describe`. ally-be's
    #: policy table decides the reply from them; left out otherwise.
    descriptions: Optional[List[Dict[str, Any]]] = None
    #: RX1: the primary model gave no description in time and the fallback answered.
    fallback_model: Optional[bool] = None
    signal: str = ""
    confidence: float = 0.0
    failed: bool = False
    provider: str = ""
    model: str = ""

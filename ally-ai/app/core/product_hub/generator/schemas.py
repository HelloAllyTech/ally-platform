"""The weekly generator's run contract (chunk 13g, "The contract between ally-be and
ally-ai").

ally-be decides what goes in and does every write; the agent only reads and proposes.
The request is exactly the brief's packed inputs (camelCase on the wire). Four
optional fields are additive, so a request written to the brief alone still runs on
the defaults here (see `docs/product-hub/notes/G1-HUB-AGENT-NOTES.md`):

- `gatewayUrl`: where the run token's tools live (defaults to settings);
- `prices`: ally-be's pricing table for the run's models (ally-be's numbers win);
- `roles`: per-role prompt text / models from the Skills Store (defaults in code);
- `tools`: the read tools the token allows, with their descriptions.

The `submit_drafts` payload is `SubmitDrafts`, field for field as the brief writes it.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.core.strategy_agent.schemas import ModelPrice, ToolDef


class _Camel(BaseModel):
    # ally-be sends user ids as numbers; ids are strings here (coerce, never refuse).
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="ignore",
        coerce_numbers_to_str=True,
    )


# --- Start a run (ally-be -> ally-ai) -------------------------------------------


class EvidenceBar(_Camel):
    min_signals: int = 2
    min_person_notes: int = 1


class NoteIn(_Camel):
    id: str
    #: Who wrote it: `person`, `pm_agent`, `bug_hunter`, `ux_signals`, ...
    source: str = "person"
    author_user_id: Optional[str] = None
    author_name: Optional[str] = None
    body: str
    created_at: str


class SignalIn(_Camel):
    """Piece 7 (12-18): one signal from any source, packed by ally-be in one shape.

    Every source can start a theme: open Strategy questions, what shipped, answers to
    draft questions and interviews, questions staff ask the Hub, quality-judge and
    usage aggregates. Counts and judge findings only, never raw end-user content.
    """

    #: The source switch it came under (`strategy_questions`, `shipped`, ...).
    source: str
    #: `<prefix>:<id>`, the same every run for one thing (ally-be's gate checks it).
    source_ref: str
    #: What was observed, in plain words (code writes it, never a model).
    observed: str
    seen_at: str
    #: The product area, when the source knows it.
    area: Optional[str] = None
    count: Optional[float] = None
    rate: Optional[float] = None
    quote: Optional[str] = None
    #: Ally staff who wrote it, when a person did (asked a question, answered one).
    author_user_id: Optional[str] = None


class FeedbackIn(_Camel):
    decision_id: str
    origin: Literal["manual", "agent"] = "manual"
    idea_id: Optional[str] = None
    generated_draft_id: Optional[str] = None
    feedback: str
    decided_at: str


class OpportunityIn(_Camel):
    id: str
    #: ally-be sends null for an Opportunity without a code yet.
    code: Optional[str] = None
    title: str
    problem: str = ""
    #: ally-be's stage; `rejected` (or a `rejectedFeedback`) marks a rejected one.
    stage: str = ""
    leader_user_id: Optional[str] = None
    worker_user_ids: List[str] = Field(default_factory=list)
    rejected_feedback: Optional[str] = None

    @property
    def rejected(self) -> bool:
        return bool(self.rejected_feedback) or self.stage.lower() in (
            "rejected",
            "closed_rejected",
        )


class PersonIn(_Camel):
    user_id: str
    name: str
    expertise: List[str] = Field(default_factory=list)


class GoalIn(_Camel):
    id: str
    statement: str


class StrategyIn(_Camel):
    goals: List[GoalIn] = Field(default_factory=list)


class RoleOverride(_Camel):
    """A role's live Skills Store text and models, when ally-be sends them."""

    prompt_code: Optional[str] = None
    system: Optional[str] = None
    model: Optional[str] = None
    backup_model: Optional[str] = None
    max_tokens: Optional[int] = None
    thinking_level: Optional[str] = None


class CaseCriterionIn(_Camel):
    """Piece 12: one criterion of the Opportunity case piece, as Settings words it
    today. The draft answers each one, as the manual interview does."""

    key: str
    label: str
    check: str = ""
    required: bool = True


class TypeIn(_Camel):
    """Piece 12: an idea type from Settings (Feature, Improvement, ...). The draft
    picks one, so an accepted draft gets the pieces its type needs."""

    key: str
    name: str


class GeneratorRunRequest(_Camel):
    run_id: str
    run_token: str
    budget_usd: float
    max_drafts: int = 5
    exploration_share: float = 0.2
    evidence_bar: EvidenceBar = Field(default_factory=EvidenceBar)
    sources: List[str] = Field(default_factory=list)
    notes: List[NoteIn] = Field(default_factory=list)
    #: Piece 7: signals from every other source (additive; empty = notes only).
    signals: List[SignalIn] = Field(default_factory=list)
    feedback: List[FeedbackIn] = Field(default_factory=list)
    opportunities: List[OpportunityIn] = Field(default_factory=list)
    people: List[PersonIn] = Field(default_factory=list)
    strategy: StrategyIn = Field(default_factory=StrategyIn)
    prd_sections: List[str] = Field(default_factory=list)
    #: Piece 12 (additive): when sent, the draft answers these criteria (keyed by
    #: criterion key) in place of `prd_sections`, so it matches a manual Opportunity.
    case_criteria: List[CaseCriterionIn] = Field(default_factory=list)
    types: List[TypeIn] = Field(default_factory=list)
    # Additive (see the module docstring).
    gateway_url: Optional[str] = None
    #: Run now: look at every input again, even with nothing new since the last run.
    fresh_look: bool = False
    prices: Dict[str, ModelPrice] = Field(default_factory=dict)
    roles: Dict[str, RoleOverride] = Field(default_factory=dict)
    tools: List[ToolDef] = Field(default_factory=list)
    #: 12-17: the decision-model checks on themes (decisions.py). On unless ally-be
    #: sends false; with no OpenRouter key they skip themselves.
    decision_checks: bool = True


# --- Finish a run (ally-ai -> ally-be, one `submit_drafts` call) -------------------


class SignalOut(_Camel):
    ref: str
    source: str
    source_ref: str
    note_id: Optional[str] = None
    seen_at: str
    quote: Optional[str] = None


class ClaimOut(_Camel):
    section: str
    text: str
    signal_refs: List[str]


class RecipientOut(_Camel):
    user_id: str
    why: Literal["author", "expertise", "similar_work"]


class QuestionOut(_Camel):
    text: str
    proposed_answers: List[str]
    recipients: List[RecipientOut]
    #: Piece 12: the criterion this question would settle, when it settles one.
    criterion_key: Optional[str] = None


class ReviewerOut(_Camel):
    supported: bool
    not_duplicate: bool
    fits_strategy: bool
    notes: str = ""


class DraftOut(_Camel):
    theme_key: str
    title: str
    summary: str
    #: Piece 12: the type key it picked from the request's types, when any were sent.
    type_key: Optional[str] = None
    prd: Dict[str, str]
    signals: List[SignalOut]
    claims: List[ClaimOut]
    questions: List[QuestionOut]
    reviewer: ReviewerOut
    exploration: bool = False


class WatchingOut(_Camel):
    theme_key: str
    summary: str
    missing: str


class DroppedOut(_Camel):
    theme_key: str
    reason: str


class ReportOut(_Camel):
    inputs: Dict[str, Any] = Field(default_factory=dict)
    themes: List[Dict[str, Any]] = Field(default_factory=list)
    below_bar: List[Dict[str, Any]] = Field(default_factory=list)
    dropped: List[DroppedOut] = Field(default_factory=list)


class SubmitDrafts(_Camel):
    run_id: str
    spend_usd: float
    drafts: List[DraftOut] = Field(default_factory=list)
    watching: List[WatchingOut] = Field(default_factory=list)
    report: ReportOut = Field(default_factory=ReportOut)

    def wire(self) -> Dict[str, Any]:
        return self.model_dump(by_alias=True, mode="json")

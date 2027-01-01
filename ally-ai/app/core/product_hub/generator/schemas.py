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

#: 12-25: what a person is asked for before an idea is dropped, the doubts a product
#: owner reads, why an answer ends an idea, and where a lesson came from. ally-be holds
#: the same lists (ask.constants.ts) and its database checks them.
AskKind = Literal["evidence", "answer", "source", "goal", "overlap"]
DoubtCheck = Literal["overlap", "non_goal", "not_good", "sources"]
StopKind = Literal["not_a_problem", "same_as"]
LessonFrom = Literal["rejected", "declined", "edited", "answered", "check"]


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
    #: 12-23: a plan saved from a Claude Code session, copied in by ally-be as its
    #: author's note. Already thought through, so it meets the evidence bar alone.
    plan: bool = False
    #: 12-25 (additive): what a person said when asked whether it is a bug: `bug` (they
    #: reported it) or `not_bug`. It beats the model's own reading.
    bug_answer: Optional[Literal["bug", "not_bug"]] = None
    #: 12-25 (additive): already a bug report, or in a proposal that is waiting or was
    #: accepted, so it is not read for being a bug on its own.
    taken_up: bool = False


class DefinitionWordIn(_Camel):
    """12-25: one of the Hub's words, as Settings has it."""

    is_: str = Field(default="", alias="is")
    is_not: str = ""

    def text(self) -> str:
        return f"{self.is_} It is not: {self.is_not}" if self.is_not else self.is_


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
    #: What was rejected and the PRD the product owner read (additive; an older ally-be
    #: sends neither).
    title: Optional[str] = None
    prd: Optional[str] = None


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
    #: 12-25: when it was released, for an Opportunity whose stage is `released`.
    released_at: Optional[str] = None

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
    #: 01-01: the strategy on one page, as the product manager keeps it (`manager.py`).
    #: With it, sessions work from this and not from every statement.
    challenge: str = ""
    approach: str = ""
    limits: List[str] = Field(default_factory=list)


class StatementIn(_Camel):
    """01-01: one statement of the owner's strategy, for the product manager."""

    id: str
    section: str = ""
    #: `decided`, `hypothesis` or `unknown`.
    status: str = ""
    says: str
    #: The owner wrote it themselves, rather than answering a question.
    owners_own_edit: bool = False


class ManageIn(_Camel):
    """01-01: the run starts from the strategy and its goals (`manager.py`) instead of
    grouping notes."""

    statements: List[StatementIn]
    #: How many opportunities it may choose.
    room: int = 4
    #: The strategy page of the last such run, and what was learned since.
    last: Optional[Dict[str, Any]] = None
    learned: List[Any] = Field(default_factory=list)
    #: What earlier plans chose, and what became of it.
    tried: List[Dict[str, Any]] = Field(default_factory=list)


class LaneIn(_Camel):
    """Piece 8: a strategy lane, from a decided Strategy statement (a bet, a measure,
    the aspiration). A theme under one is a lane theme; ally-be picks which count."""

    id: str
    statement: str
    #: The Strategy section it came from: `bets`, `measures`, `aspiration`, ...
    kind: str = ""
    #: `decided` or `hypothesis` (hypothesis bets come only when Settings says).
    status: str = "decided"


class QuestionLimitsIn(_Camel):
    min: int = 0
    max: int = 6


class GoalSpecIn(_Camel):
    """Piece 8: the goal spec ally-be builds from the decided Strategy statements."""

    lanes: List[LaneIn] = Field(default_factory=list)
    #: Decided "What we won't do" statements: a matching theme is dropped and logged.
    non_goals: List[GoalIn] = Field(default_factory=list)


class MetricIn(_Camel):
    """12-29: a metric the strategy names, with its value today when there is one."""

    id: str
    name: str
    unit: str = ""
    #: None: nobody has measured it yet.
    value: Optional[float] = None
    measured_at: Optional[str] = None
    direction: Literal["up", "down"] = "up"
    #: What it counts and where the number comes from.
    how: str = ""
    goal_id: Optional[str] = None
    #: What today's value is made of, in words: who is counted, and how each stands.
    made_of: str = ""


class WaitingPrdIn(_Camel):
    """A PRD already in front of the product owner."""

    title: str
    summary: str = ""


class PastBetIn(_Camel):
    """12-30: what became of an earlier PRD's bet, once released."""

    title: str
    metric_id: str = ""
    metric: str = ""
    promised: str = ""
    happened: str = ""
    result: str = "cant_tell"
    #: What its builder said.
    report: str = ""


class OwnerSaidIn(_Camel):
    """12-30: what the product owner answered, about no one PRD."""

    asked: str
    answer: str
    on: str = ""


class BucketShares(_Camel):
    """Piece 8: each week's split (a setting people change on purpose; feedback never
    moves it)."""

    lane: float = 0.6
    emerging: float = 0.3
    wildcard: float = 0.1


class CandidateSignalIn(_Camel):
    """Piece 9: a signal of a candidate the owner liked, as ally-be stored it."""

    ref: str
    source: str
    source_ref: str
    note_id: Optional[str] = None
    seen_at: str
    quote: Optional[str] = None
    author_user_id: Optional[str] = None
    #: 12-25 (additive): the signal is a saved plan, which meets the bar by itself.
    plan: bool = False


class AnswerIn(_Camel):
    """12-25: what one person answered. It counts once, and not as a second source when
    they wrote a note the idea rests on."""

    question_id: str
    kind: AskKind
    question: str
    answer: str
    user_id: str
    name: Optional[str] = None
    at: str
    own_note: bool = False


class HeldClaimIn(_Camel):
    section: str
    text: str
    signal_refs: List[str] = Field(default_factory=list)


class HeldDraftIn(_Camel):
    summary: str = ""
    prd: Dict[str, str] = Field(default_factory=dict)
    claims: List[HeldClaimIn] = Field(default_factory=list)
    # 12-29: the rest of the page the product owner read, when it is written again.
    mini_prd: Optional[Dict[str, Any]] = None
    one_page: Optional[Dict[str, Any]] = None


class GoalOpportunityIn(_Camel):
    """01-01: why the product manager chose this: what a goal's review found."""

    #: The measure it serves: one of the request's `metrics`.
    measure_id: str
    who: str = ""
    need: str = ""
    cause: str = ""
    way: str = ""
    effect: str = ""
    effort: str = ""
    riskiest: str = ""
    against: str = ""
    #: What the product manager asks of the session.
    brief: str = ""
    why: str = ""


class CandidateIn(_Camel):
    """Piece 9: a 👍 candidate to draft (mode `draft_candidates`)."""

    draft_id: str
    theme_key: str
    title: str
    problem: str = ""
    bucket: str = "lane"
    lane_id: Optional[str] = None
    #: 12-25: a person picked it (the agent picks its own strongest too). None from an
    #: older ally-be: the run's `owner_chosen` says.
    picked: Optional[bool] = None
    signals: List[CandidateSignalIn] = Field(default_factory=list)
    #: 12-25: what people answered while it waited, and what was written before.
    answers: List[AnswerIn] = Field(default_factory=list)
    draft: Optional[HeldDraftIn] = None
    #: 12-29 (additive): it was proposed before and is written again on purpose, so
    #: having been proposed is no reason to drop it.
    again: bool = False
    #: What the product owner said when they sent it back.
    owner_comment: Optional[str] = None
    #: It comes from a goal's review, not from a note.
    opportunity: Optional[GoalOpportunityIn] = None


class RoleOverride(_Camel):
    """A role's live Skills Store text and models, when ally-be sends them."""

    prompt_code: Optional[str] = None
    system: Optional[str] = None
    model: Optional[str] = None
    backup_model: Optional[str] = None
    max_tokens: Optional[int] = None
    thinking_level: Optional[str] = None


class AskLimitsIn(_Camel):
    per_idea: int = 2
    per_run: int = 3


class EditIn(_Camel):
    section: str
    before: str = ""
    after: str = ""


class LessonOutcomeIn(_Camel):
    """One decided proposal: what the product owner said or changed. Neither: it was
    accepted as it was."""

    feedback: str = ""
    edited: List[EditIn] = Field(default_factory=list)


class LessonIn(_Camel):
    """12-25: something the drafter learned about writing. All but `check` came from a
    person, and win over it."""

    id: str
    text: str
    source: LessonFrom = Field(alias="from")
    #: Put back by a person: read, and never changed by the agent again.
    pinned: bool = False
    #: Not compared with the others yet.
    unchecked: bool = False
    #: What came of the proposals written with it; only when enough were decided since
    #: it was last looked at.
    outcomes: List[LessonOutcomeIn] = Field(default_factory=list)


class ExampleIn(_Camel):
    """12-25: a proposal the product owners accepted, and what they changed first."""

    title: str
    summary: str = ""
    prd: Dict[str, str] = Field(default_factory=dict)
    edited: List[EditIn] = Field(default_factory=list)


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
    #: 12-23 (additive): what the Hub's words mean and what makes an opportunity good,
    #: as Settings has them. Every role reads it; without it nothing is judged for fit.
    definitions: str = ""
    #: 12-25 (additive): the same words one by one (`bug`, `idea`, ...), for a check
    #: that asks about one of them. Empty: that check uses its own wording.
    definition_words: Dict[str, DefinitionWordIn] = Field(default_factory=dict)
    # Additive (see the module docstring).
    gateway_url: Optional[str] = None
    #: 01-01 (mode `candidates`): start from the goals. Absent: from the notes.
    manage: Optional[ManageIn] = None
    #: Run now: look at every input again, even with nothing new since the last run.
    fresh_look: bool = False
    prices: Dict[str, ModelPrice] = Field(default_factory=dict)
    roles: Dict[str, RoleOverride] = Field(default_factory=dict)
    tools: List[ToolDef] = Field(default_factory=list)
    #: 12-17: the decision-model checks on themes (decisions.py). On unless ally-be
    #: sends false; with no OpenRouter key they skip themselves.
    decision_checks: bool = True
    #: Pieces 8-9 (additive; an older ally-be sends none, and the run drafts as before):
    #: `drafts` (the weekly run writes drafts), `candidates` (it proposes one-card
    #: candidates instead) or `draft_candidates` (it drafts the 👍 ones it is sent).
    mode: Literal["drafts", "candidates", "draft_candidates"] = "drafts"
    #: 12-24 (additive): in `draft_candidates`, whether a person chose them. False: the
    #: agent picked its own strongest, so one that isn't a good opportunity is dropped.
    owner_chosen: bool = True
    goal_spec: GoalSpecIn = Field(default_factory=GoalSpecIn)
    max_candidates: int = 15
    #: 12-25 (additive): how many questions one draft asks people. None: the drafter
    #: decides, as before.
    question_limits: Optional[QuestionLimitsIn] = None
    #: 12-29 (additive): when sent, each draft gets a one-page PRD built on one of
    #: these, and the critic. Empty: drafts are as before.
    metrics: List[MetricIn] = Field(default_factory=list)
    #: 12-30 (additive): newest first; only with `metrics`.
    past_bets: List[PastBetIn] = Field(default_factory=list)
    #: 12-30 (additive): newest first, read by every write-up.
    owner_said: List[OwnerSaidIn] = Field(default_factory=list)
    #: Additive, only with `metrics`: a bet promises the number its own work moves, and
    #: only names the company metric. Off (an older ally-be): it promises the metric's.
    direct_result: bool = False
    #: Additive: what already waits, so one root cause gets one PRD.
    waiting_prds: List[WaitingPrdIn] = Field(default_factory=list)
    bucket_shares: BucketShares = Field(default_factory=BucketShares)
    #: How much one signal of each source counts when ranking (missing = 1.0).
    source_weights: Dict[str, float] = Field(default_factory=dict)
    #: Theme key -> `lane`, `emerging` or `out`: moves the owner confirmed (piece 10).
    theme_buckets: Dict[str, str] = Field(default_factory=dict)
    candidates: List[CandidateIn] = Field(default_factory=list)
    #: 12-25 (additive): None (an older ally-be): it never asks, and drops as before.
    ask_limits: Optional[AskLimitsIn] = None
    #: Off: still learned (and not repeated), but no writing step reads them.
    use_lessons: bool = True
    lessons: List[LessonIn] = Field(default_factory=list)
    removed_lessons: List[str] = Field(default_factory=list)
    examples: List[ExampleIn] = Field(default_factory=list)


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


class ChecklistItemOut(_Camel):
    """One criterion of the Opportunity case, as the reviewer judged its answer."""

    key: str
    met: bool
    #: One sentence for the product owner, when it is not met.
    why: str = ""


class ReviewerOut(_Camel):
    supported: bool
    not_duplicate: bool
    fits_strategy: bool
    notes: str = ""
    #: 12-23: how a proposal the product owner asked for doesn't fit the definitions.
    remark: Optional[str] = None
    #: The agent's own check against Settings' checklist (empty = no criteria sent).
    checklist: List[ChecklistItemOut] = Field(default_factory=list)


class MiniPrdOut(_Camel):
    """What the product owner reads beside the case answers, before accepting."""

    user_stories: List[str] = Field(default_factory=list)
    existing: List[str] = Field(default_factory=list)
    not_included: List[str] = Field(default_factory=list)


class DirectResultOut(_Camel):
    """The number the work itself moves (`GeneratorRunRequest.direct_result`)."""

    what: str
    unit: str = ""
    from_: Optional[float] = Field(default=None, alias="from")
    to: Optional[float] = None
    better: Literal["up", "down"]
    #: The signal that says today's number.
    source_ref: str = ""
    collect: str = ""


class BetOut(_Camel):
    build: str
    who: str
    metric_id: str
    from_: Optional[float] = Field(default=None, alias="from")
    to: Optional[float] = None
    by: str
    because: str
    because_refs: List[str] = Field(default_factory=list)
    collect: str = ""
    result: Optional[DirectResultOut] = None


class ObjectionOut(_Camel):
    text: str
    answer: str


class EffortOut(_Camel):
    size: Literal["small", "medium", "large"]
    why: str = ""


class ResultCheckOut(_Camel):
    kind: Literal["ab_test", "before_after"]
    why: str = ""
    how: str


class CriticOut(_Camel):
    """What the critic said of the version that passed, and which model it was."""

    model: Optional[str] = None
    believable: str = ""
    objection_answered: str = ""
    not_built: str = ""
    checkable: str = ""
    #: What it still wanted better after the one rewrite: the product owner sees it.
    open: List[str] = Field(default_factory=list)
    #: It doubts the bet itself, so the PRD is shown after the ones it believes.
    doubted: bool = False


class OnePageOut(_Camel):
    bet: BetOut
    objection: ObjectionOut
    effort: EffortOut
    sees: List[str] = Field(default_factory=list)
    check: ResultCheckOut
    critic: Optional[CriticOut] = None


class DoubtOut(_Camel):
    check: DoubtCheck
    text: str


class DraftOut(_Camel):
    theme_key: str
    title: str
    summary: str
    #: Piece 12: the type key it picked from the request's types, when any were sent.
    type_key: Optional[str] = None
    prd: Dict[str, str]
    #: Additive: an older ally-be ignores it.
    mini_prd: Optional[MiniPrdOut] = None
    #: 12-29 (additive): only when the run had `metrics`.
    one_page: Optional[OnePageOut] = None
    signals: List[SignalOut]
    claims: List[ClaimOut]
    questions: List[QuestionOut]
    reviewer: ReviewerOut
    exploration: bool = False
    #: Piece 9: the candidate row this draft was written for (mode `draft_candidates`).
    candidate_draft_id: Optional[str] = None
    #: Piece 8: its bucket and lane, recorded for learning, never shown to the owner.
    bucket: Optional[str] = None
    lane_id: Optional[str] = None
    #: 12-25: the doubts the product owner reads, by the check that raised each.
    doubts: List[DoubtOut] = Field(default_factory=list)
    #: 12-25: the lessons its writing steps read, so what became of it says how they do.
    lesson_ids: List[str] = Field(default_factory=list)


class WaitingForOut(_Camel):
    kind: AskKind
    #: What the agent understood, in one or two sentences.
    understood: Optional[str] = None
    #: What is missing, in plain words: the note says it if nobody answers.
    missing: str
    #: Answers (criterion keys) that are not sure yet.
    unsure: List[str] = Field(default_factory=list)


class HeldOut(_Camel):
    """12-25: an idea held to ask a person, with whatever is written so far."""

    candidate_draft_id: str
    title: str
    summary: str = ""
    prd: Dict[str, str] = Field(default_factory=dict)
    claims: List[ClaimOut] = Field(default_factory=list)
    signals: List[SignalOut] = Field(default_factory=list)
    questions: List[QuestionOut]
    waiting: WaitingForOut


class StoppedOut(_Camel):
    """12-25: an idea a person's answer ended. ally-be checks the item exists."""

    candidate_draft_id: str
    kind: StopKind
    question_id: str
    opportunity_code: Optional[str] = None


class LessonOut(_Camel):
    text: str
    source: LessonFrom = Field(alias="from")
    candidate_draft_id: Optional[str] = None
    #: Active lessons it merges or stands in for.
    replaces: List[str] = Field(default_factory=list)


class LessonChangeOut(_Camel):
    """12-25: active lessons (`ids`) the agent rewrote or merged into `text`, or with no
    `text` took off the list."""

    ids: List[str]
    #: People went `against` it, the problem came `again`, or two say the `same` or
    #: `clash`.
    kind: Literal["against", "again", "same", "clash"]
    text: Optional[str] = None
    #: How many of the decided proposals said so.
    count: int = 0
    of: int = 0


class CandidateOut(_Camel):
    """Piece 9: one candidate card. Code writes everything but `why` and `size`."""

    theme_key: str
    title: str
    problem: str
    #: Why it matters, in plain words (one sentence, the card writer's).
    why: str
    #: How big it is, in plain words, from the signals (the card writer's).
    size: str
    #: The evidence in one line, counted in code ("3 notes from 3 people, ...").
    evidence: str
    #: "Outside current strategy", "No one on the team has raised this yet".
    labels: List[str] = Field(default_factory=list)
    bucket: Literal["lane", "emerging", "wildcard"]
    lane_id: Optional[str] = None
    #: Its rank score within its bucket (stored for learning, never shown).
    score: float = 0.0
    signals: List[SignalOut]
    #: 01-01: what the goal's review found, for the session that works it out.
    opportunity: Optional[GoalOpportunityIn] = None


class WatchingOut(_Camel):
    theme_key: str
    summary: str
    missing: str


class NoteTopicOut(_Camel):
    """12-24: the people's notes one theme held, and what came of it in this run, so a
    note's page can say what happened to it. Counts only: ally-be writes the words."""

    theme_key: str
    title: str
    #: `evidence` (under the bar), `bug` (reads as one), `proposed`, or `other`.
    outcome: Literal["evidence", "bug", "proposed", "other"]
    #: What the bar still asks for (0 = met).
    need_notes: int = 0
    need_signals: int = 0
    note_ids: List[str]


class DroppedOut(_Camel):
    theme_key: str
    reason: str


class ReportOut(_Camel):
    inputs: Dict[str, Any] = Field(default_factory=dict)
    themes: List[Dict[str, Any]] = Field(default_factory=list)
    below_bar: List[Dict[str, Any]] = Field(default_factory=list)
    dropped: List[DroppedOut] = Field(default_factory=list)
    #: 12-31: what each PRD session did, step by step (session.py), by theme key.
    sessions: Dict[str, Dict[str, Any]] = Field(default_factory=dict)
    #: 01-01: the strategy page, each goal's review and the choice (manager.py).
    plan: Optional[Dict[str, Any]] = None


class SubmitDrafts(_Camel):
    run_id: str
    spend_usd: float
    drafts: List[DraftOut] = Field(default_factory=list)
    #: Piece 9: the weekly run's candidates (mode `candidates`).
    candidates: List[CandidateOut] = Field(default_factory=list)
    watching: List[WatchingOut] = Field(default_factory=list)
    #: 12-24 (additive): an older ally-be ignores it.
    note_topics: List[NoteTopicOut] = Field(default_factory=list)
    #: 12-25 (additive), only when the run had `ask_limits`.
    held: List[HeldOut] = Field(default_factory=list)
    stopped: List[StoppedOut] = Field(default_factory=list)
    lessons: List[LessonOut] = Field(default_factory=list)
    lesson_changes: List[LessonChangeOut] = Field(default_factory=list)
    lessons_looked_at: List[str] = Field(default_factory=list)
    report: ReportOut = Field(default_factory=ReportOut)

    def wire(self) -> Dict[str, Any]:
        return self.model_dump(by_alias=True, mode="json")

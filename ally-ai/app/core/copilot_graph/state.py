"""The Copilot graph's state (AF1-LOOP-DESIGN.md §4b). JSON-safe, like `AgentState`.

Never in state: run tokens and service keys (they ride in the runtime context), raw
end-user text, or keys of any kind.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, TypedDict

#: How far a step reaches (the tool registry's level, checked again in ally-be).
Level = Literal["look", "change_draft", "reaches_money", "approval"]

#: Levels that only an accepted card for this very step may carry out (hook 2).
CARD_LEVELS = frozenset({"change_draft", "reaches_money", "approval"})

StepStatus = Literal[
    "planned", "proposed", "done", "declined", "failed", "superseded", "refused"
]
CardStatus = Literal["waiting", "accepted", "declined", "superseded", "stale", "done"]


class Step(TypedDict, total=False):
    step_id: str
    tool: str
    args: Dict[str, Any]
    #: What the step changes, e.g. "field:greeting". Two cards on one target supersede.
    target: str
    level: Level
    status: StepStatus
    #: Times the step was re-proposed because its before-value changed (max 1).
    stale_rounds: int


class Card(TypedDict, total=False):
    confirmation_id: str
    step_id: str
    tool: str
    args: Dict[str, Any]
    target: str
    level: Level
    #: ally-be's hash of the target's value when the card was built.
    before_hash: str
    status: CardStatus
    #: The run that proposed it: with the step id, the idempotency key of its write.
    run_id: str


class OutwardLine(TypedDict, total=False):
    #: A fixed text's id in TEXTS-AF1.md; ally-be renders it in the builder's language.
    text_id: str
    values: Dict[str, Any]
    #: What backs the line: a receipt id, a card id or a fixed text (the claims hook).
    source: str


class Decision(TypedDict, total=False):
    confirmation_id: str
    accept: bool


class CopilotState(TypedDict, total=False):
    thread_id: str
    run_id: str
    #: The person's language for every outward line: en, hi, mr or hinglish.
    language: str
    #: This run's builder message, for `understand` (run-scoped).
    message: Optional[str]
    steps: List[Step]
    #: Every card this thread has proposed and what became of it. Thread-scoped: a card
    #: left waiting while another message ran can still be confirmed later.
    cards: List[Card]
    receipts: List[Dict[str, Any]]
    #: A Confirm that arrived as a new run, not as the resume of this card's interrupt.
    confirm: Optional[Decision]
    #: The card the run is deciding (set by approve or confirm).
    deciding: Optional[str]
    decision: Optional[Decision]
    outward: List[OutwardLine]
    hooks_log: List[Dict[str, Any]]
    #: SV3-48: the question the planner itself asked last turn and the request it
    #: was about (thread-scoped, one turn): "haan" or "16 seats" answers it, not a
    #: new request.
    last_ask: Optional[Dict[str, Any]]


#: Keys a new run starts empty; everything else belongs to the thread.
RUN_SCOPED_KEYS = (
    "confirm",
    "deciding",
    "decision",
    "outward",
    "hooks_log",
    "message",
)

"""ING-005 Inner state and disclosure gates: the model judges, the code decides.

A character's feelings are numbers between 0 and 1 (trust, anxiety, shame…).
After each counselor turn a model answers one question — how did that land? —
with one of the standard landings below, plus the character's next private
thought. Everything after that is plain code in an :class:`InnerState`: how
the landing moves each feeling, which **stage** the character is in, and when a
**gate** opens. A gate is something the character will not talk about until a
feeling (usually trust) reaches a level; once open it stays open. The actor is
only ever told what is open, so it cannot leak a secret early: it was never
told.

A roleplay subclasses :class:`InnerState` as a dataclass, one field per
feeling, and gives the effects, gates and stages. :class:`MindAgent` is the
warm-lane agent that asks the model and applies the answer, one turn at a time.
It reports the ``progress`` signal after every turn (:meth:`InnerState.outcome`)
and tags its activity with this ingredient's code, so runs can be compared
across roleplays.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import (
    Any,
    ClassVar,
    Dict,
    List,
    Literal,
    Mapping,
    Optional,
    Sequence,
    Tuple,
    Type,
)

from pydantic import BaseModel, Field, create_model

from app.core.roleplay_lab.activity import ActivityLog

CODE = "ING-005"
#: The ways a counselor turn can land, and how the activity log says it. A
#: roleplay gives every one an effect, so synthetic learners (ING-013) and the
#: report can count on the same six.
LANDINGS: Dict[str, str] = {
    "validating": "felt heard",
    "curious_open": "felt invited to say more",
    "neutral": "no change",
    "closed_or_rushed": "felt rushed",
    "advice_too_soon": "got advice too soon",
    "judging_or_dismissive": "felt judged",
}
NEUTRAL = "neutral"
THOUGHT_CHARS = 300


@dataclass(frozen=True)
class Gate:
    """Something the character keeps back until a feeling reaches a level."""

    key: str
    title: str
    #: Level of the gate feeling needed. Once open, it stays open.
    unlocks_at: float
    #: What the actor knows once it opens.
    content: str
    #: How the actor handles the topic while it is shut.
    deflection: str


@dataclass(frozen=True)
class Stage:
    """A named stretch of the gate feeling: from ``at`` up to the next stage."""

    name: str
    at: float


def clamp(value: float) -> float:
    return round(min(1.0, max(0.0, value)), 3)


class InnerState:
    """A character's inner state. Subclass it as a dataclass with one float
    field per name in ``FEELINGS``, plus ``thought: str``, ``unlocked:
    List[str]`` and ``landed_counts: Dict[str, int]``."""

    FEELINGS: ClassVar[Tuple[str, ...]] = ()
    #: Per landing, the change to each feeling, in ``FEELINGS`` order.
    EFFECTS: ClassVar[Mapping[str, Tuple[float, ...]]] = {}
    #: The feeling gates and stages are measured on.
    GATE_FEELING: ClassVar[str] = "trust"
    GATES: ClassVar[Tuple[Gate, ...]] = ()
    #: Lowest first; the first starts at 0.
    STAGES: ClassVar[Tuple[Stage, ...]] = ()
    #: What the character will talk about from the start.
    OPEN_TOPICS: ClassVar[str] = ""
    GUARDED_INTRO: ClassVar[str] = "There are things you are not ready to talk about."

    thought: str
    unlocked: List[str]
    landed_counts: Dict[str, int]

    def __init_subclass__(cls, **kwargs: Any) -> None:
        super().__init_subclass__(**kwargs)
        if cls.FEELINGS:
            check_design(cls)

    @property
    def gate_level(self) -> float:
        return getattr(self, self.GATE_FEELING)

    @property
    def stage(self) -> str:
        current = self.STAGES[0].name if self.STAGES else ""
        for stage in self.STAGES:
            if self.gate_level >= stage.at:
                current = stage.name
        return current

    def apply(self, landed: str, thought: Optional[str] = None) -> List[Gate]:
        """Move the feelings by how a turn landed; return the gates it opened.
        An unknown landing changes nothing but is still counted."""
        deltas = self.EFFECTS.get(landed, self.EFFECTS[NEUTRAL])
        for feeling, delta in zip(self.FEELINGS, deltas):
            setattr(self, feeling, clamp(getattr(self, feeling) + delta))
        self.landed_counts[landed] = self.landed_counts.get(landed, 0) + 1
        if thought and thought.strip():
            self.thought = thought.strip()[:THOUGHT_CHARS]
        opened = [
            g
            for g in self.GATES
            if g.key not in self.unlocked and self.gate_level >= g.unlocks_at
        ]
        self.unlocked.extend(g.key for g in opened)
        return opened

    def describe_feelings(self) -> str:
        """The feelings in the character's own terms, for the prompts. Every
        character words this differently, so each roleplay writes its own."""
        raise NotImplementedError

    def open_topics(self) -> str:
        extra = [g.content for g in self.GATES if g.key in self.unlocked]
        return " ".join([self.OPEN_TOPICS] + extra)

    def guarded_topics(self) -> str:
        shut = [g.deflection for g in self.GATES if g.key not in self.unlocked]
        if not shut:
            return ""
        return " ".join([self.GUARDED_INTRO] + shut)

    def snapshot(self) -> Dict[str, Any]:
        state: Dict[str, Any] = {f: getattr(self, f) for f in self.FEELINGS}
        state.update(stage=self.stage, unlocked=list(self.unlocked))
        return state

    def outcome(self) -> Dict[str, Any]:
        """The ``progress`` signal: how far the character got and how the
        counselor's turns landed, in numbers every roleplay shares."""
        return {
            "gateFeeling": self.GATE_FEELING,
            "level": self.gate_level,
            "stage": self.stage,
            "stageIndex": next(
                (i for i, s in enumerate(self.STAGES) if s.name == self.stage), 0
            ),
            "stagesTotal": len(self.STAGES),
            "secretsUnlocked": len(self.unlocked),
            "secretsTotal": len(self.GATES),
            "landed": dict(self.landed_counts),
        }

    def progress(self) -> Dict[str, Any]:
        """What the skills report shows of the character (ING-003)."""
        return {
            self.GATE_FEELING: self.gate_level,
            "stage": self.stage,
            "secretsUnlocked": [g.title for g in self.GATES if g.key in self.unlocked],
            "secretsTotal": len(self.GATES),
        }


def check_design(cls: Type[InnerState]) -> None:
    """Refuse an inner state whose numbers cannot work, when it is defined."""
    missing = set(LANDINGS) - set(cls.EFFECTS)
    if missing:
        raise ValueError(f"{cls.__name__}: no effect for {sorted(missing)}")
    for landed, deltas in cls.EFFECTS.items():
        if len(deltas) != len(cls.FEELINGS):
            raise ValueError(f"{cls.__name__}: {landed} needs one change per feeling")
    if cls.GATE_FEELING not in cls.FEELINGS:
        raise ValueError(f"{cls.__name__}: gate feeling {cls.GATE_FEELING!r}")
    levels = [s.at for s in cls.STAGES]
    if levels and (levels[0] != 0.0 or levels != sorted(levels)):
        raise ValueError(f"{cls.__name__}: stages must start at 0 and rise")
    if not all(0.0 < g.unlocks_at <= 1.0 for g in cls.GATES):
        raise ValueError(f"{cls.__name__}: a gate must open between 0 and 1")


def appraisal_schema(landings: Sequence[str]) -> Type[BaseModel]:
    """The answer the mind's model gives: one landing, a reason, a thought."""
    return create_model(
        "Appraisal",
        landed=(Literal[tuple(landings)], ...),  # type: ignore[valid-type]
        reason=(str, Field(default="", max_length=200)),
        thought=(str, Field(default="", max_length=THOUGHT_CHARS)),
    )


def format_transcript(
    turns: Sequence[Tuple[str, str]],
    *,
    character: str,
    learner: str = "Counselor",
    limit: int = 12,
) -> str:
    """The last ``limit`` turns as ``Name: words`` lines. A turn whose role is
    ``counselor`` is the learner's; any other is the character's."""
    lines = [
        f"{learner if role == 'counselor' else character}: {text}"
        for role, text in list(turns)[-limit:]
    ]
    return "\n".join(lines) or "(the call has just started)"


class MindAgent:
    """The warm-lane agent that keeps an :class:`InnerState` current.

    Subclass it and write :meth:`messages` (the appraisal prompt is the
    character's own). Appraisals run one at a time, in turn order, so a slow
    answer can never apply after a later one.
    """

    agent = "mind"

    def __init__(self, model: Any, log: ActivityLog, state: InnerState) -> None:
        self.model = model
        self.log = log
        self.state = state
        self.schema = appraisal_schema(list(LANDINGS))
        self._lock = asyncio.Lock()
        self.log.signal("progress", self.state.outcome())

    def messages(
        self, learner_turn: str, transcript: Sequence[Tuple[str, str]]
    ) -> List[Any]:
        raise NotImplementedError

    async def on_learner_turn(
        self, learner_turn: str, transcript: Sequence[Tuple[str, str]]
    ) -> None:
        async with self._lock:
            appraisal = await self.model.structured(
                self.schema, self.messages(learner_turn, transcript)
            )
            if appraisal is None:
                self.log.emit(
                    self.agent,
                    "missed",
                    "Could not read this turn; feelings unchanged.",
                    ingredient=CODE,
                )
                return
            opened = self.state.apply(appraisal.landed, appraisal.thought)
            summary = LANDINGS[appraisal.landed].capitalize()
            if appraisal.reason.strip():
                summary += f": {appraisal.reason.strip()}"
            self.log.emit(
                self.agent,
                "appraisal",
                summary,
                {
                    "landed": appraisal.landed,
                    "thought": self.state.thought,
                    **self.state.snapshot(),
                },
                ingredient=CODE,
            )
            for gate in opened:
                self.log.emit(
                    self.agent,
                    "unlock",
                    f"Ready to share: {gate.title.lower()}",
                    {
                        "secret": gate.key,
                        self.state.GATE_FEELING: self.state.gate_level,
                    },
                    ingredient=CODE,
                )
            self.log.signal("progress", self.state.outcome())


def reference() -> str:
    """The standard landings, for the Lab's Ingredients tab."""
    lines = [
        "## The six landings",
        "",
        "| Landing | The activity log says |",
        "|---|---|",
    ]
    lines += [f"| `{key}` | {label} |" for key, label in LANDINGS.items()]
    return "\n".join(lines)

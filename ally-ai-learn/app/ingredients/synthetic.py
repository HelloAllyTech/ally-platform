"""ING-013 Synthetic learners: counselors made of code, for checking a roleplay
before anyone plays it.

Each synthetic learner is a counseling style written as the landings its turns
would get (ING-005): the listener mostly lands as validating or curious, the
fixer jumps to advice. :func:`replay` plays one against a character's inner
state, with no model and no voice, in microseconds, and returns what happened:
the stage after every turn and the turn each gate opened.

That makes a roleplay's behaviour testable as plain promises, for example
"a fixer never hears Priya's secret" or "a good listener reaches her second
secret within eight turns". When a change to an ingredient or a roleplay
breaks one of those promises, a test fails before a learner notices.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from itertools import cycle, islice
from typing import Dict, List, Tuple

from app.ingredients.inner_state import LANDINGS, InnerState


@dataclass(frozen=True)
class SyntheticLearner:
    key: str
    name: str
    style: str
    #: The landings their turns get, repeated for as long as the call runs.
    pattern: Tuple[str, ...]

    def __post_init__(self) -> None:
        unknown = [p for p in self.pattern if p not in LANDINGS]
        if unknown or not self.pattern:
            raise ValueError(f"{self.key}: unknown landings {unknown}")

    def turns(self, n: int) -> List[str]:
        return list(islice(cycle(self.pattern), n))


LISTENER = SyntheticLearner(
    "listener",
    "The listener",
    "Asks open questions and reflects back what they hear. Rarely says anything "
    "that changes nothing.",
    ("curious_open", "validating", "validating", "neutral"),
)
WARMS_UP = SyntheticLearner(
    "warms-up",
    "Warms up slowly",
    "Starts with quick yes-or-no questions, then settles into listening.",
    ("closed_or_rushed", "closed_or_rushed", "neutral", "validating", "curious_open")
    + ("validating", "curious_open") * 4,
)
FIXER = SyntheticLearner(
    "fixer",
    "The fixer",
    "Kind, but jumps to advice: timetables, sleep, 'just talk to your parents'.",
    ("closed_or_rushed", "advice_too_soon", "validating", "advice_too_soon"),
)
RUSHER = SyntheticLearner(
    "rusher",
    "The rusher",
    "Works through a checklist of closed questions.",
    ("closed_or_rushed", "neutral"),
)
JUDGE = SyntheticLearner(
    "judge",
    "The judge",
    "Tells the caller that everyone goes through this and they should be tougher.",
    ("judging_or_dismissive", "advice_too_soon"),
)

LEARNERS: Tuple[SyntheticLearner, ...] = (LISTENER, WARMS_UP, FIXER, RUSHER, JUDGE)


@dataclass
class Replay:
    learner: str
    stages: List[str] = field(default_factory=list)
    #: Gate key -> the learner turn (from 1) it opened on.
    opened_on: Dict[str, int] = field(default_factory=dict)
    final: Dict[str, object] = field(default_factory=dict)

    @property
    def final_stage(self) -> str:
        return str(self.final.get("stage", ""))


def replay(state: InnerState, learner: SyntheticLearner, turns: int = 12) -> Replay:
    """Play ``learner`` for ``turns`` turns against a copy of ``state``."""
    state = copy.deepcopy(state)
    result = Replay(learner=learner.key)
    for number, landed in enumerate(learner.turns(turns), start=1):
        for gate in state.apply(landed):
            result.opened_on[gate.key] = number
        result.stages.append(state.stage)
    result.final = state.snapshot()
    return result


def reference() -> str:
    lines = [
        "## The learners",
        "",
        "| Learner | Style | Their turns land as (repeating) |",
        "|---|---|---|",
    ]
    for learner in LEARNERS:
        pattern = ", ".join(f"`{p}`" for p in learner.pattern)
        lines.append(f"| {learner.name} | {learner.style} | {pattern} |")
    return "\n".join(lines)

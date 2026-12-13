"""ING-007 Curveballs (draft): something that happens mid-call.

Real calls change direction: a parent walks in, a message arrives, the caller
remembers something. A curveball is one of those, declared in code: when it may
happen (not before a given turn, and only once the character reaches a stage)
and what changes (the character's next private thought, which the actor speaks
from). A :class:`CurveballDeck` plays each at most once, in order.

Draft: tested here, not yet used by a roleplay. The first roleplay that needs
one should use it, and so make it ready.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import List, Optional, Sequence

from app.ingredients.inner_state import InnerState


@dataclass(frozen=True)
class Curveball:
    key: str
    title: str
    #: What the character now has on their mind; the actor speaks from it.
    thought: str
    #: Not before this learner turn (counted from 1).
    after_turn: int = 1
    #: Only once the character has reached this stage, if given.
    at_stage: Optional[str] = None


class CurveballDeck:
    def __init__(self, curveballs: Sequence[Curveball]) -> None:
        keys = [c.key for c in curveballs]
        if len(keys) != len(set(keys)):
            raise ValueError("two curveballs share a key")
        self.curveballs = tuple(curveballs)
        self.played: List[str] = []

    def due(self, state: InnerState, learner_turn: int) -> Optional[Curveball]:
        """The next curveball to play now, if any. At most one per turn."""
        stages = [s.name for s in state.STAGES]
        for ball in self.curveballs:
            if ball.key in self.played or learner_turn < ball.after_turn:
                continue
            if ball.at_stage is not None and (
                ball.at_stage not in stages
                or stages.index(state.stage) < stages.index(ball.at_stage)
            ):
                continue
            return ball
        return None

    def play(self, state: InnerState, learner_turn: int) -> Optional[Curveball]:
        """Play the due curveball, if any: its thought becomes the character's."""
        ball = self.due(state, learner_turn)
        if ball is not None:
            self.played.append(ball.key)
            state.thought = ball.thought
        return ball

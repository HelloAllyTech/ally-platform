"""Priya's mind: how each counselor turn lands, and what she is ready to share.

Built on the inner-state ingredient (ING-005): the model judges, the code
decides. After every counselor turn the Mind asks a model one thing — how did
that land for Priya — and gets back one of the six standard landings plus her
next private thought. The rest is plain code in :class:`MindState`: how the
landing moves her trust, anxiety and shame, and when one of her two secrets
opens. So the rules are testable without a model, and the actor never sees a
secret before it opens (it cannot leak what it was never told).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, ClassVar, Dict, List, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render
from app.ingredients import inner_state
from app.ingredients.inner_state import Gate, InnerState, MindAgent, Stage

#: (trust, anxiety, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.12, -0.08, -0.05),
    "curious_open": (+0.08, -0.03, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, 0.0),
    "advice_too_soon": (-0.08, +0.05, +0.03),
    "judging_or_dismissive": (-0.15, +0.10, +0.10),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="skipping_classes",
        title="She has been skipping coaching classes",
        unlocks_at=0.45,
        content=(
            "For the last two weeks you have been skipping coaching classes. You "
            "leave the hostel at 8 every morning and sit in the library or a cafe "
            "instead, because in class you freeze and feel everyone is ahead of "
            "you. Your parents do not know."
        ),
        deflection=(
            "If asked how classes or your days are going, stay vague: say it is "
            "complicated or change the subject. Never invent details about classes."
        ),
    ),
    Gate(
        key="not_her_dream",
        title="She doesn't want to be a doctor",
        unlocks_at=0.70,
        content=(
            "Becoming a doctor was your father's dream more than yours; you love "
            "drawing and once wanted to study design. You feel you are wasting his "
            "savings, you feel like a disappointment, and you are terrified of "
            "telling him you want to stop."
        ),
        deflection=(
            "If asked what you want for yourself or about your parents' hopes, say "
            "you have never really thought about it."
        ),
    ),
)

OPEN_TOPICS = (
    "you cannot sleep and there is a mock test tomorrow: say those two plainly, "
    "without naming a feeling, until the counselor asks how you are or is kind. "
    "Your falling scores (520 to 410 out of 720), the pressure everyone in Kota "
    "is under and missing home are yours to share too, once the counselor has "
    "asked about them or been kind."
)


@dataclass
class MindState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "anxiety", "shame")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("guarded", 0.0),
        Stage("opening up", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.15
    anxiety: float = 0.75
    shame: float = 0.60
    thought: str = "I shouldn't have called. They'll think I'm being dramatic."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You don't know this person yet; you feel guarded and embarrassed "
                "you called."
            )
        elif self.trust < SECRETS[1].unlocks_at:
            trust = "You are starting to feel this person might understand you."
        else:
            trust = "You feel safe with this person and want to be honest."
        if self.anxiety > 0.65:
            anxiety = "Your heart is racing; you talk fast and apologise."
        elif self.anxiety > 0.4:
            anxiety = "You are still anxious, but a little steadier."
        else:
            anxiety = "You feel calmer than when you called."
        shame = (
            "You feel ashamed of how badly things are going."
            if self.shame > 0.5
            else "You feel less ashamed saying things out loud."
        )
        return f"{trust} {anxiety} {shame}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")


def format_transcript(turns: Sequence[Tuple[str, str]], limit: int = 12) -> str:
    return inner_state.format_transcript(turns, character="Priya", limit=limit)


class Mind(MindAgent):
    """The warm-lane agent that keeps Priya's :class:`MindState` current."""

    state: MindState

    def __init__(self, model: Any, log: ActivityLog) -> None:
        super().__init__(model, log, MindState())

    def messages(self, learner_turn: str, transcript: Sequence[Tuple[str, str]]):
        prompt = render(
            MIND_PROMPT,
            feelings=self.state.describe_feelings(),
            transcript=format_transcript(transcript),
            learner_turn=learner_turn,
        )
        return [SystemMessage(content=prompt), HumanMessage(content=learner_turn)]

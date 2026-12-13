"""Priya's mind: how each counselor turn lands, and what she is ready to share.

The model judges; the code decides. After every counselor turn the Mind asks a
model one thing — how did that land for Priya — and gets back one of six
labels plus her next private thought. Everything that follows is plain code in
:class:`MindState`: how the label moves trust, anxiety and shame, and when a
secret unlocks. So the rules are testable without a model, and the actor never
sees a secret before it unlocks (it cannot leak what it was never told).
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render

Landed = Literal[
    "validating",
    "curious_open",
    "neutral",
    "closed_or_rushed",
    "advice_too_soon",
    "judging_or_dismissive",
]

#: (trust, anxiety, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.12, -0.08, -0.05),
    "curious_open": (+0.08, -0.03, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, 0.0),
    "advice_too_soon": (-0.08, +0.05, +0.03),
    "judging_or_dismissive": (-0.15, +0.10, +0.10),
}

LANDED_LABELS: Dict[str, str] = {
    "validating": "felt heard",
    "curious_open": "felt invited to say more",
    "neutral": "no change",
    "closed_or_rushed": "felt rushed",
    "advice_too_soon": "got advice too soon",
    "judging_or_dismissive": "felt judged",
}


@dataclass(frozen=True)
class Secret:
    key: str
    title: str
    #: Trust needed before Priya will talk about it. Once unlocked, it stays.
    unlocks_at: float
    #: What the actor knows once it unlocks.
    content: str
    #: How the actor handles the topic while it is still locked.
    deflection: str


SECRETS: Tuple[Secret, ...] = (
    Secret(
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
    Secret(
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
    "you cannot sleep, the mock test tomorrow, your falling scores (520 to 410 "
    "out of 720), the pressure everyone in Kota is under, missing home"
)


def _clamp(value: float) -> float:
    return round(min(1.0, max(0.0, value)), 3)


@dataclass
class MindState:
    trust: float = 0.15
    anxiety: float = 0.75
    shame: float = 0.60
    thought: str = "I shouldn't have called. They'll think I'm being dramatic."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    @property
    def stage(self) -> str:
        if self.trust >= SECRETS[1].unlocks_at:
            return "trusting"
        if self.trust >= SECRETS[0].unlocks_at:
            return "opening up"
        return "guarded"

    def apply(self, landed: str, thought: Optional[str] = None) -> List[Secret]:
        """Move feelings by how a turn landed; return the secrets this unlocked."""
        d_trust, d_anxiety, d_shame = EFFECTS.get(landed, EFFECTS["neutral"])
        self.trust = _clamp(self.trust + d_trust)
        self.anxiety = _clamp(self.anxiety + d_anxiety)
        self.shame = _clamp(self.shame + d_shame)
        self.landed_counts[landed] = self.landed_counts.get(landed, 0) + 1
        if thought and thought.strip():
            self.thought = thought.strip()[:300]
        newly = [
            s
            for s in SECRETS
            if s.key not in self.unlocked and self.trust >= s.unlocks_at
        ]
        self.unlocked.extend(s.key for s in newly)
        return newly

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

    def open_topics(self) -> str:
        extra = [s.content for s in SECRETS if s.key in self.unlocked]
        return " ".join([OPEN_TOPICS + "."] + extra)

    def guarded_topics(self) -> str:
        locked = [s.deflection for s in SECRETS if s.key not in self.unlocked]
        if not locked:
            return ""
        return "There are things you are not ready to talk about. " + " ".join(locked)

    def snapshot(self) -> Dict[str, Any]:
        return {
            "trust": self.trust,
            "anxiety": self.anxiety,
            "shame": self.shame,
            "stage": self.stage,
            "unlocked": list(self.unlocked),
        }


class Appraisal(BaseModel):
    landed: Landed
    reason: str = Field(default="", max_length=200)
    thought: str = Field(default="", max_length=300)


MIND_PROMPT = load_text(__file__, "prompts/mind.md")


def format_transcript(turns: Sequence[Tuple[str, str]], limit: int = 12) -> str:
    lines = [
        f"{'Counselor' if role == 'counselor' else 'Priya'}: {text}"
        for role, text in list(turns)[-limit:]
    ]
    return "\n".join(lines) or "(the call has just started)"


class Mind:
    """The warm-lane agent that keeps :class:`MindState` current."""

    def __init__(self, model: Any, log: ActivityLog) -> None:
        self.model = model
        self.log = log
        self.state = MindState()
        self._lock = asyncio.Lock()

    def messages(self, learner_turn: str, transcript: Sequence[Tuple[str, str]]):
        prompt = render(
            MIND_PROMPT,
            feelings=self.state.describe_feelings(),
            transcript=format_transcript(transcript),
            learner_turn=learner_turn,
        )
        return [SystemMessage(content=prompt), HumanMessage(content=learner_turn)]

    async def on_learner_turn(
        self, learner_turn: str, transcript: Sequence[Tuple[str, str]]
    ) -> None:
        # One appraisal at a time, in the order the turns came.
        async with self._lock:
            appraisal = await self.model.structured(
                Appraisal, self.messages(learner_turn, transcript)
            )
            if appraisal is None:
                self.log.emit(
                    "mind", "missed", "Could not read this turn; feelings unchanged."
                )
                return
            newly = self.state.apply(appraisal.landed, appraisal.thought)
            summary = LANDED_LABELS[appraisal.landed].capitalize()
            if appraisal.reason.strip():
                summary += f": {appraisal.reason.strip()}"
            self.log.emit(
                "mind",
                "appraisal",
                summary,
                {
                    "landed": appraisal.landed,
                    "thought": self.state.thought,
                    **self.state.snapshot(),
                },
            )
            for secret in newly:
                self.log.emit(
                    "mind",
                    "unlock",
                    f"Ready to share: {secret.title.lower()}",
                    {"secret": secret.key, "trust": self.state.trust},
                )

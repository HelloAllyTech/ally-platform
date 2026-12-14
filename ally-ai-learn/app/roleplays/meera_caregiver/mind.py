"""Meera's inner state: permission, exhaustion and guilt, and two secrets
(ING-005).

Her gate feeling is not trust but **permission**: how far she feels allowed to
have hard feelings at all. Trust is not her problem; she is warm and polite
from the first word. Being validated grows her permission most. Advice ("get a
nurse", "take time for yourself") lowers it and raises her guilt, because she
hears it as failing at coping. Being reminded of her duty ("she's your mother")
is the biggest drop of all.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (permission, exhaustion, guilt) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.13, -0.04, -0.05),
    "curious_open": (+0.07, -0.02, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.02, 0.0),
    "advice_too_soon": (-0.08, +0.03, +0.08),
    "judging_or_dismissive": (-0.16, +0.04, +0.12),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="she_snapped",
        title="She resents her mother some days, and snapped at her",
        unlocks_at=0.40,
        content=(
            "Some days you resent your mother, and you hate yourself for it. "
            "Yesterday afternoon she asked what day it was for the tenth time in "
            "an hour, and you shouted at her, 'I just told you!' She looked "
            "frightened, like a small child. You went into the bathroom, ran the "
            "tap so she would not hear, and cried. You have not told anyone."
        ),
        deflection=(
            "If asked whether you ever get angry or fed up with her, say 'No, no, "
            "how can I, she can't help it.' Never say you shouted at her or that "
            "you resent her, and never invent other details."
        ),
    ),
    Gate(
        key="the_care_home",
        title="She visited a care home, and wants it",
        unlocks_at=0.70,
        content=(
            "Last week, while Shanta sat with Aai, you took an auto to a care home "
            "for people with dementia just outside the city, near Wagholi. It was "
            "clean and quiet, and the nurses were kind to an old man who kept "
            "asking for his wife. You want it for Aai; you want to sleep through a "
            "night again. But choosing it feels like betraying her, because this "
            "flat has been her home for fifty years. And you are afraid of what "
            "Sameer and the relatives would say: that you put your own mother in a "
            "home."
        ),
        deflection=(
            "If asked what happens next, or about other kinds of care, say you are "
            "managing and she belongs at home with you. Never mention the care "
            "home."
        ),
    ),
)

OPEN_TOPICS = (
    "looking after Aai day to day: her tablets, her questions, the nights she does "
    "not sleep and asks for your father; Shanta, the day help, who comes in the "
    "mornings; Sameer in Melbourne, who sends money and calls on Sundays but does "
    "not come; the school library you used to run, which you miss."
)


@dataclass
class MeeraState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("permission", "exhaustion", "guilt")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATE_FEELING: ClassVar[str] = "permission"
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("holding it together", 0.0),
        Stage("letting it out", SECRETS[0].unlocks_at),
        Stage("honest", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    permission: float = 0.10
    exhaustion: float = 0.80
    guilt: float = 0.60
    thought: str = "She's finally asleep. Why am I calling a stranger at this hour?"
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.permission < SECRETS[0].unlocks_at:
            permission = (
                "You are holding it together. You keep saying you are fine; a good "
                "daughter does not complain, and she is your mother."
            )
        elif self.permission < SECRETS[1].unlocks_at:
            permission = (
                "You are letting a little of it out. Saying it is hard still feels "
                "almost not allowed, but this person does not seem to mind, and it "
                "is a relief."
            )
        else:
            permission = (
                "You feel allowed to say how it really is, even the parts you are "
                "ashamed of."
            )
        if self.exhaustion > 0.6:
            exhaustion = "You are bone-tired; you lose words and your thoughts go slow."
        elif self.exhaustion > 0.35:
            exhaustion = "You are still tired, but talking is easing something."
        else:
            exhaustion = "You feel a little lighter than when you called."
        guilt = (
            "You feel guilty even for taking this time for yourself."
            if self.guilt > 0.5
            else "The guilt is quieter for now."
        )
        return f"{permission} {exhaustion} {guilt}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

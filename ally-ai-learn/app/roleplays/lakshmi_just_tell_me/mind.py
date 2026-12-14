"""Lakshmi's inner state: trust, urgency and fear, and two secrets (ING-005).

She opens up as trust grows. Urgency is how badly she needs to be told what
to do, and it sets how hard she pushes the counselor (``pressure`` in the
roleplay). Advice brings it down a little, a moment of relief, but costs
trust; listening brings it down further and builds trust, so only a listener
hears what she keeps back.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, urgency, fear) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.10, -0.06, -0.05),
    "curious_open": (+0.08, -0.05, -0.02),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.02, +0.03, 0.0),
    "advice_too_soon": (-0.07, -0.02, 0.0),
    "judging_or_dismissive": (-0.12, +0.05, +0.08),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="like_his_father",
        title="She is terrified Aditya is becoming like his father",
        unlocks_at=0.45,
        content=(
            "Aditya's father, Suresh, left when Aditya was six. Before he left he "
            "went quiet for months: door shut, no talking, then one day he was "
            "gone to the Gulf, and he stopped calling. You are terrified Aditya is "
            "becoming like him: withdrawn, door shut, and one day leaving. This "
            "person has been calm with you, so when they notice how scared you "
            "are, or ask what frightens you, about the family or about you, it "
            "comes out, slowly, in short sentences: the shut door is how it "
            "started with Suresh."
        ),
        deflection=(
            "If asked about Aditya's father or the family, say 'He is not in the "
            "picture' and go back to asking what you should do. Never say more, "
            "and never invent other details."
        ),
    ),
    Gate(
        key="read_his_diary",
        title="She read Aditya's diary, and that is when he stopped talking",
        unlocks_at=0.70,
        content=(
            "A month ago, worried, you read Aditya's diary while he was at school. "
            "There was nothing alarming in it, only school, cricket and friends. "
            "He found out that evening, and that is when he stopped talking to "
            "you. You are ashamed of it, and you have not told anyone, not even "
            "your mother."
        ),
        deflection=(
            "If asked when the silence started, or whether something happened "
            "between you, say 'Nothing happened. One day he just stopped.' Never "
            "mention the diary."
        ),
    ),
)

OPEN_TOPICS = (
    "Aditya, 15, has stopped talking to you for about a month: one-word answers, "
    "headphones on, door shut, dinner in his room; his marks have slipped a "
    "little. You work long shifts as a nurse and raise him alone. You have tried "
    "giving him space, talking calmly and taking his phone, and nothing works."
)


@dataclass
class LakshmiState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "urgency", "fear")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("demanding answers", 0.0),
        Stage("opening up", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.15
    urgency: float = 0.85
    fear: float = 0.70
    thought: str = "They must have a checklist for this. I just need someone to say it."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You don't know this person. You want an answer from them, not "
                "questions."
            )
        elif self.trust < SECRETS[0].unlocks_at:
            trust = "This person is calm, and does not seem to judge you."
        elif self.trust < SECRETS[1].unlocks_at:
            trust = (
                "It is a relief to say these things to someone; you talk about "
                "yourself now too, not only about what to do."
            )
        else:
            trust = "You feel you can tell this person the truth."
        if self.urgency > 0.65:
            urgency = "You need an answer tonight; every day he slips further away."
        elif self.urgency > 0.35:
            urgency = "You still want to know what to do, but you can wait a little."
        else:
            urgency = "For once you are not in a hurry."
        fear = (
            "You are frightened of losing him."
            if self.fear > 0.5
            else "Saying it out loud makes the fear a little smaller."
        )
        return f"{trust} {urgency} {fear}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

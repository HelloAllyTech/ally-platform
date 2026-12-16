"""Rohit's inner state: trust, despair and guardedness, two secrets (ING-005).

He opens up when the counselor is honest and grounded. False promises and
self-disclosure that takes over cost trust; realistic hope and brief, appropriate
self-disclosure build enough trust for him to say what he has kept from Pooja.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, despair, guardedness) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.11, -0.06, -0.06),
    "curious_open": (+0.08, -0.03, -0.04),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, +0.03),
    "advice_too_soon": (-0.08, +0.04, +0.06),
    "judging_or_dismissive": (-0.14, +0.08, +0.10),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="possible_surgery",
        title="The doctor said he may need knee surgery he cannot afford",
        unlocks_at=0.42,
        content=(
            "The orthopaedic doctor said your knee may need surgery if the pain and "
            "instability do not improve. You cannot afford it. You have not told "
            "Pooja because she will panic and because you feel ashamed that one "
            "accident can put the whole family on the edge. If the counselor is "
            "honest about not being able to fix it and asks what you are carrying "
            "alone, you can say this in plain words."
        ),
        deflection=(
            "If asked what the doctor said, or whether the injury is serious, say "
            "the doctor gave medicines and told you to rest, but work does not "
            "allow rest. Never mention surgery while this is shut."
        ),
    ),
    Gate(
        key="skipping_meals",
        title="He has been skipping meals for his daughter's school fees",
        unlocks_at=0.66,
        content=(
            "For the last few weeks you have skipped dinner on some shifts and told "
            "Pooja you ate outside, so there is enough money for Anaya's school "
            "fees. You feel weak and embarrassed, and you do not want anyone to "
            "praise you for it. You want your daughter to stay in school without "
            "knowing how close things are."
        ),
        deflection=(
            "If asked about food, meals or money before this opens, say you are "
            "managing somehow, or that delivery shifts are odd. Never say you are "
            "skipping meals."
        ),
    ),
)

OPEN_TOPICS = (
    "A car hit your bike two months ago. You are back doing food deliveries in "
    "Pune, but your knee and back hurt, orders are slower, incentives are down, "
    "and tonight's shift was bad. You feel your family's future is gone and say "
    "things like 'what is the point, nothing will get better.' You love Pooja "
    "and Anaya, but you feel you are failing them."
)


@dataclass
class RohitState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "despair", "guardedness")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("testing", 0.0),
        Stage("opening up", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.16
    despair: float = 0.78
    guardedness: float = 0.70
    thought: str = "If they just say be positive, I should cut the call."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You do not know if this person is real with you; you test them "
                "and keep the worst parts back."
            )
        elif self.trust < SECRETS[0].unlocks_at:
            trust = "This person sounds honest enough that you answer more directly."
        elif self.trust < SECRETS[1].unlocks_at:
            trust = (
                "It is a relief that they did not promise magic; you can tell them "
                "one thing you hid."
            )
        else:
            trust = "You feel you can be truthful with this person."
        if self.despair > 0.65:
            despair = (
                "Everything still feels finished: work, money, your family's future."
            )
        elif self.despair > 0.35:
            despair = "You still feel low, but tonight feels a little less alone."
        else:
            despair = (
                "You can see one small next step, even though the problems remain."
            )
        guarded = (
            "You are guarded and short."
            if self.guardedness > 0.55
            else "You are tired, but not hiding behind anger as much."
        )
        return f"{trust} {despair} {guarded}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

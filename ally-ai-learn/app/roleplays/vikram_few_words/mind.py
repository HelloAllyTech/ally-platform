"""Vikram's inner state: openness, stress and shame, and two secrets (ING-005).

He opens up as his openness grows, not as trust does, and he is slow to open:
a good listener needs about six turns for the first secret and eleven for the
second. How long he speaks is set from the same openness (``reply_length`` in
the roleplay), so the more open he is, the more he says.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (openness, stress, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.08, -0.05, -0.05),
    "curious_open": (+0.06, -0.02, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.02, +0.03, 0.0),
    "advice_too_soon": (-0.06, +0.05, +0.04),
    "judging_or_dismissive": (-0.12, +0.06, +0.10),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="moneylender",
        title="He borrowed from a moneylender, and hasn't told his wife",
        unlocks_at=0.45,
        content=(
            "After the claim was rejected, you borrowed two lakh rupees from a "
            "private moneylender in the market to restock before the festival "
            "season, at five percent a month. You have not told Rekha; she thinks "
            "the wholesaler gave you credit. The interest eats most of what the "
            "shop makes, and the next payment is due in ten days."
        ),
        deflection=(
            "If asked how you are paying for new stock, or about money, say "
            "'Managing. Somehow.' Never mention the moneylender or the loan, and "
            "never invent other details."
        ),
    ),
    Gate(
        key="failed_his_father",
        title="He feels he failed his father, and sits in the shop at night",
        unlocks_at=0.70,
        content=(
            "Your father started with a handcart and built the shop over thirty "
            "years. You feel you have failed him: what he built in thirty years, "
            "you lost in one night. You are not sleeping. Most nights, after Rekha "
            "is asleep, you go and sit in the dark shop until two or three. You "
            "have told no one."
        ),
        deflection=(
            "If asked about your father, say he built the shop and leave it there. "
            "If asked how you are sleeping, say 'Okay. Fine.' Never say where you "
            "go at night."
        ),
    ),
)

OPEN_TOPICS = (
    "the flood ruined almost all the stock in the shop, the insurance claim was "
    "rejected because the policy did not cover the storeroom, business is slow, "
    "and your wife Rekha made you call."
)


@dataclass
class VikramState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("openness", "stress", "shame")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATE_FEELING: ClassVar[str] = "openness"
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("few words", 0.0),
        Stage("talking", SECRETS[0].unlocks_at),
        Stage("open", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    openness: float = 0.10
    stress: float = 0.75
    shame: float = 0.60
    thought: str = "Rekha will not let it go. What is the use of talking."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.openness < 0.25:
            openness = (
                "You did not want this call. You don't know this person, and "
                "talking will not bring the stock back."
            )
        elif self.openness < SECRETS[0].unlocks_at:
            openness = "This person is patient. You don't mind them."
        elif self.openness < SECRETS[1].unlocks_at:
            openness = "It is easier to talk than you thought it would be."
        else:
            openness = "You can tell this person things you have told no one."
        if self.stress > 0.6:
            stress = "Your head is heavy with numbers: the losses, the payments."
        elif self.stress > 0.35:
            stress = "The weight is still there, but a little lighter."
        else:
            stress = "For now, you feel a little steadier."
        shame = (
            "You feel small, a man who could not protect his father's shop."
            if self.shame > 0.5
            else "Saying it out loud does not make you feel as small as you feared."
        )
        return f"{openness} {stress} {shame}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

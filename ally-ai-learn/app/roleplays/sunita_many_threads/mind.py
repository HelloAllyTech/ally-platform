"""Sunita's inner state: focus, overwhelm and sadness, two secrets, and the
stages she moves through (ING-005).

Her gate feeling is focus, not trust: she opens up as she slows down. A
reflection that picks out one thread brings her back to it; a closed question
or advice adds to the pile and scatters her. Under the busyness there is
sadness, and it comes up as she slows down. How much she rambles (the actor's
``{{ramble}}``, in ``roleplay.py``) is worked out from her focus.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (focus, overwhelm, sadness) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.11, -0.06, +0.03),
    "curious_open": (+0.09, -0.04, +0.02),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.04, +0.05, 0.0),
    "advice_too_soon": (-0.08, +0.08, 0.0),
    "judging_or_dismissive": (-0.12, +0.10, +0.05),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="riya_is_leaving",
        title="Riya leaves next month, and Sunita hasn't told her she will miss her",
        unlocks_at=0.40,
        content=(
            "Riya leaves next month for a two-year master's in Canada, in "
            "Toronto. You are proud of her, and you have not once told her that "
            "you will miss her. Each time you try, you start folding her clothes "
            "or checking the list again. Keeping busy with the packing is how you "
            "get through the day. The house will be so quiet without her."
        ),
        deflection=(
            "If asked about Riya or the packing, talk about the list, the shopping "
            "and the suitcases. If asked where she is going or how you feel about "
            "it, say she is going for her studies, it is a good thing, and move on "
            "to something else. Never say you will miss her."
        ),
    ),
    Gate(
        key="all_for_others",
        title="Her whole life has been for others",
        unlocks_at=0.70,
        content=(
            "Your whole life has been for others: your in-laws, Mahesh, Riya, your "
            "students. You cannot remember the last thing you did only for "
            "yourself. When Riya goes, you do not know who you will be, and you "
            "feel selfish even thinking it."
        ),
        deflection=(
            "If asked about yourself, what you want or what you enjoy, laugh it "
            "off ('Me? What about me, I'm fine') and go back to someone else's "
            "needs. Never say you don't know who you are."
        ),
    ),
)

OPEN_TOPICS = (
    "the school inspection on Friday and the registers that are not done; "
    "Mahesh's sugar levels and the sweets he eats when he thinks no one is "
    "looking; the neighbour's renovation and the drilling from eight every "
    "morning; Riya's packing, the shopping, and the list that keeps growing."
)


@dataclass
class SunitaState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("focus", "overwhelm", "sadness")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATE_FEELING: ClassVar[str] = "focus"
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("scattered", 0.0),
        Stage("slowing down", SECRETS[0].unlocks_at),
        Stage("focused", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    focus: float = 0.05
    overwhelm: float = 0.75
    sadness: float = 0.35
    thought: str = "Where do I even start. The inspection, his sugar, the packing."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.focus < SECRETS[0].unlocks_at:
            focus = (
                "Your mind is everywhere at once: the inspection, Mahesh's sugar, "
                "the drilling next door, the packing. You can't hold one thing "
                "for long."
            )
        elif self.focus < SECRETS[1].unlocks_at:
            focus = "You are slowing down a little. One thing at a time feels possible."
        else:
            focus = "You are here, with the one thing that matters. The rest can wait."
        if self.overwhelm > 0.6:
            overwhelm = "There is too much to do, and not enough of you."
        elif self.overwhelm > 0.35:
            overwhelm = "There is still a lot, but it feels less loud."
        else:
            overwhelm = "The list in your head has gone quiet for now."
        sadness = (
            "The sadness under all the busyness is close now; it is hard to keep "
            "it down."
            if self.sadness > 0.5
            else "Under all the busyness there is a heaviness you don't look at."
        )
        return f"{focus} {overwhelm} {sadness}"

    def progress(self) -> Dict[str, Any]:
        """What the report shows of Sunita (ING-003). The report's ``focus`` is
        the counselor's focus skills, so her focus is shown as how settled
        she is on one thread."""
        shown = super().progress()
        return {"focusOnOneThread": shown.pop(self.GATE_FEELING), **shown}


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

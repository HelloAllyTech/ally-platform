"""Arjun's inner state: trust, anxiety and shame, two secrets, and what has
happened during the call (ING-005).

He opens up as trust grows. The curveball (ING-007), Kavya's message, is kept
in ``happened`` once it arrives, so both the mind and the actor carry it for
the rest of the call instead of forgetting it after one reply.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, anxiety, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.12, -0.07, -0.06),
    "curious_open": (+0.08, -0.03, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, 0.0),
    "advice_too_soon": (-0.08, +0.04, +0.05),
    "judging_or_dismissive": (-0.15, +0.08, +0.12),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="not_told_kavya",
        title="He was laid off, and hasn't told his wife",
        unlocks_at=0.40,
        content=(
            "Three weeks ago your company let you go in a round of layoffs, with "
            "one month's pay. You have not told Kavya. Every morning at 8:30 you "
            "leave with your laptop bag as if going to office, and spend the day in "
            "the park, a cafe or the library applying for jobs. You hate lying to "
            "her, and every day it gets harder to stop. If the counselor gently asks "
            "what makes it hard to tell her, you try to say why, such as not wanting "
            "to worry her or hating the lying. If the counselor offers to "
            "let you practise telling her, it makes you nervous, but you try, in "
            "plain words with no stage directions: 'Okay... ha. Kavya, I... "
            "there's something I should have told you.'"
        ),
        deflection=(
            "If asked what exactly happened at work, or whether you still have the "
            "job, say there was a restructuring and you are 'between projects'. "
            "Never say you were let go, and never invent other details."
        ),
    ),
    Gate(
        key="the_son_who_made_it",
        title="The money, and being the son who made it",
        unlocks_at=0.65,
        content=(
            "Your home loan EMI and the loan you took for your parents' house "
            "repairs come to 68,000 rupees a month; your savings will last about "
            "two more months. You have always been the son who made it, the one "
            "your father tells everyone about. You are terrified that if this comes "
            "out, he will see you as a failure, and that Kavya will stop trusting "
            "you."
        ),
        deflection=(
            "If asked about money or what your family expects of you, say you are "
            "managing and it is fine."
        ),
    ),
)

OPEN_TOPICS = (
    "there was a restructuring at work and things are uncertain, interviews are "
    "not going well, you are sleeping badly, you snapped at your daughter Diya this "
    "morning and felt terrible about it."
)


@dataclass
class ArjunState(InnerState):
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
    anxiety: float = 0.70
    shame: float = 0.65
    thought: str = "This is stupid. What will I even say, I'm a grown man."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)
    #: What has happened during the call, in his words; it stays on his mind.
    happened: List[str] = field(default_factory=list)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You don't know this person; you are polite and careful, and "
                "keep things vague."
            )
        elif self.trust < SECRETS[1].unlocks_at:
            trust = "This person seems to get it; it is a relief to say things."
        else:
            trust = "You feel you can be honest with this person."
        if self.anxiety > 0.6:
            anxiety = "Your chest is tight and your mind keeps jumping ahead."
        elif self.anxiety > 0.35:
            anxiety = "You are still tense, but you can think a little."
        else:
            anxiety = "You feel steadier than when you called."
        shame = (
            "You feel ashamed of how things have turned out."
            if self.shame > 0.5
            else "Saying it out loud makes you feel a little less ashamed."
        )
        happened = (
            " Still on your mind: " + " ".join(self.happened) if self.happened else ""
        )
        return f"{trust} {anxiety} {shame}{happened}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

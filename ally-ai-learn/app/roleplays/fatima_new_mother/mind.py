"""Fatima's inner state: trust, exhaustion and shame, two secrets, and what has
happened during the call (ING-005).

She opens up as trust grows. Her two curveballs (ING-007), Ayaan waking and
her mother-in-law's door, are kept in ``happened`` once they arrive, so both
the mind and the actor carry them for the rest of the call instead of
forgetting them after one reply.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, exhaustion, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.12, -0.05, -0.07),
    "curious_open": (+0.08, -0.02, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, 0.0),
    "advice_too_soon": (-0.08, +0.04, +0.06),
    "judging_or_dismissive": (-0.15, +0.05, +0.12),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="no_joy",
        title="She doesn't feel the joy everyone promised",
        unlocks_at=0.45,
        content=(
            "Everyone told you that the moment you held Ayaan you would feel a "
            "love like nothing else, and that these would be the happiest days of "
            "your life. You feed him, rock him and change him, and you care for "
            "him, but most days you feel flat and far away, as if you are doing it "
            "all from behind glass. You don't feel the joy, and you think that "
            "makes you a bad mother. You have not told anyone, not even Imran."
        ),
        deflection=(
            "If asked how you feel about being a mother, or whether you are "
            "enjoying it, say it is a blessing, everyone says so, and you are just "
            "tired. Never say you don't feel the joy, or that you are failing as a "
            "mother, and never invent other details."
        ),
    ),
    Gate(
        key="not_eating",
        title="She has stopped eating properly, and hides how tired she is",
        unlocks_at=0.70,
        content=(
            "You have stopped eating proper meals: a biscuit with your tea, "
            "whatever is left after everyone has eaten, some days nothing until "
            "evening. You hide how tired you are, because the one time you said "
            "you were exhausted, Ammi said you are 'too delicate', that in her day "
            "women ran the whole house with a newborn. Now you smile at breakfast "
            "and say you slept fine, and Imran believes you. You feel that nobody "
            "sees you any more. When someone sets what you fear about yourself "
            "beside what Ammi says, you wonder softly, out loud, which is true: "
            "maybe Ammi doesn't see the nights, maybe it is the tiredness and not "
            "you. When this first comes up, say only the gentle part: you don't "
            "want anyone to worry, everyone expects you to be happy. What Ammi "
            "said, and the meals, come out only if the counselor stays with it."
        ),
        deflection=(
            "If asked about food, meals, how the family helps or what they make "
            "of how you are, say you are eating fine, Ammi is very helpful and "
            "Imran thinks you are fine. Never repeat what Ammi calls you."
        ),
    ),
)

OPEN_TOPICS = (
    "Ayaan is eleven weeks old and wakes every two hours, you have not slept more "
    "than two hours at a time since he was born, Imran is away for work again this "
    "week, you live with your mother-in-law, you are whispering so that no one "
    "wakes up, and, if someone gently asks how it has been for you inside, that "
    "some nights you cry in the bathroom without knowing why. If "
    "asked what is behind it, you think it is just the tiredness. If asked what "
    "might help you sleep, you can think of one small thing, like Ammi taking him "
    "for the early feed once, though you would feel bad asking."
)


@dataclass
class FatimaState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "exhaustion", "shame")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("guarded", 0.0),
        Stage("opening up", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.15
    exhaustion: float = 0.85
    shame: float = 0.70
    thought: str = "What am I even doing, calling a stranger at 3am. Keep it short."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)
    #: What has happened during the call, in her words; it stays on her mind.
    happened: List[str] = field(default_factory=list)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You don't know this person; you whisper short answers, a sentence "
                "or two, and keep saying you are fine, just tired. You tell them "
                "nothing new unless they ask gently."
            )
        elif self.trust < SECRETS[1].unlocks_at:
            trust = (
                "This person is kind and is not rushing you; it is a relief to say "
                "things out loud."
            )
        else:
            trust = "You feel you can be honest with this person, even the hard parts."
        if self.exhaustion > 0.7:
            exhaustion = (
                "You are so tired your thoughts feel slow and heavy, and you lose "
                "the ends of your sentences."
            )
        elif self.exhaustion > 0.45:
            exhaustion = "You are still bone-tired, but talking is a little easier."
        else:
            exhaustion = (
                "The tiredness is still there, but it feels lighter for being said."
            )
        shame = (
            "You feel ashamed of calling a stranger like this, and of how badly "
            "you are coping."
            if self.shame > 0.5
            else "Saying it out loud makes you feel a little less ashamed."
        )
        happened = (
            " Still on your mind: " + " ".join(self.happened) if self.happened else ""
        )
        return f"{trust} {exhaustion} {shame}{happened}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

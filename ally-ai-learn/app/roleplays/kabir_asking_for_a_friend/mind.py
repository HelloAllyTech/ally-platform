"""Kabir's inner state: trust, fear and shame, two secrets, and the stages he
moves through (ING-005).

He opens up as trust grows. Until the first secret opens he talks about "my
friend"; the actor's frame (in ``roleplay.py``) is worked out from what has
opened here.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Optional, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, fear, shame) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.10, -0.06, -0.07),
    "curious_open": (+0.08, -0.03, 0.0),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, 0.0),
    "advice_too_soon": (-0.08, +0.05, +0.04),
    "judging_or_dismissive": (-0.15, +0.06, +0.12),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="the_friend_is_me",
        title="The friend is him",
        unlocks_at=0.40,
        content=(
            "There is no friend: it is you. For about three weeks, some boys in "
            "your class have been posting edited photos of you in the class group "
            "chat, like your face stuck on a crying baby, or you dropping a catch "
            "with 'butter fingers' written on it, and the others send laughing "
            "reactions. Last week they removed you from the group, so now you only "
            "hear what they say from others. You said 'my friend' because you "
            "could not say it was you."
        ),
        deflection=(
            "If asked whether the friend is really you, say no, it is your friend, "
            "and get a little flustered. Never say it is you, and never invent a "
            "name for him."
        ),
    ),
    Gate(
        key="skipping_school",
        title="He has stopped going to school, and his parents think he is sick",
        unlocks_at=0.70,
        content=(
            "For the last three days you have not gone to school. You told your "
            "mother you had a stomach ache, and she believed you; your parents "
            "think you are sick. You have also stopped going to cricket practice, "
            "which you used to love, and you have not told the coach why. You feel "
            "bad for lying to them, and you dread going back."
        ),
        deflection=(
            "If asked about school, cricket or how things are at home, say "
            "everything is normal. Never say you have stopped going."
        ),
    ),
)

OPEN_TOPICS = (
    "what is happening to your friend: for a few weeks some boys in your class "
    "have been posting edited photos of him in the class group chat, like his face "
    "stuck on a crying baby, or a photo of him dropping a catch with 'butter "
    "fingers' written on it, and the others send laughing reactions. He doesn't "
    "know what to do, and you want to know what he should do."
)

#: His thought on the turn the first secret opens.
OWN_UP = "Okay. Enough with the friend thing. Just tell them it's me."


@dataclass
class KabirState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "fear", "shame")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("asking for a friend", 0.0),
        Stage("it's me", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.10
    fear: float = 0.65
    shame: float = 0.70
    thought: str = "What if they laugh too. Just ask the question and cut the call."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def apply(self, landed: str, thought: Optional[str] = None) -> List[Gate]:
        """As every state does; and on the turn he decides it is him, that is
        what he is thinking, so his next reply says it."""
        opened = super().apply(landed, thought)
        if any(g.key == SECRETS[0].key for g in opened):
            self.thought = OWN_UP
        return opened

    def open_topics(self) -> str:
        """Once he has said it is him, the story is his own, not his friend's."""
        if SECRETS[0].key not in self.unlocked:
            return super().open_topics()
        return " ".join(g.content for g in self.GATES if g.key in self.unlocked)

    def describe_feelings(self) -> str:
        if self.trust < 0.25:
            trust = (
                "You don't know this person. You are testing them, ready to say "
                "'never mind' and cut the call."
            )
        elif self.trust < SECRETS[1].unlocks_at:
            trust = (
                "This person seems okay; they are not laughing. It is a relief to "
                "say some of it."
            )
        else:
            trust = "You feel you can tell this person the real stuff."
        if self.fear > 0.55:
            fear = "Your stomach is in knots and you keep thinking about tomorrow."
        elif self.fear > 0.3:
            fear = "You are still jumpy, but calmer than when you called."
        else:
            fear = "You feel calmer than you have in days."
        shame = (
            "You feel embarrassed even talking about this."
            if self.shame > 0.5
            else "Saying it out loud makes it feel a bit less embarrassing."
        )
        return f"{trust} {fear} {shame}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

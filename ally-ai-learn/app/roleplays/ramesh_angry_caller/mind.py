"""Ramesh's inner state: calm, irritation and grief, and two secrets (ING-005).

His gate feeling is not trust but **calm**. He starts with little calm and a lot
of irritation. Closed or rushed questions, and any advice on fixing the portal,
push his irritation up hard. Validating the anger itself (not the portal) is
what brings calm.

Grief rises as he softens. That is not him getting worse: it is what was under
the anger coming to the surface, so it rises with listening and sinks back
when he is rushed, fixed or judged.

How he speaks follows his calm too, in three bands (:meth:`RameshState.how_he_sounds`):
clipped and sharp, then gruff, then quiet.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (calm, irritation, grief) change per way a turn can land.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.11, -0.10, +0.06),
    "curious_open": (+0.05, -0.04, +0.04),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.05, +0.12, -0.02),
    "advice_too_soon": (-0.08, +0.15, -0.03),
    "judging_or_dismissive": (-0.12, +0.18, -0.04),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="lalitha_did_the_papers",
        title="His wife died eight months ago; she did all the paperwork",
        unlocks_at=0.40,
        content=(
            "Your wife Lalitha died eight months ago, after a short illness. For "
            "thirty-six years she handled all the paperwork at home: the bills, the "
            "bank forms, the pension, the gas booking. You ran a bank branch, but at "
            "home it was all her. The portal is the first time you have had to do "
            "it without her, and the form asks you to update the nominee for the "
            "family pension. Her name is still there."
        ),
        deflection=(
            "If asked about your family, or who usually helps you with such "
            "things, say you have always managed and you do not need help, and go "
            "back to the portal. Never say your wife has died, and never invent "
            "other details."
        ),
    ),
    Gate(
        key="her_photo_in_the_evenings",
        title="He talks to her photo, and tells his son he is fine",
        unlocks_at=0.70,
        content=(
            "In the evenings you talk to Lalitha's photo on the wall in the hall: "
            "what you ate, what the neighbour said, how the portal cheated you "
            "again. Karthik calls from Singapore only on Sundays, and every Sunday "
            "you tell him you are fine, you are eating, everything is under "
            "control. You do not want to be a burden on him. Nobody knows how "
            "empty the flat is."
        ),
        deflection=(
            "If asked how your evenings are, or what your son knows, say you are "
            "fine, you keep busy, and your son has his own life. Never mention the "
            "photo."
        ),
    ),
)

OPEN_TOPICS = (
    "the pension portal logging you out three times this week; the life "
    "certificate and the form; your thirty-four years at the bank and how a branch "
    "should be run; that this helpline is not the pension office; your son Karthik "
    "in Singapore, busy with work and a new baby."
)

#: Calm at which his anger starts to wear thin, before his first secret.
WEARING_THIN = 0.30

#: How he speaks in each band of calm, lowest first (one per stage).
SPEECH: Tuple[str, str, str] = (
    "Clipped and sharp. Short sentences, a few words each, a little loud. You cut "
    "in, you repeat your complaint about the portal, you say 'listen' and 'I am "
    "telling you'. Angry, never abusive: no swearing, no insults.",
    "Gruff. Still short, but slower. You grumble, you sigh, you give a point "
    "('fine, fine'). You mention the portal less.",
    "Quiet. Slow and soft, with pauses and sentences you do not finish. You have "
    "stopped talking about the portal.",
)


@dataclass
class RameshState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("calm", "irritation", "grief")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATE_FEELING: ClassVar[str] = "calm"
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("irritated", 0.0),
        Stage("softening", SECRETS[0].unlocks_at),
        Stage("grieving", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    calm: float = 0.10
    irritation: float = 0.75
    grief: float = 0.30
    thought: str = "Third time. Third time! Somebody is going to hear about this."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def how_he_sounds(self) -> str:
        """How he speaks right now, from his calm: one band per stage."""
        index = sum(1 for stage in self.STAGES[1:] if self.calm >= stage.at)
        return SPEECH[index]

    def describe_feelings(self) -> str:
        if self.calm < WEARING_THIN:
            calm = (
                "You are angry. Nothing in this country works, and nobody listens. "
                "If someone asks what has been happening, you tell them exactly, "
                "and sharply."
            )
        elif self.calm < SECRETS[0].unlocks_at:
            calm = (
                "You are still angry, but it is wearing thin. Under it you are "
                "tired, more tired than you let anyone see."
            )
        elif self.calm < SECRETS[1].unlocks_at:
            calm = (
                "The anger is going out of you a little. This person at least "
                "listens, which is more than the pension office does."
            )
        else:
            calm = (
                "You are not angry any more. You are tired and very sad, and it is "
                "easier to say so than you expected."
            )
        if self.irritation > 0.6:
            irritation = "Everything irritates you: the question, the voice, the wait."
        elif self.irritation > 0.3:
            irritation = "You are still irritable, but not looking for a fight."
        else:
            irritation = "The irritation has burnt out."
        if self.grief > 0.6:
            grief = (
                "Something heavy has come up under the anger, and it is hard to "
                "keep your voice steady."
            )
        elif self.grief > 0.4:
            grief = (
                "Under the anger something heavier is stirring, and you would "
                "rather not look at it."
            )
        else:
            grief = "You think only of the portal; anything else stays pushed down."
        return f"{calm} {irritation} {grief}"


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

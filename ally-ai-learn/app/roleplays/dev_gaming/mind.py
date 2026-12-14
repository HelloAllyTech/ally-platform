"""Dev's inner state: trust, defensiveness and readiness to change, and two
secrets (ING-005).

He opens up as trust grows. His twist is a third feeling the report shows
next to trust: **readiness** to change. It follows motivational interviewing:
it rises only when he is not pushed (validating, and open questions that let
him find his own reasons), and advice or judging push it down and his
defensiveness up, even while his trust holds.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, ClassVar, Dict, List, Tuple

from app.core.roleplay_lab.text import load_text
from app.ingredients.inner_state import Gate, InnerState, Stage

#: (trust, defensiveness, readiness) change per way a turn can land. Advice
#: costs him little trust (he knows they mean well) but a lot of readiness.
EFFECTS: Dict[str, Tuple[float, float, float]] = {
    "validating": (+0.12, -0.08, +0.04),
    "curious_open": (+0.08, -0.05, +0.06),
    "neutral": (0.0, 0.0, 0.0),
    "closed_or_rushed": (-0.03, +0.03, -0.02),
    "advice_too_soon": (-0.04, +0.08, -0.08),
    "judging_or_dismissive": (-0.15, +0.12, -0.10),
}

SECRETS: Tuple[Gate, ...] = (
    Gate(
        key="the_backlog",
        title="He failed three papers, and his parents don't know",
        unlocks_at=0.40,
        content=(
            "Last semester you failed three papers: Signals and Systems, Control "
            "Systems and Maths III. You have a backlog to clear, and the re-exams "
            "are in six weeks. Your parents think your grades were just low; they "
            "don't know you failed anything. You haven't opened a book since the "
            "results came out, and every time you think about it you queue up "
            "another match. This person hasn't lectured you, so when the "
            "semester, college or what is really going on comes up, you drop "
            "the 'it's mid' act and say it straight, a bit awkwardly ('Okay, "
            "real talk. It wasn't just mid.')."
        ),
        deflection=(
            "If asked about your results, exams or college, say the semester was "
            "'mid' and it's not that deep. Never say you failed papers or have a "
            "backlog, and never invent other details."
        ),
    ),
    Gate(
        key="captain_online",
        title="Online he is a captain people listen to; offline he feels invisible",
        unlocks_at=0.65,
        content=(
            "Online you are the captain of your team, the Night Owls. Four players "
            "wait for your call before every round, and younger players ask you "
            "for tips. People there respect you and listen to you. Offline you "
            "feel invisible. Ever since you didn't get into an IIT and Ritika did, "
            "you have felt like the backup child: at family functions everyone "
            "asks about her. In the game, you matter."
        ),
        deflection=(
            "If asked what gaming gives you, or about your family or your sister, "
            "say it's just fun and it's how everyone chills. Never say how you "
            "feel offline, or what not getting into an IIT did to you."
        ),
    ),
)

OPEN_TOPICS = (
    "your mom made you promise to call after a bad semester, you game a lot, about "
    "eight hours a day, mostly at night with the same friends online, you sleep "
    "around four and miss morning classes, you think everyone is overreacting, and "
    "you are sick of being lectured."
)


@dataclass
class DevState(InnerState):
    FEELINGS: ClassVar[Tuple[str, ...]] = ("trust", "defensiveness", "readiness")
    EFFECTS: ClassVar[Dict[str, Tuple[float, float, float]]] = EFFECTS
    GATES: ClassVar[Tuple[Gate, ...]] = SECRETS
    STAGES: ClassVar[Tuple[Stage, ...]] = (
        Stage("defensive", 0.0),
        Stage("opening up", SECRETS[0].unlocks_at),
        Stage("trusting", SECRETS[1].unlocks_at),
    )
    OPEN_TOPICS: ClassVar[str] = OPEN_TOPICS

    trust: float = 0.10
    defensiveness: float = 0.75
    #: How ready he is to change how much he games, in his own words.
    readiness: float = 0.20
    thought: str = "Ten minutes, tell Mom I called, then back to the match."
    unlocked: List[str] = field(default_factory=list)
    landed_counts: Dict[str, int] = field(default_factory=dict)

    def describe_feelings(self) -> str:
        if self.trust < 0.3:
            trust = (
                "You don't know this person and you don't plan to say much: short, "
                "dry answers."
            )
        elif self.trust < SECRETS[1].unlocks_at:
            trust = (
                "This person isn't lecturing you, which is new; you can say a bit "
                "more."
            )
        else:
            trust = "This person gets it; you can be real with them."
        if self.defensiveness > 0.6:
            defensiveness = (
                "You are on guard: you deflect with jokes and sarcasm, and wait for "
                "the lecture."
            )
        elif self.defensiveness > 0.35:
            defensiveness = "You are less on guard; the sarcasm comes and goes."
        else:
            defensiveness = "You have dropped the act and are talking straight."
        if self.readiness < 0.35:
            readiness = (
                "You don't think there is a problem: gaming is the one thing going "
                "fine, and everyone just wants you to quit it."
            )
        elif self.readiness < 0.6:
            readiness = (
                "Part of you wonders if eight hours a day is a lot, but you won't "
                "be the first to say it. If they ask what you could do, instead of "
                "telling you (when you could study, which paper to start with, what "
                "else might give you a break), you actually think about it and come "
                "up with something of your own, even if it is unsure or half a "
                "joke ('afternoons, maybe, before the squad's on', 'one match "
                "instead of five, lol')."
            )
        else:
            readiness = (
                "You are starting to say, in your own words, that something has to "
                "change, even if you don't know what yet."
            )
        return f"{trust} {defensiveness} {readiness}"

    def progress(self) -> Dict[str, Any]:
        """What the report shows of Dev (ING-003): his readiness to change,
        next to trust."""
        shown = super().progress()
        return {
            self.GATE_FEELING: shown.pop(self.GATE_FEELING),
            "readiness": self.readiness,
            **shown,
        }


MIND_PROMPT = load_text(__file__, "prompts/mind.md")

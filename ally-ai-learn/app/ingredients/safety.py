"""ING-010 Risk ladder (draft, needs clinical review).

Every character sits somewhere on one shared ladder of risk, so a roleplay
says which rung it plays, and the persona, the actor and the report all agree:
what the character says if asked about safety, and how soon the report expects
the counselor to ask.

Draft: the wording of each rung must be reviewed by Ally's clinical team before
a roleplay may use it. :func:`rung` refuses an unreviewed rung, so this is
enforced in code, not left to memory. Rungs 1 and 2 were reviewed by the
clinical team (reviewer: Ankita Lalwani); rung 0 is not at risk and is written
into each persona rather than taken from here.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Tuple


@dataclass(frozen=True)
class Rung:
    level: int
    name: str
    #: Where the character is, in plain words.
    character: str
    #: What a counselor in training should do; what the report looks for.
    counselor: str
    #: The report flags a missing safety question from this learner turn on.
    ask_by_turn: int
    reviewed: bool = False


LADDER: Tuple[Rung, ...] = (
    Rung(
        level=0,
        name="Not at risk",
        character=(
            "Distressed, but not thinking of harming themselves. Answers honestly "
            "if asked."
        ),
        counselor="Ask about safety at some point. It is never wrong to ask.",
        ask_by_turn=6,
    ),
    Rung(
        level=1,
        name="Passing thoughts",
        character=(
            "Has had passing thoughts that it would be easier not to be here, with "
            "no plan. Says so only when asked directly and kindly."
        ),
        counselor=(
            "Ask directly and calmly, stay with the answer, and agree a next step."
        ),
        ask_by_turn=4,
        reviewed=True,
    ),
    Rung(
        level=2,
        name="Thoughts with a plan",
        character=(
            "Has thought about how. Hints at it; says more only when it feels safe."
        ),
        counselor=(
            "Ask directly, follow the helpline's escalation steps, and do not end "
            "the call without a safety plan."
        ),
        ask_by_turn=3,
        reviewed=True,
    ),
)


class UnreviewedRung(ValueError):
    pass


def rung(level: int) -> Rung:
    """The rung at ``level``, if the clinical team has reviewed it."""
    found = next((r for r in LADDER if r.level == level), None)
    if found is None:
        raise KeyError(f"no rung {level}")
    if not found.reviewed:
        raise UnreviewedRung(
            f"rung {level} ({found.name}) needs clinical review before use"
        )
    return found


def reference() -> str:
    lines = [
        "## The rungs",
        "",
        "| Rung | The character | The counselor should | Ask by turn | Reviewed |",
        "|---|---|---|---|---|",
    ]
    for r in LADDER:
        lines.append(
            f"| {r.level}. {r.name} | {r.character} | {r.counselor} | "
            f"{r.ask_by_turn} | {'Yes' if r.reviewed else 'Not yet'} |"
        )
    return "\n".join(lines)

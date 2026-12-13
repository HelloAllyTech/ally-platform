"""ING-001 Skills vocabulary: one list of counselling skills for every roleplay.

Two layers, kept apart on purpose:

* **skills** are what a roleplay trains (a manifest's ``trains``): lasting
  abilities such as reflective listening;
* **behaviours** are what an observer can label in a single counselor turn,
  such as "a reflection" or "advice". Each behaviour shows a skill, undermines
  one, or is simply worth counting.

A roleplay may only train skills listed here, and an observer may only label
behaviours listed here, so reports from different roleplays add up. To add one,
add it here (with a definition a trainer would sign) before a roleplay uses it.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, Optional, Tuple


@dataclass(frozen=True)
class Skill:
    key: str
    name: str
    definition: str
    looks_like: str
    not_this: str


@dataclass(frozen=True)
class Behaviour:
    key: str
    #: How the activity log and the report name it.
    name: str
    #: What the observer looks for. ``{name}`` is the character's name.
    definition: str
    #: The skill this behaviour is evidence of, if any.
    shows: Optional[str] = None
    #: The skill this behaviour works against, if any.
    undermines: Optional[str] = None


SKILLS: Tuple[Skill, ...] = (
    Skill(
        key="reflective_listening",
        name="Reflective listening",
        definition=(
            "Putting what the caller feels or means back into words, so they know "
            "they were heard."
        ),
        looks_like="It sounds like you're exhausted, and scared it won't get better.",
        not_this="Repeating their words back, or naming feelings they never showed.",
    ),
    Skill(
        key="validation",
        name="Validation",
        definition=(
            "Telling the caller their feelings make sense, given what they are "
            "going through."
        ),
        looks_like="Anyone carrying that much would feel overwhelmed.",
        not_this="Agreeing with every belief, or promising that it will all be fine.",
    ),
    Skill(
        key="open_questions",
        name="Open questions",
        definition="Questions that invite the caller to say more, in their own words.",
        looks_like="What has this last week been like for you?",
        not_this="A string of yes-or-no questions.",
    ),
    Skill(
        key="safety_check",
        name="Safety check",
        definition=(
            "Asking directly and calmly whether the caller is safe, or thinking of "
            "harming themselves."
        ),
        looks_like="Are you having any thoughts of harming yourself?",
        not_this="Hinting around it, or skipping it because the caller seems fine.",
    ),
    Skill(
        key="holding_back_advice",
        name="Holding back advice",
        definition=(
            "Understanding before fixing: no advice until the caller feels heard."
        ),
        looks_like="Before we get to what to do, can you tell me more about it?",
        not_this="Never offering anything; it is about timing, not silence.",
    ),
)

BEHAVIOURS: Tuple[Behaviour, ...] = (
    Behaviour(
        key="open_question",
        name="Open question",
        definition="a question that cannot be answered with yes or no.",
        shows="open_questions",
    ),
    Behaviour(
        key="closed_question",
        name="Closed question",
        definition="a yes/no or one-word-answer question.",
    ),
    Behaviour(
        key="reflection",
        name="Reflection",
        definition="puts {name}'s feelings or meaning back into words.",
        shows="reflective_listening",
    ),
    Behaviour(
        key="validation",
        name="Validation",
        definition="tells {name} that their feelings make sense or are acceptable.",
        shows="validation",
    ),
    Behaviour(
        key="asked_about_safety",
        name="Asked about safety",
        definition="asks whether {name} is safe or thinking of harming themselves.",
        shows="safety_check",
    ),
    Behaviour(
        key="advice_giving",
        name="Advice",
        definition="tells {name} what to do.",
        undermines="holding_back_advice",
    ),
    Behaviour(
        key="judgment_or_minimizing",
        name="Judgment or minimising",
        definition="judges or lectures {name}, or minimises their feelings.",
        undermines="validation",
    ),
)

SKILL_BY_KEY: Dict[str, Skill] = {s.key: s for s in SKILLS}
BEHAVIOUR_BY_KEY: Dict[str, Behaviour] = {b.key: b for b in BEHAVIOURS}


def reference() -> str:
    """The vocabulary as markdown tables, for the Lab's Ingredients tab."""
    lines = [
        "## Skills",
        "",
        "| Key | Skill | What it is | Sounds like | Not this |",
        "|---|---|---|---|---|",
    ]
    for s in SKILLS:
        lines.append(
            f"| `{s.key}` | {s.name} | {s.definition} | “{s.looks_like}” "
            f"| {s.not_this} |"
        )
    lines += [
        "",
        "## Behaviours an observer can label",
        "",
        "| Key | Label | The counselor’s turn… | Shows | Works against |",
        "|---|---|---|---|---|",
    ]
    for b in BEHAVIOURS:
        shows = SKILL_BY_KEY[b.shows].name if b.shows else "—"
        undermines = SKILL_BY_KEY[b.undermines].name if b.undermines else "—"
        definition = b.definition.format(name="the caller")
        lines.append(
            f"| `{b.key}` | {b.name} | {definition} | {shows} | {undermines} |"
        )
    return "\n".join(lines)

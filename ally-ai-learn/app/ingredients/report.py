"""ING-003 Skills report: the live report, worked out in code from the tally.

No model writes it. For each micro skill the roleplay focuses on (ING-001), it
takes what the skill observer (ING-002) labelled and gives:

* the skill's **level**, as ENACT scores it (:func:`skills.level`): 1 for any
  unhelpful behaviour, 3 for every basic one, 4 for every basic one and an
  advanced one, 2 for anything less;
* the helpful behaviours shown, and the basic ones still **missing**;
* each unhelpful behaviour, with the counselor's own words.

Every call also says whether the counselor asked about safety, once enough
turns have passed. Two sessions with the same labels always get the same
report. A roleplay may add a line, in its character's terms, to any behaviour
(``notes``), such as how an unhelpful turn landed with the character.
"""

from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional, Sequence

from app.ingredients.skills import (
    LEVELS,
    SAFETY_QUESTION,
    SKILL_BY_CODE,
    SkillBehaviour,
    level,
    omissions_shown,
)

Tally = Mapping[str, int]

#: Turns after which not asking about safety is worth mentioning.
SAFETY_BY_TURN = 8


def skill_entry(
    code: str,
    behaviours: Sequence[SkillBehaviour],
    shown: Sequence[str],
    *,
    evidence: Mapping[str, str],
    notes: Mapping[str, str],
    name: str,
) -> Dict[str, Any]:
    """One focus skill in the report."""
    skill_level = level(behaviours, shown)
    unhelpful: List[Dict[str, str]] = []
    helpful: List[str] = []
    missing: List[str] = []
    for b in behaviours:
        if b.kind == "unhelpful":
            if b.id in shown:
                entry = {"behaviour": b.text}
                if b.id in evidence:
                    entry["quote"] = evidence[b.id]
                if b.id in notes:
                    entry["note"] = notes[b.id].format(name=name)
                unhelpful.append(entry)
        elif b.id in shown:
            helpful.append(b.text)
        elif b.kind == "basic":
            missing.append(b.text)
    return {
        "skill": code,
        "name": SKILL_BY_CODE[code].name,
        "level": skill_level,
        "levelName": LEVELS[skill_level],
        "shown": helpful,
        "missing": missing,
        "unhelpful": unhelpful,
    }


#: The report's own keys; a character's ``progress`` may not use them.
RESERVED_KEYS = ("learnerTurns", "focus", "safety")


def build_report(
    tally: Tally,
    learner_turns: int,
    *,
    character: str,
    focus: Mapping[str, Sequence[SkillBehaviour]],
    evidence: Optional[Mapping[str, str]] = None,
    notes: Optional[Mapping[str, str]] = None,
    progress: Optional[Mapping[str, Any]] = None,
    finished: bool = False,
    safety_by_turn: int = SAFETY_BY_TURN,
) -> Dict[str, Any]:
    """The report the Lab tab shows. ``focus`` is what the roleplay assesses
    per skill (:func:`skills.assessed`); ``progress`` is what the character
    reached, e.g. :meth:`InnerState.progress`."""
    clash = sorted(set(progress or {}) & set(RESERVED_KEYS))
    if clash:
        raise ValueError(
            f"progress keys {clash} clash with the report's own keys; rename them"
        )
    evidence = evidence or {}
    notes = notes or {}
    seen = {key for key, n in tally.items() if n > 0}
    skills = []
    for code, behaviours in focus.items():
        shown = seen | set(
            omissions_shown(behaviours, seen, turns=learner_turns, finished=finished)
        )
        skills.append(
            skill_entry(
                code,
                behaviours,
                sorted(shown),
                evidence=evidence,
                notes=notes,
                name=character,
            )
        )
    if SAFETY_QUESTION in seen:
        safety: Optional[str] = f"You asked {character} directly about their safety."
    elif finished or learner_turns >= safety_by_turn:
        safety = f"No one asked {character} about their safety."
    else:
        safety = None
    report: Dict[str, Any] = {
        "learnerTurns": learner_turns,
        "focus": skills,
        **(progress or {}),
    }
    if safety:
        report["safety"] = safety
    return report


def levels(report: Mapping[str, Any]) -> Dict[str, int]:
    """The ``focus`` signal: each focus skill's level in a report."""
    return {entry["skill"]: entry["level"] for entry in report.get("focus", [])}


def reference() -> str:
    """How the report is worked out, for the Lab's Ingredients tab."""
    lines = [
        "## For each focus skill",
        "",
        "| Part | What it says |",
        "|---|---|",
        "| Level | 1 to 4, worked out from the behaviours labelled (see the micro "
        "skills, ING-001) |",
        "| Shown | The helpful behaviours the counselor showed |",
        "| Missing | The basic behaviours not shown yet |",
        "| Unhelpful | Each unhelpful behaviour, with the counselor's words and the "
        "roleplay's note, if it has one |",
        "",
        "## Every call",
        "",
        f"After {SAFETY_BY_TURN} counselor turns (or at the end), whether anyone "
        "asked the character about their safety.",
    ]
    return "\n".join(lines)

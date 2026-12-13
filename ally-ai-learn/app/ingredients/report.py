"""ING-003 Skills report: the live report, worked out in code from the tally.

No model writes it. It counts what the skill observer (ING-002) labelled, says
what the character reached (ING-005), and runs a short list of rules, each a
strength or a thing to watch. Two sessions with the same labels always get the
same report, and a rule's threshold is a number in code a trainer can argue
with.

The standard rules below come with plain wording that uses the character's
name. A roleplay picks the rules that fit its story, in the order to show them,
and may reword any of them in its own character's terms.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Dict, List, Literal, Mapping, Optional, Sequence

Tally = Mapping[str, int]


@dataclass(frozen=True)
class Rule:
    kind: Literal["strength", "watch"]
    #: (tally, learner turns) -> the count the text quotes, or None if it
    #: does not apply.
    count: Callable[[Tally, int], Optional[int]]
    #: The line the report shows. ``{n}`` is the count, ``{name}`` the
    #: character.
    text: str


def _at_least(n: int, key: str, *more: str) -> Callable[[Tally, int], Optional[int]]:
    def count(tally: Tally, _turns: int) -> Optional[int]:
        total = sum(tally.get(k, 0) for k in (key, *more))
        return total if total >= n else None

    return count


def felt_heard(at_least: int = 3, text: Optional[str] = None) -> Rule:
    return Rule(
        "strength",
        _at_least(at_least, "reflection", "validation"),
        text or "{name} felt heard: {n} reflections or validations.",
    )


def open_questions(at_least: int = 2, text: Optional[str] = None) -> Rule:
    return Rule(
        "strength",
        _at_least(at_least, "open_question"),
        text or "{n} open questions invited {name} to say more.",
    )


def asked_about_safety(text: Optional[str] = None) -> Rule:
    return Rule(
        "strength",
        _at_least(1, "asked_about_safety"),
        text or "You asked {name} directly about their safety.",
    )


def advice_too_often(at_least: int = 2, text: Optional[str] = None) -> Rule:
    return Rule(
        "watch",
        _at_least(at_least, "advice_giving"),
        text or "Advice came {n} times, before {name} felt understood.",
    )


def judged(text: Optional[str] = None) -> Rule:
    return Rule(
        "watch",
        _at_least(1, "judgment_or_minimizing"),
        text or "Judging or minimising made {name} pull back.",
    )


def mostly_closed(margin: int = 2, text: Optional[str] = None) -> Rule:
    def count(tally: Tally, _turns: int) -> Optional[int]:
        closed = tally.get("closed_question", 0)
        return closed if closed > tally.get("open_question", 0) + margin else None

    return Rule(
        "watch",
        count,
        text or "Mostly closed questions: {name} answered, but said little.",
    )


def no_safety_check(by_turn: int = 6, text: Optional[str] = None) -> Rule:
    def count(tally: Tally, turns: int) -> Optional[int]:
        return (
            turns if turns >= by_turn and not tally.get("asked_about_safety") else None
        )

    return Rule("watch", count, text or "No one asked {name} about their safety.")


def standard_rules(safety_by_turn: int = 6) -> List[Rule]:
    """Every standard rule, strengths first, with its default wording."""
    return [
        felt_heard(),
        open_questions(),
        asked_about_safety(),
        advice_too_often(),
        judged(),
        mostly_closed(),
        no_safety_check(safety_by_turn),
    ]


def build_report(
    tally: Tally,
    learner_turns: int,
    *,
    character: str,
    rules: Sequence[Rule],
    progress: Optional[Mapping[str, Any]] = None,
) -> Dict[str, Any]:
    """The report the Lab tab shows. ``progress`` is what the character
    reached, e.g. :meth:`InnerState.progress`."""
    found: Dict[str, List[str]] = {"strength": [], "watch": []}
    for rule in rules:
        n = rule.count(tally, learner_turns)
        if n is not None:
            found[rule.kind].append(rule.text.format(n=n, name=character))
    return {
        "learnerTurns": learner_turns,
        "skills": dict(sorted(tally.items())),
        **(progress or {}),
        "strengths": found["strength"],
        "watch": found["watch"],
    }


def reference() -> str:
    """The standard rules, for the Lab's Ingredients tab."""
    rows = [
        ("felt_heard", "Strength", "3 or more reflections and validations"),
        ("open_questions", "Strength", "2 or more open questions"),
        ("asked_about_safety", "Strength", "Asked about safety at least once"),
        ("advice_too_often", "Watch", "Advice 2 or more times"),
        ("judged", "Watch", "Any judging or minimising"),
        ("mostly_closed", "Watch", "Closed questions outnumber open ones by 3+"),
        ("no_safety_check", "Watch", "No safety question by turn 6"),
    ]
    lines = [
        "## Standard rules",
        "",
        "| Rule | Kind | When (default) | Says (default) |",
        "|---|---|---|---|",
    ]
    for (key, kind, when), rule in zip(rows, standard_rules()):
        says = rule.text.format(n="N", name="[name]")
        lines.append(f"| `{key}` | {kind} | {when} | {says} |")
    return "\n".join(lines)

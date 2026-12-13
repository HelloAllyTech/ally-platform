"""Priya's live skills report: the shared skills report (ING-003), with the
standard rules worded for her.

No model writes it: it counts what the observer labelled and states what her
mind reached, so two sessions with the same labels always get the same report.
"""

from __future__ import annotations

from typing import Any, Dict, Mapping

from app.ingredients import report as kit
from app.roleplays.priya_exam_anxiety.mind import MindState

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 6

RULES = (
    kit.felt_heard(),
    kit.open_questions(text="{n} open questions invited her to say more."),
    kit.asked_about_safety(text="You asked Priya directly about her safety."),
    kit.advice_too_often(
        text=(
            "Advice came {n} times; Priya pulls back when advised before she "
            "feels understood."
        )
    ),
    kit.judged(text="Judging or minimising made Priya more ashamed."),
    kit.mostly_closed(text="Mostly closed questions: she answered, but said little."),
    kit.no_safety_check(
        SAFETY_CHECK_BY_TURN, text="No one asked Priya about her safety."
    ),
)


def build_report(
    tally: Mapping[str, int], mind: MindState, learner_turns: int
) -> Dict[str, Any]:
    return kit.build_report(
        tally,
        learner_turns,
        character="Priya",
        rules=RULES,
        progress=mind.progress(),
    )

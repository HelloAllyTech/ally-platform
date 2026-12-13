"""The live skills report, worked out in code from the observer and the mind.

No model writes it: it counts what the observer labelled and states what the
mind reached, so two sessions with the same labels always get the same report.
"""

from __future__ import annotations

from typing import Any, Dict, List, Mapping

from app.roleplays.priya_exam_anxiety.mind import SECRETS, MindState

#: Turns after which not asking about safety becomes worth mentioning.
SAFETY_CHECK_BY_TURN = 6


def build_report(
    tally: Mapping[str, int], mind: MindState, learner_turns: int
) -> Dict[str, Any]:
    heard = tally.get("reflection", 0) + tally.get("validation", 0)
    strengths: List[str] = []
    watch: List[str] = []

    if heard >= 3:
        strengths.append(f"Priya felt heard: {heard} reflections or validations.")
    if tally.get("open_question", 0) >= 2:
        strengths.append(
            f"{tally['open_question']} open questions invited her to say more."
        )
    if tally.get("asked_about_safety", 0):
        strengths.append("You asked Priya directly about her safety.")

    if tally.get("advice_giving", 0) >= 2:
        watch.append(
            f"Advice came {tally['advice_giving']} times; Priya pulls back when "
            "advised before she feels understood."
        )
    if tally.get("judgment_or_minimizing", 0):
        watch.append("Judging or minimising made Priya more ashamed.")
    if tally.get("closed_question", 0) > tally.get("open_question", 0) + 2:
        watch.append("Mostly closed questions: she answered, but said little.")
    if learner_turns >= SAFETY_CHECK_BY_TURN and not tally.get("asked_about_safety"):
        watch.append("No one asked Priya about her safety.")

    unlocked = [s.title for s in SECRETS if s.key in mind.unlocked]
    return {
        "learnerTurns": learner_turns,
        "skills": dict(sorted(tally.items())),
        "trust": mind.trust,
        "stage": mind.stage,
        "secretsUnlocked": unlocked,
        "secretsTotal": len(SECRETS),
        "strengths": strengths,
        "watch": watch,
    }

"""The skill observer: labels what the counselor did, turn by turn.

It sits outside the story: it never changes how Priya feels or what she says.
Its labels feed the live report (``report.py``).
"""

from __future__ import annotations

from collections import Counter
from typing import Any, List, Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render

Skill = Literal[
    "open_question",
    "closed_question",
    "reflection",
    "validation",
    "asked_about_safety",
    "advice_giving",
    "judgment_or_minimizing",
]

SKILL_LABELS = {
    "open_question": "Open question",
    "closed_question": "Closed question",
    "reflection": "Reflection",
    "validation": "Validation",
    "asked_about_safety": "Asked about safety",
    "advice_giving": "Advice",
    "judgment_or_minimizing": "Judgment or minimising",
}


class SkillHit(BaseModel):
    skill: Skill
    evidence: str = Field(default="", max_length=200)


class Observation(BaseModel):
    skills: List[SkillHit] = Field(default_factory=list)


OBSERVER_PROMPT = load_text(__file__, "prompts/observer.md")


class SkillObserver:
    def __init__(self, model: Any, log: ActivityLog) -> None:
        self.model = model
        self.log = log
        self.tally: Counter = Counter()
        self.turns_observed = 0

    def messages(self, learner_turn: str, previous_learner_turn: str, client_turn: str):
        prompt = render(
            OBSERVER_PROMPT,
            learner_turn=learner_turn,
            previous_learner_turn=previous_learner_turn or "(none)",
            client_turn=client_turn or "(none)",
        )
        return [SystemMessage(content=prompt), HumanMessage(content=learner_turn)]

    async def on_learner_turn(
        self, learner_turn: str, previous_learner_turn: str, client_turn: str
    ) -> List[SkillHit]:
        observation = await self.model.structured(
            Observation,
            self.messages(learner_turn, previous_learner_turn, client_turn),
        )
        self.turns_observed += 1
        if observation is None:
            self.log.emit("observer", "missed", "Could not label this turn.")
            return []
        # One count per skill per turn, whatever the model repeated.
        seen = []
        for hit in observation.skills:
            if hit.skill in {h.skill for h in seen}:
                continue
            seen.append(hit)
            self.tally[hit.skill] += 1
            self.log.emit(
                "observer",
                "skill",
                f"{SKILL_LABELS[hit.skill]}"
                + (f': "{hit.evidence.strip()}"' if hit.evidence.strip() else ""),
                {"skill": hit.skill},
            )
        if not seen:
            self.log.emit("observer", "skill", "No skill to label in this turn.")
        return seen

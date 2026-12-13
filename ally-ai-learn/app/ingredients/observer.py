"""ING-002 Skill observer: labels what the counselor did, turn by turn.

A warm-lane agent outside the story: it never changes how the character feels
or what they say. After each counselor turn it asks a model which behaviours
from the skills vocabulary (ING-001) the turn clearly shows, counts each at
most once per turn, and logs it with the counselor's own words as evidence.
The tally feeds the skills report (ING-003).

A roleplay picks the behaviours worth watching for in its story; the labels,
definitions and prompt come from here, so every roleplay labels alike. After
every turn it reports the ``behaviours`` signal (the tally and the turns it
read) and tags its activity with this ingredient's code.
"""

from __future__ import annotations

from collections import Counter
from typing import Any, List, Literal, Sequence, Type

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field, create_model

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render
from app.ingredients.skills import BEHAVIOUR_BY_KEY, BEHAVIOURS

CODE = "ING-002"
OBSERVER_PROMPT = load_text(__file__, "prompts/observer.md")
#: Every behaviour in the vocabulary, in its order.
ALL_BEHAVIOURS = tuple(b.key for b in BEHAVIOURS)


def observation_schema(behaviours: Sequence[str]) -> Type[BaseModel]:
    """The observer's answer: the behaviours the turn shows, with evidence."""
    hit = create_model(
        "SkillHit",
        skill=(Literal[tuple(behaviours)], ...),  # type: ignore[valid-type]
        evidence=(str, Field(default="", max_length=200)),
    )
    return create_model(
        "Observation", skills=(List[hit], Field(default_factory=list))  # type: ignore
    )


class SkillObserver:
    agent = "observer"

    def __init__(
        self,
        model: Any,
        log: ActivityLog,
        *,
        character: str,
        about: str,
        behaviours: Sequence[str] = ALL_BEHAVIOURS,
    ) -> None:
        """``character`` is the name the counselor uses; ``about`` says who
        they are in a few words, e.g. "Priya, a 19-year-old student who called
        a helpline"."""
        unknown = [b for b in behaviours if b not in BEHAVIOUR_BY_KEY]
        if unknown or not behaviours:
            raise ValueError(f"not in the skills vocabulary: {unknown}")
        self.model = model
        self.log = log
        self.character = character
        self.about = about
        self.behaviours = tuple(behaviours)
        self.schema = observation_schema(self.behaviours)
        self.tally: Counter = Counter()
        self.turns_observed = 0
        self.missed = 0
        self.report_signal()

    def report_signal(self) -> None:
        """The ``behaviours`` signal: counts per behaviour, and turns read."""
        self.log.signal(
            "behaviours",
            {
                "counts": dict(self.tally),
                "turns": self.turns_observed,
                "missed": self.missed,
            },
        )

    def behaviour_list(self) -> str:
        return "\n".join(
            f'- "{key}": '
            + BEHAVIOUR_BY_KEY[key].definition.format(name=self.character)
            for key in self.behaviours
        )

    def messages(
        self, learner_turn: str, previous_learner_turn: str, client_turn: str
    ) -> List[Any]:
        prompt = render(
            OBSERVER_PROMPT,
            about=self.about,
            character=self.character,
            behaviours=self.behaviour_list(),
            learner_turn=learner_turn,
            previous_learner_turn=previous_learner_turn or "(none)",
            client_turn=client_turn or "(none)",
        )
        return [SystemMessage(content=prompt), HumanMessage(content=learner_turn)]

    async def on_learner_turn(
        self, learner_turn: str, previous_learner_turn: str, client_turn: str
    ) -> List[Any]:
        observation = await self.model.structured(
            self.schema,
            self.messages(learner_turn, previous_learner_turn, client_turn),
        )
        self.turns_observed += 1
        if observation is None:
            self.missed += 1
            self.log.emit(
                self.agent, "missed", "Could not label this turn.", ingredient=CODE
            )
            self.report_signal()
            return []
        # One count per behaviour per turn, whatever the model repeated.
        seen: List[Any] = []
        for hit in observation.skills:
            if hit.skill in {h.skill for h in seen}:
                continue
            seen.append(hit)
            self.tally[hit.skill] += 1
            evidence = hit.evidence.strip()
            self.log.emit(
                self.agent,
                "skill",
                BEHAVIOUR_BY_KEY[hit.skill].name
                + (f': "{evidence}"' if evidence else ""),
                {"skill": hit.skill},
                ingredient=CODE,
            )
        if not seen:
            self.log.emit(
                self.agent,
                "skill",
                "No skill to label in this turn.",
                ingredient=CODE,
            )
        self.report_signal()
        return seen

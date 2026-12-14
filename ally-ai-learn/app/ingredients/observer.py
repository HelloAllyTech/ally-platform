"""ING-002 Skill observer: labels what the counselor did, turn by turn.

A warm-lane agent outside the story: it never changes how the character feels
or what they say. After each counselor turn it asks a model which behaviours
of the roleplay's focus skills (micro skills, ING-001) the turn clearly shows,
counts each at most once per turn, and logs it with the counselor's own words
as evidence. It always watches for the safety question too. The tally and the
evidence feed the skills report (ING-003).

The behaviours come from the roleplay's manifest (:func:`skills.observed`), so
every roleplay labels the same behaviour the same way. After every turn it
reports the ``behaviours`` signal (the tally and the turns it read) and tags
its activity with this ingredient's code.

The answer is read leniently: an id written a little off ("MS-06-B1") is put
right, one it was not given is dropped, and the labels beside it are kept. A
turn whose answer cannot be read at all is asked once more.
"""

from __future__ import annotations

import logging
import re
from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Tuple, Type

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, Field, create_model

from app.core.roleplay_lab.activity import ActivityLog
from app.core.roleplay_lab.text import load_text, render
from app.ingredients.skills import SkillBehaviour

logger = logging.getLogger(__name__)

CODE = "ING-002"
OBSERVER_PROMPT = load_text(__file__, "prompts/observer.md")
#: The most of the counselor's words kept as evidence for one behaviour.
EVIDENCE_LIMIT = 200
_LOOSE_ID = re.compile(
    r"^\s*MS[\s_-]*0*(\d{1,2})\s*[.\s_-]\s*([UBA])\s*0*(\d{1,2})\s*$", re.I
)


def normalise_id(raw: Any) -> str:
    """A behaviour id as the library writes it: "MS-06-B1" and "ms-6.b1" are
    both "MS-06.B1". Anything that is not shaped like an id is returned
    stripped, for the caller to drop."""
    text = str(raw or "").strip()
    match = _LOOSE_ID.match(text)
    if not match:
        return text
    skill, kind, number = match.groups()
    return f"MS-{int(skill):02d}.{kind.upper()}{int(number)}"


def observation_schema() -> Type[BaseModel]:
    """The observer's answer: the behaviours the turn shows, with evidence.

    Ids are plain strings here, so one wrong id cannot throw away the whole
    answer; :meth:`SkillObserver.on_learner_turn` keeps only the ones it was
    given."""
    hit = create_model(
        "BehaviourHit",
        behaviour=(str, ...),
        evidence=(str, Field(default="")),
    )
    return create_model(
        "Observation",
        behaviours=(List[hit], Field(default_factory=list)),  # type: ignore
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
        behaviours: Sequence[SkillBehaviour],
    ) -> None:
        """``character`` is the name the counselor uses; ``about`` says who
        they are in a few words, e.g. "Priya, a 19-year-old student who called
        a helpline". ``behaviours`` are what to watch for, usually
        :func:`app.ingredients.skills.observed` of the roleplay's manifest."""
        if not behaviours:
            raise ValueError("an observer needs behaviours to watch for")
        ids = [b.id for b in behaviours]
        if len(ids) != len(set(ids)):
            raise ValueError("a behaviour is listed twice")
        self.model = model
        self.log = log
        self.character = character
        self.about = about
        self.behaviours: Tuple[SkillBehaviour, ...] = tuple(behaviours)
        self.by_id: Dict[str, SkillBehaviour] = {b.id: b for b in behaviours}
        self.schema = observation_schema()
        self.tally: Counter = Counter()
        #: The counselor's words the first time each behaviour was seen.
        self.evidence: Dict[str, str] = {}
        #: What the latest turn showed (test cases read it).
        self.last_labels: Tuple[str, ...] = ()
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
        lines = []
        for b in self.behaviours:
            example = f' For example: "{b.example}"' if b.example else ""
            lines.append(f'- "{b.id}": the counselor {b.text.lower()}.{example}')
        return "\n".join(lines)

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

    async def observe(self, messages: List[Any]) -> Optional[BaseModel]:
        """The model's answer, asked once more if the first cannot be read."""
        for _ in range(2):
            observation = await self.model.structured(self.schema, messages)
            if observation is not None:
                return observation
        return None

    async def on_learner_turn(
        self, learner_turn: str, previous_learner_turn: str, client_turn: str
    ) -> List[str]:
        """Labels one counselor turn; returns the behaviour ids it shows."""
        self.last_labels = ()
        observation = await self.observe(
            self.messages(learner_turn, previous_learner_turn, client_turn)
        )
        self.turns_observed += 1
        if observation is None:
            self.missed += 1
            self.log.emit(
                self.agent, "missed", "Could not label this turn.", ingredient=CODE
            )
            self.report_signal()
            return []
        # One count per behaviour per turn, whatever the model repeated, and
        # only behaviours it was given: an id it made up is dropped, not fatal.
        seen: List[str] = []
        dropped: List[str] = []
        for hit in observation.behaviours:
            behaviour_id = normalise_id(hit.behaviour)
            if behaviour_id not in self.by_id:
                dropped.append(behaviour_id[:20])
                continue
            if behaviour_id in seen:
                continue
            seen.append(behaviour_id)
            self.tally[behaviour_id] += 1
            evidence = hit.evidence.strip()[:EVIDENCE_LIMIT]
            if evidence:
                self.evidence.setdefault(behaviour_id, evidence)
            behaviour = self.by_id[behaviour_id]
            self.log.emit(
                self.agent,
                "skill",
                behaviour.text + (f': "{evidence}"' if evidence else ""),
                {"behaviour": behaviour_id, "kind": behaviour.kind},
                ingredient=CODE,
            )
        if dropped:
            logger.info("[ROLEPLAY_LAB] observer dropped unknown ids %s", dropped)
        self.last_labels = tuple(seen)
        if not seen:
            self.log.emit(
                self.agent,
                "skill",
                "Nothing to label in this turn.",
                ingredient=CODE,
            )
        self.report_signal()
        return seen

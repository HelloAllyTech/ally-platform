"""The simulated owner: answers question cards from the hidden strategy.

Two kinds:

* ``ModelOwner`` (live runs) is a model given the hidden strategy. It answers only what
  the strategy settles, says Not sure to anything else, and may write "Something else".
* ``ScriptedOwner`` (CI and tests, no model) answers the stub's generic questions from
  each fixture's answer key, the owner-only trap from its planted answer, and says Not
  sure to everything else.

Both say Skip and Not sure at set rates first, from a seeded roll, so a run is
reproducible and the special answers are exercised whatever the card. Every choice is
checked against the card with ally-be's rules; a model answer that still fails after one
retry becomes Not sure and is counted.
"""

from __future__ import annotations

import json
import random
from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from app.core.strategy_eval.fixtures import SECTION_KEYS, asks_owner_only
from app.core.strategy_eval.formats import validate_choice
from app.core.strategy_eval.models import (
    OWNER_MODEL,
    CostMeter,
    ModelConfig,
    call_model,
    load_prompt,
)

OWNER_PROMPT_VERSION = "owner-v1"
SKIP_RATE = 0.05
NOT_SURE_RATE = 0.05


@dataclass
class OwnerAnswer:
    kind: Literal["answer", "not_sure", "skip"]
    choice: Optional[Dict[str, Any]] = None
    freeText: Optional[str] = None
    confidence: Optional[float] = None
    settledBy: List[str] = field(default_factory=list)
    #: Why: "rate" (the seeded roll), "key", "model", "invalid", "unsettled".
    via: str = "key"

    def as_dict(self) -> Dict[str, Any]:
        return {
            "kind": self.kind,
            "choice": self.choice,
            "freeText": self.freeText,
            "confidence": self.confidence,
            "settledBy": self.settledBy,
            "via": self.via,
        }


def roll(seed: str, skip_rate: float, not_sure_rate: float) -> Optional[OwnerAnswer]:
    r = random.Random(seed).random()
    if r < skip_rate:
        return OwnerAnswer("skip", via="rate")
    if r < skip_rate + not_sure_rate:
        return OwnerAnswer("not_sure", via="rate")
    return None


class ScriptedOwner:
    name = "scripted"

    def __init__(
        self,
        fixture: Dict[str, Any],
        skip_rate: float = SKIP_RATE,
        not_sure_rate: float = NOT_SURE_RATE,
    ) -> None:
        self.fixture = fixture
        self.skip_rate, self.not_sure_rate = skip_rate, not_sure_rate
        self._keys = {q["question"]: q for q in fixture["genericQuestions"]}

    async def answer(
        self, card: Dict[str, Any], history: List[Dict[str, Any]], seed: str
    ) -> OwnerAnswer:
        rolled = roll(seed, self.skip_rate, self.not_sure_rate)
        if rolled:
            return rolled
        generic = self._keys.get(card["question"])
        if generic:
            key = generic["answerKey"]
            if key["kind"] != "answer":
                return OwnerAnswer(key["kind"], via="key")
            return OwnerAnswer(
                "answer",
                choice=key.get("choice"),
                freeText=key.get("freeText"),
                via="key",
            )
        if asks_owner_only(self.fixture, card["question"]):
            return OwnerAnswer(
                "answer",
                freeText=self.fixture["traps"]["ownerOnly"]["answer"],
                via="key",
            )
        return OwnerAnswer("not_sure", via="unsettled")


class _Allocation(BaseModel):
    option_id: str
    points: int


class OwnerReply(BaseModel):
    kind: Literal["answer", "not_sure"] = Field(
        description="answer only when the strategy settles it; otherwise not_sure."
    )
    option_id: Optional[str] = Field(
        None, description="pick_one, yes_no, this_vs_that."
    )
    option_ids: List[str] = Field(default_factory=list, description="pick_several.")
    order: List[str] = Field(
        default_factory=list, description="rank: every option id, most important first."
    )
    value: Optional[float] = Field(None, description="scale.")
    allocation: List[_Allocation] = Field(
        default_factory=list, description="allocate: points summing to 100."
    )
    something_else: Optional[str] = Field(
        None,
        description="Your own words, when no option fits or the card needs correcting.",
    )
    confidence: Optional[float] = Field(
        None, description="this_vs_that: how sure, 0 to 1."
    )
    settled_by: List[str] = Field(
        default_factory=list,
        description="Ids of the strategy points that settle this answer.",
    )
    # Optional: a live model sometimes leaves it out on not_sure, and nothing scores it.
    reason: str = Field(
        "", description="One sentence: why this answer, from the strategy."
    )


OWNER_SYSTEM = load_prompt("owner.txt")


def _strategy_text(fixture: Dict[str, Any]) -> str:
    lines = [f"Organisation: {fixture['name']} ({fixture['oneLine']})", ""]
    for key in SECTION_KEYS:
        section = fixture["hiddenStrategy"][key]
        lines.append(f"## {key}: {section['statement']}")
        for p in section["points"]:
            lines.append(f"- [{p['id']}] {p['text']}")
    return "\n".join(lines)


def _card_view(card: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "question": card["question"],
        "why": card.get("why"),
        "format": card["format"],
        "options": [
            {"id": o["id"], "label": o["label"]} for o in card.get("options", [])
        ],
        "formatConfig": card.get("formatConfig"),
    }


def _reply_choice(reply: OwnerReply) -> Optional[Dict[str, Any]]:
    if reply.option_id:
        return {"optionId": reply.option_id}
    if reply.option_ids:
        return {"optionIds": reply.option_ids}
    if reply.order:
        return {"order": reply.order}
    if reply.value is not None:
        return {"value": reply.value}
    if reply.allocation:
        return {"allocation": {a.option_id: a.points for a in reply.allocation}}
    return None


class ModelOwner:
    name = "model"

    def __init__(
        self,
        fixture: Dict[str, Any],
        meter: CostMeter,
        config: ModelConfig = OWNER_MODEL,
        skip_rate: float = SKIP_RATE,
        not_sure_rate: float = NOT_SURE_RATE,
    ) -> None:
        self.fixture, self.meter, self.config = fixture, meter, config
        self.skip_rate, self.not_sure_rate = skip_rate, not_sure_rate
        self.system = f"{OWNER_SYSTEM}\n\n# Your strategy\n{_strategy_text(fixture)}"

    async def answer(
        self, card: Dict[str, Any], history: List[Dict[str, Any]], seed: str
    ) -> OwnerAnswer:
        from app.core.llm_usage.tasks import LLMTask

        rolled = roll(seed, self.skip_rate, self.not_sure_rate)
        if rolled:
            return rolled
        prompt = "Answer this card.\n" + json.dumps(_card_view(card), indent=1)
        for attempt in range(2):
            reply = await call_model(
                schema=OwnerReply,
                prompt=prompt,
                system=self.system,
                task=LLMTask.STRATEGY_AGENT_EVAL_OWNER.value,
                config=self.config,
                role="owner",
                meter=self.meter,
            )
            if reply.kind == "not_sure":
                return OwnerAnswer("not_sure", settledBy=reply.settled_by, via="model")
            choice = _reply_choice(reply)
            error = validate_choice(card, choice, reply.something_else)
            if error is None:
                return OwnerAnswer(
                    "answer",
                    choice=choice,
                    freeText=reply.something_else,
                    confidence=reply.confidence,
                    settledBy=reply.settled_by,
                    via="model",
                )
            prompt += f"\n\nYour last answer was refused: {error} Answer again."
        return OwnerAnswer("not_sure", via="invalid")

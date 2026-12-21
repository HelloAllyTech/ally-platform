"""Decision models (System One): typed questions in, probabilities out (12-17).

A decision model does not write text. It answers questions about one piece of text
("state"), each one of three kinds:

- ``Noul``: yes or no, answered with the probability of yes;
- ``Choice``: one label from a fixed set, with every label's probability;
- ``Score``: a level on an ordered rubric, answered with the expected level.

Use one where code would otherwise ask an LLM a question and parse a decision out of
its prose: routing, filtering, membership, triage. Never for a step whose output is
the text itself.

The call goes through OpenRouter's ``/systemone`` endpoint with Ally's OpenRouter key
(the same key as every other OpenRouter call, see ``openrouter_key``), at the
Standard privacy level (no provider that trains on the data). OpenRouter serves
TypeSafe's Jev there: ``jev-latest`` resolves to the current version, and the answer
names the version that ran. Callers pass text the privacy fence has already cleaned
(ally-be fences every Hub text before it reaches ally-ai).

Reading answers, three traps (from the decision-models guide):

- a ``Score`` is an expected value, routinely fractional: compare it to a band, never
  with ``==``;
- confidence is the shape of the distribution, not correctness;
- thresholds belong to one model: re-measure them when the model changes.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Union

import httpx

from app.core.config import settings
from app.core.llm import openrouter_key
from app.core.llm import router as _router

#: OpenRouter's alias for the current Jev. A run records the version that answered.
DEFAULT_DECISION_MODEL = "jev-latest"
#: OpenRouter's per-request limit on questions.
MAX_QUESTIONS = 32
#: Characters of state sent per request. Hub notes are short; this bounds a long one.
MAX_STATE_CHARS = 6000
TIMEOUT_SECONDS = 20.0
#: OpenRouter's provider id for these answers, as `llm_usage` records it.
PROVIDER = "openrouter"


@dataclass(frozen=True)
class Noul:
    """A yes/no question. ``true``/``false`` say what each answer means."""

    instructions: str
    true: Optional[str] = None
    false: Optional[str] = None

    def wire(self) -> Dict[str, Any]:
        body: Dict[str, Any] = {"type": "noul", "instructions": self.instructions}
        if self.true or self.false:
            body["criteria"] = {"true": self.true or "", "false": self.false or ""}
        return body


@dataclass(frozen=True)
class Choice:
    """Pick one label. ``criteria`` maps each label to what it means."""

    instructions: str
    criteria: Mapping[str, str]

    def wire(self) -> Dict[str, Any]:
        return {
            "type": "choice",
            "instructions": self.instructions,
            "criteria": dict(self.criteria),
        }


@dataclass(frozen=True)
class Score:
    """Grade on an ordered rubric, lowest first."""

    instructions: str
    criteria: List[str]

    def wire(self) -> Dict[str, Any]:
        return {
            "type": "score",
            "instructions": self.instructions,
            "criteria": list(self.criteria),
        }


Question = Union[Noul, Choice, Score]


@dataclass(frozen=True)
class Answer:
    """One question's answer, in one shape for all three kinds."""

    kind: str
    #: Noul: P(yes). Choice: P(chosen label). Score: the expected level (0-based).
    value: float
    #: Choice: the label picked.
    choice: Optional[str] = None
    #: Choice: label -> probability. Score: level -> probability.
    probabilities: Dict[str, float] = field(default_factory=dict)
    confidence: Optional[float] = None

    @property
    def yes(self) -> float:
        """Noul's probability of yes (0 for other kinds)."""
        return self.value if self.kind == "noul" else 0.0


@dataclass(frozen=True)
class Decision:
    """A request's answers, with the model that answered and what it cost."""

    model: str
    answers: Dict[str, Answer]
    cost_usd: float
    input_tokens: int
    output_tokens: int


class DecisionError(Exception):
    """No answer: no key, the request failed, or the answer did not parse. Callers
    treat a decision layer as optional and carry on without it."""


def _parse_answer(qid: str, raw: Any) -> Answer:
    if not isinstance(raw, dict):
        raise DecisionError(f"no answer for {qid}")
    kind = raw.get("type")
    conf = raw.get("confidence")
    conf = float(conf) if isinstance(conf, (int, float)) else None
    probs = {
        str(k): float(v)
        for k, v in (raw.get("probabilities") or {}).items()
        if isinstance(v, (int, float))
    }
    if kind == "noul" and isinstance(raw.get("noul"), (int, float)):
        return Answer("noul", float(raw["noul"]), confidence=conf)
    if kind == "choice" and isinstance(raw.get("choice"), str):
        label = raw["choice"]
        return Answer(
            "choice",
            probs.get(label, 1.0 if not probs else 0.0),
            choice=label,
            probabilities=probs,
            confidence=conf,
        )
    if kind == "score" and isinstance(raw.get("score"), (int, float)):
        return Answer(
            "score", float(raw["score"]), probabilities=probs, confidence=conf
        )
    raise DecisionError(f"answer for {qid} did not parse")


def parse(body: Any, asked: List[str]) -> Decision:
    """OpenRouter's answer -> a Decision. Every asked question must be answered."""
    if not isinstance(body, dict) or not isinstance(body.get("answers"), dict):
        raise DecisionError("no answers in the response")
    answers = {qid: _parse_answer(qid, body["answers"].get(qid)) for qid in asked}
    usage = body.get("usage") or {}
    cost = usage.get("cost")
    return Decision(
        model=str(body.get("model") or ""),
        answers=answers,
        cost_usd=float(cost) if isinstance(cost, (int, float)) else 0.0,
        input_tokens=int(usage.get("input_tokens") or 0),
        output_tokens=int(usage.get("output_tokens") or 0),
    )


async def decide(
    state: str,
    questions: Mapping[str, Question],
    *,
    model: str = DEFAULT_DECISION_MODEL,
    client: Optional[httpx.AsyncClient] = None,
) -> Decision:
    """Ask up to 32 questions about one text. Raises ``DecisionError`` on any
    failure, never anything else."""
    if not questions:
        raise DecisionError("no questions")
    if len(questions) > MAX_QUESTIONS:
        raise DecisionError(f"at most {MAX_QUESTIONS} questions per request")
    key = openrouter_key.current()
    if not key:
        raise DecisionError("no OpenRouter key on this environment")
    payload = {
        "model": model,
        "provider": _router.provider_prefs(_router.PRIVACY_STANDARD),
        "state": (state or "")[:MAX_STATE_CHARS],
        "questions": {qid: q.wire() for qid, q in questions.items()},
    }
    url = f"{settings.OPENROUTER.BASE_URL.rstrip('/')}/systemone"
    own = client is None
    http = client or httpx.AsyncClient(timeout=httpx.Timeout(TIMEOUT_SECONDS))
    try:
        response = await http.post(
            url,
            json=payload,
            headers={"Authorization": f"Bearer {key}"},
        )
    except Exception as e:  # noqa: BLE001 — any transport failure is "no answer"
        raise DecisionError(f"request failed: {type(e).__name__}") from None
    finally:
        if own:
            await http.aclose()
    if response.status_code != 200:
        try:
            message = (response.json().get("error") or {}).get("message")
        except Exception:  # noqa: BLE001
            message = None
        raise DecisionError(
            f"OpenRouter answered {response.status_code}"
            + (f": {str(message)[:160]}" if message else "")
        )
    try:
        body = response.json()
    except Exception:  # noqa: BLE001
        raise DecisionError("the response was not JSON") from None
    return parse(body, list(questions))

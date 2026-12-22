"""12-17: the decision-model interface (System One through OpenRouter)."""

import json

import httpx
import pytest

from app.core.llm import decision as dm
from app.core.llm import openrouter_key

ANSWER = {
    "model": "typesafe/jev-1.16-20261216",
    "answers": {
        "same": {"type": "noul", "noul": 0.88},
        "kind": {
            "type": "choice",
            "choice": "bug",
            "probabilities": {"bug": 0.99, "build": 0.01, "question": 0},
            "confidence": 0.98,
        },
        "reach": {
            "type": "score",
            "score": 1.29,
            "probabilities": {"0": 0.1, "1": 0.5, "2": 0.4},
            "confidence": 0.53,
        },
    },
    "usage": {"input_tokens": 432, "output_tokens": 20, "cost": 0.0000091},
}

QUESTIONS = {
    "same": dm.Noul("Same problem?", true="yes", false="no"),
    "kind": dm.Choice("What is it?", {"bug": "b", "build": "c", "question": "q"}),
    "reach": dm.Score("How many?", ["One.", "Some.", "Most."]),
}


def _client(status=200, body=None, seen=None):
    def handler(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(status, json=body if body is not None else ANSWER)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.fixture(autouse=True)
def key(monkeypatch):
    monkeypatch.setattr(openrouter_key, "current", lambda: "sk-or-test")


@pytest.mark.asyncio
async def test_asks_openrouter_systemone_at_the_standard_privacy_level():
    seen = []
    d = await dm.decide("A note.", QUESTIONS, client=_client(seen=seen))
    req = seen[0]
    assert str(req.url).endswith("/systemone")
    assert req.headers["authorization"] == "Bearer sk-or-test"
    body = json.loads(req.content)
    assert body["model"] == "jev-latest"
    assert body["provider"] == {"data_collection": "deny"}
    assert body["questions"]["same"] == {
        "type": "noul",
        "instructions": "Same problem?",
        "criteria": {"true": "yes", "false": "no"},
    }
    assert body["questions"]["reach"]["criteria"] == ["One.", "Some.", "Most."]
    assert d.model == "typesafe/jev-1.16-20261216"
    assert d.cost_usd == pytest.approx(0.0000091)
    assert d.input_tokens == 432


@pytest.mark.asyncio
async def test_reads_every_kind_into_one_shape():
    d = await dm.decide("A note.", QUESTIONS, client=_client())
    assert d.answers["same"].yes == pytest.approx(0.88)
    kind = d.answers["kind"]
    assert (kind.choice, kind.value, kind.confidence) == ("bug", 0.99, 0.98)
    assert kind.yes == 0.0  # only a noul has a yes
    reach = d.answers["reach"]
    assert reach.value == pytest.approx(1.29)  # an expected level, not a level
    assert reach.probabilities["1"] == 0.5


@pytest.mark.asyncio
async def test_failures_are_decision_errors_never_anything_else(monkeypatch):
    with pytest.raises(dm.DecisionError, match="400: Model x does not exist"):
        await dm.decide(
            "A note.",
            QUESTIONS,
            client=_client(400, {"error": {"message": "Model x does not exist"}}),
        )
    with pytest.raises(dm.DecisionError, match="did not parse"):
        await dm.decide(
            "A note.",
            QUESTIONS,
            client=_client(body={"answers": {"same": {"type": "noul"}}}),
        )

    def boom(request):
        raise httpx.ConnectError("down")

    with pytest.raises(dm.DecisionError, match="request failed"):
        await dm.decide(
            "A note.",
            QUESTIONS,
            client=httpx.AsyncClient(transport=httpx.MockTransport(boom)),
        )
    monkeypatch.setattr(openrouter_key, "current", lambda: None)
    with pytest.raises(dm.DecisionError, match="no OpenRouter key"):
        await dm.decide("A note.", QUESTIONS, client=_client())


@pytest.mark.asyncio
async def test_question_limits():
    with pytest.raises(dm.DecisionError, match="no questions"):
        await dm.decide("A note.", {}, client=_client())
    many = {f"q{i}": dm.Noul("?") for i in range(dm.MAX_QUESTIONS + 1)}
    with pytest.raises(dm.DecisionError, match="at most"):
        await dm.decide("A note.", many, client=_client())

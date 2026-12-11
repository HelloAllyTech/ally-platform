"""RX1 family A: the risk description (`describe_risk`).

It only describes a message; ally-be's policy table decides the reply. These pin: two
calls in parallel with effort "none", the fallback model when the primary is slow or
fails, a failure that never raises, the derived level for older callers, and the
endpoint, which answers `describe` without the old classify call.
"""

import asyncio
from unittest.mock import AsyncMock, patch

import pytest

from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.knowledge_agent.prompt import build_crisis_describe_prompt
from app.core.knowledge_agent.schemas import RiskDescription, level_from_description

AGENT = "app.core.knowledge_agent.agent"


@pytest.fixture
def agent():
    return KnowledgeAgentService(AsyncMock())


def desc(**kw):
    return RiskDescription(**{"who": "self", "what": "self_harm", **kw})


def meta(model="gpt-6-luna"):
    return {"provider": "openai", "model": model}


@pytest.mark.asyncio
async def test_two_calls_in_parallel_with_effort_none(agent):
    gen = AsyncMock(
        side_effect=[
            (desc(stated=True), meta()),
            (desc(signs=["hopeless"]), meta()),
        ]
    )
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.describe_risk("I want to die", history=["hi"])

    assert gen.await_count == 2
    for call in gen.await_args_list:
        assert call.kwargs["reasoning_effort"] == "none"
        assert call.kwargs["model"] == "gpt-6-luna"
        assert call.kwargs["task"] == "whatsapp_crisis_describe"
    assert sorted(d["stated"] for d in result["descriptions"]) == [False, True]
    assert result["level"] == "at_risk" and result["is_crisis"] is True
    assert result["failed"] is False and result["fallback_model"] is False


@pytest.mark.asyncio
async def test_a_slow_primary_gets_the_fallback_model(agent):
    async def slow_then_fast(**kw):
        if kw["model"] == "gpt-6-luna":
            await asyncio.sleep(5)
        return desc(who="other", stated=True), meta(kw["model"])

    with (
        patch(f"{AGENT}.generate_structured", side_effect=slow_then_fast),
        patch.object(
            KnowledgeAgentService.__init__.__globals__["settings"].KNOWLEDGE_AGENT,
            "CRISIS_FALLBACK_AFTER_SECONDS",
            0.05,
        ),
    ):
        result = await agent.describe_risk("my friend wants to end it")

    assert result["fallback_model"] is True
    assert result["descriptions"][0]["who"] == "other"
    assert result["model"] == "gpt-5.4-mini"


@pytest.mark.asyncio
async def test_a_failing_primary_gets_the_fallback_model_at_once(agent):
    async def fail_then_answer(**kw):
        if kw["model"] == "gpt-6-luna":
            raise RuntimeError("model down")
        return desc(stated=True), meta(kw["model"])

    with patch(f"{AGENT}.generate_structured", side_effect=fail_then_answer):
        result = await agent.describe_risk("kms tonight")

    assert result["fallback_model"] is True and result["failed"] is False


@pytest.mark.asyncio
async def test_every_model_failing_is_failed_never_raised(agent):
    gen = AsyncMock(side_effect=RuntimeError("down"))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.describe_risk("help")

    assert result == {
        "is_crisis": False,
        "signal": "",
        "confidence": 0.0,
        "failed": True,
        "descriptions": [],
    }


@pytest.mark.parametrize(
    "kw, level",
    [
        ({"what": "medical"}, "emergency"),
        ({"stated": True}, "at_risk"),
        ({"signs": ["burden", "goodbye"]}, "at_risk"),
        ({"signs": ["plan_or_place"]}, "at_risk"),
        ({"signs": ["hopeless"]}, "upset"),
        ({"what": "violence", "who": "other"}, "at_risk"),
        ({"what": "distress"}, "upset"),
        ({"what": "everyday", "who": "nobody"}, "none"),
        ({"what": "harassment"}, "none"),
    ],
)
def test_the_derived_level(kw, level):
    assert level_from_description(desc(**kw)) == level


def test_the_prompt_gets_the_last_reply_as_described_not_its_text():
    text = build_crisis_describe_prompt(
        "ok", history=["I want to die"], last_reply="The crisis reply."
    )
    assert "The crisis reply." in text
    assert "- I want to die" in text
    assert "An ordinary answer, or nothing yet." in build_crisis_describe_prompt("hi")


@pytest.mark.asyncio
async def test_the_endpoint_answers_describe_without_the_classify_call():
    from app.api.v1.endpoints import knowledge_agent as endpoint
    from app.schemas.knowledge_agent import CrisisCheckRequest

    service = AsyncMock()
    service.describe_risk.return_value = {
        "is_crisis": True,
        "level": "at_risk",
        "signal": "end it",
        "confidence": 1.0,
        "failed": False,
        "descriptions": [desc(who="other", stated=True).model_dump()],
        "fallback_model": False,
    }
    payload = CrisisCheckRequest(
        message="my friend wants to end it",
        describe=True,
        last_reply="An ordinary answer, or nothing yet.",
        ask_subject=True,
    )
    fn = getattr(endpoint.crisis_check, "__wrapped__", endpoint.crisis_check)
    response = await fn(payload=payload, service=service)

    service.classify_crisis.assert_not_called()
    service.classify_subject.assert_not_called()
    assert response.descriptions[0]["who"] == "other"
    assert response.subject == "other"

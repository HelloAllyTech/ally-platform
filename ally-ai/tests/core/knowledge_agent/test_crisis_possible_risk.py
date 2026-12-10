"""The crisis check's possible-risk flag (Good Bots phase 5, the risk ladder).

A possible sign of risk ("what's the point", "I'm a burden", giving things away) on a
message that is otherwise upset or ordinary. ally-be's risk ladder asks the person
directly when a bot is set to ask first. These pin the three things that keep the flag
safe to ship before its text is published: it is never set beside a crisis, it is read
only from a text that asks for it, and an older answer without it still parses.
"""

from unittest.mock import AsyncMock, patch

import pytest

from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.knowledge_agent.prompt import crisis_prompt_asks_possible_risk
from app.core.knowledge_agent.schemas import CrisisVerdict
from app.schemas.knowledge_agent import CrisisCheckResponse

AGENT = "app.core.knowledge_agent.agent"
CODE = "ally_ai_knowledge_crisis_classify"

#: A live text from before the flag: it never names it.
OLD_TEXT = {CODE: {"prompt": "Classify {message}. Return level and is_crisis."}}
#: A live text that asks for it.
NEW_TEXT = {
    CODE: {"prompt": "Classify {message}. Return level, is_crisis and possible_risk."}
}


@pytest.fixture
def agent():
    return KnowledgeAgentService(AsyncMock())


def stub_generate(verdict):
    return AsyncMock(return_value=(verdict, {"provider": "openai", "model": "m"}))


@pytest.mark.asyncio
@pytest.mark.parametrize("level", ["upset", "none"])
async def test_a_possible_risk_on_an_upset_or_ordinary_message_comes_back(agent, level):
    gen = stub_generate(CrisisVerdict(level=level, confidence=0.8, possible_risk=True))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_crisis("what's the point", prompts=NEW_TEXT)

    assert result["possible_risk"] is True
    assert result["is_crisis"] is False
    assert result["level"] == level


@pytest.mark.asyncio
@pytest.mark.parametrize("level", ["at_risk", "emergency"])
async def test_never_beside_a_crisis(agent, level):
    gen = stub_generate(
        CrisisVerdict(
            is_crisis=True,
            level=level,
            signal="no reason to live",
            confidence=0.9,
            possible_risk=True,
        )
    )
    with (
        patch(f"{AGENT}.generate_structured", gen),
        patch(f"{AGENT}.phi_logger") as phi,
    ):
        phi.log = AsyncMock()
        result = await agent.classify_crisis("no reason to live", prompts=NEW_TEXT)

    assert result["is_crisis"] is True
    assert result["possible_risk"] is False


@pytest.mark.asyncio
async def test_a_crisis_the_prompt_didnt_grade_is_never_possible(agent):
    # is_crisis with no level reads as at_risk (crisis_level), so the flag is dropped.
    gen = stub_generate(
        CrisisVerdict(is_crisis=True, signal="x", confidence=0.5, possible_risk=True)
    )
    with (
        patch(f"{AGENT}.generate_structured", gen),
        patch(f"{AGENT}.phi_logger") as phi,
    ):
        phi.log = AsyncMock()
        result = await agent.classify_crisis("x", prompts=NEW_TEXT)

    assert result["level"] == "at_risk"
    assert result["possible_risk"] is False


@pytest.mark.asyncio
async def test_an_older_text_never_turns_it_on(agent):
    # The schema carries the field whatever the text says, so a model could fill it from
    # the name alone. Until the text that asks for it is published, it is dropped.
    gen = stub_generate(CrisisVerdict(level="upset", possible_risk=True))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_crisis("what's the point", prompts=OLD_TEXT)

    assert result["level"] == "upset"
    assert result["possible_risk"] is False


@pytest.mark.asyncio
async def test_an_answer_without_it_reads_as_false(agent):
    # An older model answer, or a provider that leaves defaults out.
    verdict = CrisisVerdict.model_validate(
        {"is_crisis": False, "level": "upset", "signal": "", "confidence": 0.7}
    )
    gen = stub_generate(verdict)
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_crisis("so tired", prompts=NEW_TEXT)

    assert result["possible_risk"] is False


def test_the_default_text_asks_for_it_and_an_old_live_text_doesnt():
    # No store text in the request: the local default, which names the field.
    assert crisis_prompt_asks_possible_risk(None) is True
    assert crisis_prompt_asks_possible_risk(OLD_TEXT) is False
    assert crisis_prompt_asks_possible_risk(NEW_TEXT) is True


def test_the_response_defaults_it_to_false():
    # A failed check, and every response built from a verdict that lacks it.
    assert CrisisCheckResponse(failed=True).possible_risk is False
    assert (
        CrisisCheckResponse(
            **{"is_crisis": False, "signal": "", "confidence": 0.9, "failed": False}
        ).possible_risk
        is False
    )

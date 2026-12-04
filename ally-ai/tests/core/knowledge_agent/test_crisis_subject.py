"""MD1 (D1): who is at risk, on a care-team assistant. Fails to `unclear`."""

from unittest.mock import AsyncMock, patch

import pytest

from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.knowledge_agent.schemas import CrisisSubject
from tests.core.knowledge_agent.test_agent import AGENT, stub_generate


@pytest.fixture
def agent():
    return KnowledgeAgentService(AsyncMock())


@pytest.mark.asyncio
@pytest.mark.parametrize("who", ["self", "other", "unclear"])
async def test_returns_the_subject(agent, who):
    gen = stub_generate(CrisisSubject(subject=who))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_subject(
            "My client said she wants to die", history=["about a client"]
        )

    assert result == {"subject": who, "plan_and_means": False}
    assert gen.call_args.kwargs["task"] == "whatsapp_crisis_subject"


@pytest.mark.asyncio
async def test_a_plan_and_the_means_are_reported(agent):
    gen = stub_generate(CrisisSubject(subject="other", plan_and_means=True))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_subject(
            "My client has been saving up pills to end her life"
        )

    assert result == {"subject": "other", "plan_and_means": True}


@pytest.mark.asyncio
async def test_a_failure_is_unclear(agent):
    gen = AsyncMock(side_effect=RuntimeError("model down"))
    with patch(f"{AGENT}.generate_structured", gen):
        result = await agent.classify_subject("anything")

    assert result == {"subject": "unclear", "plan_and_means": False}

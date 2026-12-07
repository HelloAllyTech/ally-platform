"""A configured model that is shut down is never used silently (chunk CM1)."""

from datetime import date
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.core import model_shutdown
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.model_shutdown import assess, check_configured_models

TODAY = date(2026, 12, 15)


def test_a_model_shutting_down_inside_30_days_alerts():
    found = assess(
        {"KNOWLEDGE_AGENT__CRISIS_MODEL": "gpt-4o-mini"},
        {"gpt-4o-mini": date(2027, 1, 14)},
        TODAY,
    )
    assert [(f.status, f.shutdown_date) for f in found] == [("soon", date(2027, 1, 14))]
    assert "shuts down on 2027-01-14" in found[0].line()


def test_a_date_further_out_or_none_announced_is_quiet():
    found = assess(
        {"A": "gpt-5.1", "B": "gpt-6-luna"},
        {"gpt-5.1": date(2027, 4, 1), "gpt-6-luna": None},
        TODAY,
    )
    assert found == []


def test_a_past_date_or_a_model_missing_from_the_list_is_gone():
    found = assess(
        {"A": "gpt-5-mini", "B": "gpt-4o-mini-2024-07-18"},
        {"gpt-5-mini": date(2026, 12, 11)},
        TODAY,
    )
    assert {(f.setting, f.status) for f in found} == {("A", "gone"), ("B", "gone")}


def test_other_providers_are_not_judged_by_openais_list():
    assert assess({"A": "gemini-2.5-pro", "B": "claude-sonnet-4-6"}, {}, TODAY) == []


def test_every_model_setting_is_collected_with_its_env_name():
    models = model_shutdown.configured_models()
    assert "KNOWLEDGE_AGENT__CRISIS_MODEL" in models
    assert "HELPLINE__RISK_MODEL" in models
    assert "TextGenerationConstants.DEFAULT_MODEL" in models
    assert not any(k.endswith("API_KEY") for k in models)


def _client(payload=None, status=200):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json=payload or {})

    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


@pytest.mark.asyncio
async def test_the_check_alerts_on_a_retiring_configured_model():
    payload = {"data": [{"id": "gpt-x", "shutdown_date": "2027-01-01"}]}
    with (
        patch.object(model_shutdown, "configured_models", return_value={"S": "gpt-x"}),
        patch.object(model_shutdown, "logger") as log,
    ):
        found = await check_configured_models(TODAY, _client(payload))
    assert [f.model for f in found] == ["gpt-x"]
    assert "S=gpt-x shuts down on 2027-01-01" in log.error.call_args.args[1]


@pytest.mark.asyncio
async def test_a_failed_check_alerts_and_never_raises():
    with patch.object(model_shutdown, "logger") as log:
        found = await check_configured_models(TODAY, _client(status=401))
    assert found == []
    assert "Model shutdown check failed" in log.error.call_args.args[0]


@pytest.mark.asyncio
async def test_a_classifier_that_fails_says_failed_so_the_keyword_rules_stand():
    """With the model shut down, every call errors: the verdict is `failed`, not a
    crisis-free answer, and ally-be's keyword rules (which ran first) still apply."""
    agent = KnowledgeAgentService(AsyncMock())
    error = AsyncMock(side_effect=RuntimeError("model_not_found"))
    with patch("app.core.knowledge_agent.agent.generate_structured", error):
        result = await agent.classify_crisis("I want to end my life")
    assert result["failed"] is True
    assert result["is_crisis"] is False

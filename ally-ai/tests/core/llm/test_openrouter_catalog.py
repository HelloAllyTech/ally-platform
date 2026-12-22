"""12-17: OpenRouter as a catalog provider for the Product Hub's run guard.

A model id with a vendor prefix (``google/gemini-2.5-flash``) is called through
OpenRouter with Ally's key at the Standard privacy level; a bare id still goes to
its vendor.
"""

from unittest.mock import AsyncMock, patch

import pytest

from app.core.agent_parts.critic import independent_model
from app.core.config import settings
from app.core.llm import openrouter_key
from app.core.llm.router import is_openrouter_model, same_model
from app.core.strategy_agent import guard
from app.core.strategy_agent.schemas import RoleSpec


@pytest.fixture(autouse=True)
def _no_key():
    saved = (openrouter_key._cached, openrouter_key._fetched_at)
    openrouter_key._cached = None
    with patch.object(settings.OPENROUTER, "API_KEY", None):
        yield
    openrouter_key._cached, openrouter_key._fetched_at = saved


def test_vendor_prefix_marks_an_openrouter_model():
    assert is_openrouter_model("google/gemini-2.5-flash")
    assert is_openrouter_model("anthropic/claude-sonnet-5.5")
    assert not is_openrouter_model("gemini-2.5-flash")
    assert not is_openrouter_model(None)
    assert same_model("google/gemini-2.5-flash", "gemini-2.5-flash")
    assert same_model("anthropic/claude-sonnet-5.5", "claude-sonnet-5-5")
    assert not same_model("google/gemini-2.5-flash", "gemini-3-flash-preview")


def test_builds_an_openrouter_client_with_the_key_and_standard_privacy():
    openrouter_key._cached = "sk-or-test"
    model = guard.default_models_factory("google/gemini-2.5-flash", 512)
    assert model is not None
    assert model.model_name == "google/gemini-2.5-flash"
    assert "openrouter.ai" in str(model.openai_api_base)
    assert model.extra_body["provider"]["data_collection"] == "deny"
    assert model.extra_body["provider"]["allow_fallbacks"] is True


def test_no_key_means_no_model_so_the_backup_runs():
    assert guard.default_models_factory("google/gemini-2.5-flash", 512) is None


def test_usage_names_openrouter_for_an_openrouter_model():
    assert guard._usage_provider("google/gemini-2.5-flash") == "openrouter"
    assert guard._usage_provider("gemini-2.5-flash") == "gemini"


def test_models_in_reads_every_model_a_request_names():
    req = {
        "roles": {
            "agent": {
                "model": "google/gemini-2.5-flash",
                "backupModel": "gemini-2.5-flash",
            }
        },
        "questions": {"model": "gpt-4.1-mini", "backup_model": None},
        "other": [{"model": "x"}],
    }
    assert sorted(guard.models_in(req)) == [
        "gemini-2.5-flash",
        "google/gemini-2.5-flash",
        "gpt-4.1-mini",
        "x",
    ]


@pytest.mark.asyncio
async def test_key_is_fetched_only_for_a_run_with_an_openrouter_model():
    with patch.object(openrouter_key, "refresh", AsyncMock()) as refresh:
        await guard.warm_openrouter_key(["gemini-2.5-flash", None])
        refresh.assert_not_awaited()
        await guard.warm_openrouter_key(["google/gemini-2.5-flash"])
        refresh.assert_awaited_once()


def test_critic_is_not_the_writers_model_reached_another_way():
    writer = RoleSpec.model_construct(model="gemini-2.5-flash", backup_model=None)
    critic = RoleSpec.model_construct(
        model="google/gemini-2.5-flash", backup_model="gpt-4.1-mini"
    )
    assert independent_model(critic, writer).model == "gpt-4.1-mini"

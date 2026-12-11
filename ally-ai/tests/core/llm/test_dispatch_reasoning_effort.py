"""reasoning_effort: sent to OpenAI reasoning models only, and only when asked."""

from unittest.mock import patch

import pytest

from app.core.llm import dispatch
from tests.core.llm.test_dispatch import Answer, gemini_client, openai_client

pytestmark = pytest.mark.asyncio


async def openai_kwargs(model, **kwargs):
    client = openai_client()
    with (
        patch.object(dispatch.settings.OPENAI, "API_KEY", "openai-key"),
        patch.object(dispatch, "_get_openai_client", return_value=client),
    ):
        await dispatch.generate_structured(
            schema=Answer, prompt="q", provider="openai", model=model, **kwargs
        )
    return client.chat.completions.create.await_args.kwargs


@pytest.mark.parametrize("model", ["gpt-5-mini", "o3-mini"])
async def test_sent_to_a_reasoning_model(model):
    kwargs = await openai_kwargs(model, reasoning_effort="low")
    assert kwargs["reasoning_effort"] == "low"


async def test_not_sent_to_other_models():
    kwargs = await openai_kwargs("gpt-4o-mini", reasoning_effort="low")
    assert "reasoning_effort" not in kwargs


async def test_not_sent_unless_asked():
    assert "reasoning_effort" not in await openai_kwargs("gpt-5-mini")


async def test_ignored_by_other_providers():
    client = gemini_client()
    with (
        patch.object(dispatch.settings.GEMINI, "API_KEY", "gemini-key"),
        patch.object(dispatch, "_get_gemini_client", return_value=client),
    ):
        parsed, _ = await dispatch.generate_structured(
            schema=Answer, prompt="q", provider="gemini", reasoning_effort="low"
        )
    assert parsed.answer == "a"


# MANUAL-TEST-10DEC #1: gpt-5.4-mini refused "minimal" with a 400, so every greeting and
# every upset turn got "Sorry, I couldn't answer that just now".
import pytest  # noqa: E402

from app.core.llm.dispatch import effort_for_model  # noqa: E402


@pytest.mark.parametrize(
    "model, effort, sent",
    [
        ("gpt-5.4-mini", "minimal", "none"),
        ("gpt-5.1", "minimal", "none"),
        ("gpt-5-mini", "minimal", "minimal"),
        ("gpt-5", "none", "minimal"),
        ("o4-mini", "none", "low"),
        ("gpt-5.4-mini", "low", "low"),
        ("gpt-5.4-mini", "none", "none"),
    ],
)
def test_effort_is_spelled_as_the_model_accepts_it(model, effort, sent):
    assert effort_for_model(model, effort) == sent


@pytest.mark.parametrize("effort", ["minimal", "low", "medium", "high", None])
def test_every_effort_the_agent_can_ask_for_is_accepted_by_gpt_5_4(effort):
    accepted = {"none", "low", "medium", "high", "xhigh"}
    if effort:
        assert effort_for_model("gpt-5.4-mini", effort) in accepted

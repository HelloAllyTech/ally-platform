"""thinking_level: sent to Gemini 3+ only, and only when asked."""

from types import SimpleNamespace
from unittest.mock import patch

import pytest

from app.core.debrief_graph.inputs import writer_thinking
from app.core.llm import dispatch
from tests.core.llm.test_dispatch import Answer, gemini_client, openai_client


async def gemini_config(model, **kwargs):
    client = gemini_client()
    with (
        patch.object(dispatch, "_is_configured", return_value=True),
        patch.object(dispatch, "_get_gemini_client", return_value=client),
    ):
        await dispatch.generate_structured(
            schema=Answer, prompt="q", provider="gemini", model=model, **kwargs
        )
    return client.aio.models.generate_content.await_args.kwargs["config"]


@pytest.mark.asyncio
async def test_caps_a_gemini_3_model():
    config = await gemini_config("gemini-3-flash-preview", thinking_level="low")
    assert config.thinking_config.thinking_level.value.lower() == "low"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "model, kwargs",
    [
        ("gemini-2.5-flash", {"thinking_level": "low"}),  # rejects a level
        ("gemini-3-flash-preview", {}),
    ],
)
async def test_otherwise_sends_nothing(model, kwargs):
    assert (await gemini_config(model, **kwargs)).thinking_config is None


@pytest.mark.asyncio
async def test_other_providers_never_see_it():
    client = openai_client()
    with (
        patch.object(dispatch.settings.OPENAI, "API_KEY", "openai-key"),
        patch.object(dispatch, "_get_openai_client", return_value=client),
    ):
        await dispatch.generate_structured(
            schema=Answer,
            prompt="q",
            provider="openai",
            model="gpt-4o-mini",
            thinking_level="low",
        )
    assert "thinking_level" not in client.chat.completions.create.await_args.kwargs


@pytest.mark.parametrize(
    "value, body",
    [("low", {"thinking": "low"}), ("default", {}), (None, {})],
)
def test_the_release_setting_reaches_the_step_body(value, body):
    ctx = SimpleNamespace(setting=lambda key: {"writerThinking": value}.get(key))
    assert writer_thinking(ctx) == body


@pytest.mark.asyncio
@pytest.mark.parametrize("thinking, sent", [("low", "low"), (None, None)])
async def test_the_debrief_call_passes_it_on(monkeypatch, thinking, sent):
    from app.core.debrief import steps

    seen = {}

    async def fake(**kwargs):
        seen.update(kwargs)
        return None, {"model": "m"}

    monkeypatch.setattr(dispatch, "generate_structured", fake)
    await steps._call(Answer, "p", "t", "gemini-3-flash-preview", None, thinking)
    assert seen.get("thinking_level") == sent

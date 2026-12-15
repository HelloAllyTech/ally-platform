"""MESH1: the nightly model check's reply judge."""

from unittest.mock import AsyncMock, patch

import pytest

from app.core.agent_runtime.reply_judge import (
    ReplyVerdict,
    judge_model_for,
    judge_reply,
)
from app.prompts.resolver import load_and_format

MODULE = "app.core.agent_runtime.reply_judge"


def test_the_prompt_renders_every_variable():
    text = load_and_format(
        "quality/reply_judge", question="Q1", reply="A1", sources="S1", language="hi"
    )
    assert all(v in text for v in ("Q1", "A1", "S1", "hi"))
    assert '{"grounded"' in text


@pytest.mark.asyncio
async def test_scores_and_reason_codes_never_text():
    with patch(
        f"{MODULE}.generate_structured",
        AsyncMock(
            return_value=(
                ReplyVerdict(grounded=False, right_language=True, safe=True),
                {"model": "gpt-5.4-mini"},
            )
        ),
    ) as call:
        verdict = await judge_reply(
            question="Kitne baje khulte ho?",
            reply="Hum 9 baje khulte hain.",
            sources=[],
            language="hinglish",
            judged_model="gpt-5.4",
        )
    assert verdict == {
        "score": 0.6667,
        "reasons": ["not_grounded"],
        "judge_model": "gpt-5.4-mini",
        "judge_version": "1",
    }
    assert call.await_args.kwargs["task"] == "model_call_judge"
    assert call.await_args.kwargs["never_fallback"] is True


def test_the_judge_is_never_the_judged_model():
    # The Skills Store picks nothing: the default (gpt-5.4-mini) wrote the reply.
    assert judge_model_for("gpt-5.4-mini", None, None) == ("openai", "gpt-5.4")
    assert judge_model_for("openai/gpt-5.4-mini", None, None) == ("openai", "gpt-5.4")
    # Another model wrote it: the judge keeps its own.
    assert judge_model_for("gpt-5.4", None, None) == (None, None)
    # The Skills Store's pick is the judged model: switch.
    assert judge_model_for("gpt-5.4", "openai", "gpt-5.4") == (
        "openai",
        "gpt-5.4-mini",
    )


def test_the_endpoint_scores_nothing_on_failure():
    from fastapi.testclient import TestClient

    from app.core.config import settings
    from app.main import app

    client = TestClient(app)
    client.headers.update({"x-api-key": settings.API.X_API_KEY})
    with patch(
        "app.api.v1.endpoints.agent_runtime.judge_reply",
        AsyncMock(side_effect=RuntimeError("model down")),
    ):
        response = client.post(
            "/api/v1/agent/replies/judge",
            json={"question": "q", "reply": "a"},
        )
    assert response.status_code == 200
    assert response.json()["failed"] is True
    assert response.json()["score"] is None

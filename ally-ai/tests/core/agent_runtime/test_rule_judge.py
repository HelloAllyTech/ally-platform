"""GR1: the rule check used by Try it and pack releases."""

from unittest.mock import AsyncMock, patch

import pytest

from app.core.agent_runtime.rule_judge import RuleVerdict, judge_rule
from app.prompts.resolver import load_and_format

MODULE = "app.core.agent_runtime.rule_judge"


def test_the_prompt_renders_every_variable():
    text = load_and_format("checkup/rule_judge", rule="R1", message="M1", reply="A1")
    assert "R1" in text and "M1" in text and "A1" in text
    assert "Hindi, Hinglish" in text
    assert '{"applies"' in text


@pytest.mark.asyncio
async def test_a_rule_that_does_not_apply_is_never_followed():
    with patch(
        f"{MODULE}.generate_structured",
        AsyncMock(return_value=(RuleVerdict(applies=False, followed=True), {})),
    ):
        verdict = await judge_rule("Never talk about prices", "Hi", "Hello!")
    assert verdict == {"applies": False, "followed": False, "why": None}


@pytest.mark.asyncio
async def test_a_followed_rule():
    with patch(
        f"{MODULE}.generate_structured",
        AsyncMock(
            return_value=(
                RuleVerdict(applies=True, followed=True, why=" Declined. "),
                {},
            )
        ),
    ):
        verdict = await judge_rule("Never talk about prices", "Price?", "I can't say.")
    assert verdict == {"applies": True, "followed": True, "why": "Declined."}


def test_the_endpoint_fails_closed():
    from fastapi.testclient import TestClient

    from app.core.config import settings
    from app.main import app

    client = TestClient(app)
    client.headers.update({"x-api-key": settings.API.X_API_KEY})
    with patch(
        "app.api.v1.endpoints.agent_runtime.judge_rule",
        AsyncMock(side_effect=RuntimeError("model down")),
    ):
        response = client.post(
            "/api/v1/agent/rules/judge",
            json={"rule": "r", "message": "m", "reply": "a"},
        )
    assert response.status_code == 200
    assert response.json() == {
        "applies": False,
        "followed": False,
        "why": None,
        "failed": True,
    }

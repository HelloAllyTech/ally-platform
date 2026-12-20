import json

import httpx
import pytest

from app.core.decision_cards import (
    DecisionCardRefused,
    DecisionCardsClient,
    decision_card,
)


def client(handler):
    return DecisionCardsClient(
        "http://be", api_key="k", transport=httpx.MockTransport(handler)
    )


def card(**over):
    return decision_card(
        external_ref="run-1",
        recipient_user_id=7,
        title="Send the reminder?",
        options=[{"key": "a", "label": "Send it"}, {"key": "b", "label": "Hold it"}],
        sources=[{"label": "The run", "url": "/product-hub"}],
        **over,
    )


def test_body_uses_the_endpoint_names_and_leaves_out_what_is_unset():
    body = card()
    assert body["source"] == "agents_v2"
    assert body["externalRef"] == "run-1" and body["recipientUserId"] == 7
    assert body["options"][1] == {"key": "b", "label": "Hold it"}
    assert "context" not in body and "format" not in body
    assert card(context="Why", fmt="yes_no")["format"] == "yes_no"


def test_source_strategy_is_not_allowed():
    with pytest.raises(ValueError):
        card(source="strategy")


@pytest.mark.asyncio
async def test_post_sends_the_key_and_the_card():
    seen = {}

    def handler(req: httpx.Request):
        seen["url"], seen["key"] = str(req.url), req.headers["x-api-key"]
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"posted": True, "id": "c1", "created": True})

    out = await client(handler).post(card())
    assert out["id"] == "c1"
    assert seen["url"] == "http://be/v1/internal/agent/decision-cards"
    assert seen["key"] == "k" and seen["body"]["title"] == "Send the reminder?"


@pytest.mark.asyncio
async def test_a_recipient_without_the_hub_is_not_posted():
    out = await client(lambda r: httpx.Response(200, json={"posted": False})).post(
        card()
    )
    assert out == {"posted": False}


@pytest.mark.asyncio
async def test_a_refused_card_raises_with_the_reason():
    def handler(_):
        return httpx.Response(400, json={"message": "Title is too short"})

    with pytest.raises(DecisionCardRefused, match="too short"):
        await client(handler).post(card())


@pytest.mark.asyncio
async def test_server_errors_are_raised_for_the_callers_retry():
    with pytest.raises(httpx.HTTPStatusError):
        await client(lambda r: httpx.Response(503, json={})).post(card())


@pytest.mark.asyncio
async def test_get_and_withdraw_name_the_card_by_source_and_ref():
    urls = []

    def handler(req: httpx.Request):
        urls.append((req.method, req.url.raw_path.decode()))
        if req.method == "GET":
            return httpx.Response(
                200,
                json={"id": "c1", "status": "answered", "answer": {"optionKey": "a"}},
            )
        return httpx.Response(200, json={"withdrawn": True})

    c = client(handler)
    got = await c.get("run/1")
    assert got["answer"] == {"optionKey": "a"}
    assert await c.withdraw("run/1", "pm_agent") is True
    assert urls == [
        ("GET", "/v1/internal/agent/decision-cards/agents_v2/run%2F1"),
        ("DELETE", "/v1/internal/agent/decision-cards/pm_agent/run%2F1"),
    ]

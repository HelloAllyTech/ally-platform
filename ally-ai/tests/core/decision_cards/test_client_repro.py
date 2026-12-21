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


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        ["Title is too short"],
        "Title is too short",
        400,
    ],
)
async def test_refused_card_with_non_object_json_body_still_raises_refused(body):
    def handler(_):
        return httpx.Response(400, json=body)

    with pytest.raises(DecisionCardRefused, match=r"refused \(400\)"):
        await client(handler).post(card())

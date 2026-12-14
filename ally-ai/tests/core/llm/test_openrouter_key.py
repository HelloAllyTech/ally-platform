"""MESH1: the OpenRouter key fetched from ally-be (set in Assistants admin)."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest

from app.core.llm import openrouter_key

pytestmark = pytest.mark.asyncio

SCREEN_KEY = "sk-or-v1-screen-key-0000000000000000ABCD"


@pytest.fixture(autouse=True)
def fresh():
    openrouter_key.reset()
    with (
        patch.object(openrouter_key.settings.ALLY_CORE, "ENDPOINT", "http://be"),
        patch.object(openrouter_key.settings.ALLY_CORE, "API_KEY", "svc-key"),
        patch.object(openrouter_key.settings.OPENROUTER, "API_KEY", None),
    ):
        yield
    openrouter_key.reset()


def client(status=200, body=None, error=None):
    get = AsyncMock(
        side_effect=error,
        return_value=SimpleNamespace(
            status_code=status, json=lambda: body if body is not None else {}
        ),
    )
    return SimpleNamespace(get=get)


async def test_fetches_the_screen_key_with_the_service_key_and_caches_it():
    http = client(body={"apiKey": SCREEN_KEY})
    assert await openrouter_key.refresh(http) == SCREEN_KEY
    url = http.get.await_args.args[0]
    headers = http.get.await_args.kwargs["headers"]
    assert url == "http://be/api/v1/internal/model-router/key"
    assert headers["x-api-key"] == "svc-key"
    # Cached for 5 minutes: no second fetch.
    await openrouter_key.refresh(http)
    assert http.get.await_count == 1
    assert openrouter_key.current() == SCREEN_KEY


async def test_falls_back_to_the_env_key_when_none_is_set_on_the_screen():
    with patch.object(openrouter_key.settings.OPENROUTER, "API_KEY", "sk-env"):
        assert await openrouter_key.refresh(client(body={"apiKey": None})) == "sk-env"


async def test_keeps_the_last_key_when_ally_be_fails_and_never_logs_the_body(caplog):
    await openrouter_key.refresh(client(body={"apiKey": SCREEN_KEY}))
    openrouter_key._fetched_at = None
    assert await openrouter_key.refresh(client(error=OSError("down"))) == SCREEN_KEY
    openrouter_key._fetched_at = None
    assert (
        await openrouter_key.refresh(client(status=500, body={"apiKey": SCREEN_KEY}))
        == SCREEN_KEY
    )
    assert SCREEN_KEY not in caplog.text


async def test_no_key_anywhere_means_none():
    assert await openrouter_key.refresh(client(body={})) is None


async def test_fetches_at_once_on_a_freshly_booted_host():
    # Monotonic time starts near 0 after boot: the first refresh must still fetch.
    with patch.object(openrouter_key.time, "monotonic", return_value=1.0):
        assert openrouter_key.is_stale()
        http = client(body={"apiKey": SCREEN_KEY})
        assert await openrouter_key.refresh(http) == SCREEN_KEY
        assert http.get.await_count == 1

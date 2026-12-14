"""MESH1: the OpenRouter key, as Ally admins set it in Assistants admin.

ally-be stores the key encrypted and serves it to this service only, over the
service key (``GET /api/v1/internal/model-router/key``). It is held here in
memory for 5 minutes, never logged, never put in a ticket or a model call log,
and only ever sent to OpenRouter in the Authorization header.

Order: the key set on the screen (from ally-be), then ``OPENROUTER__API_KEY``,
then none. A failed fetch keeps the last key fetched (or the env key), so an
ally-be hiccup never stops routed calls; with no key at all the router takes
today's path.
"""

from __future__ import annotations

import time
from typing import Optional

import httpx

from app.core.config import settings
from app.utils.logger import get_logger

logger = get_logger(__name__)

CACHE_SECONDS = 300
KEY_PATH = "/api/v1/internal/model-router/key"

_cached: Optional[str] = None
# None until the first fetch: monotonic time starts near 0 on a freshly booted host,
# so 0.0 would read as "fetched just now" for the first 5 minutes.
_fetched_at: Optional[float] = None
_fetching = False


def current() -> Optional[str]:
    """The key to use now, without waiting: the last fetched, else the env key."""
    return _cached or settings.OPENROUTER.API_KEY or None


def is_stale(now: Optional[float] = None) -> bool:
    if _fetched_at is None:
        return True
    return ((now or time.monotonic()) - _fetched_at) >= CACHE_SECONDS


async def refresh(client: Optional[httpx.AsyncClient] = None) -> Optional[str]:
    """Fetch the key from ally-be when the cached one is stale. Never raises."""
    global _cached, _fetched_at, _fetching
    if _fetching or not is_stale():
        return current()
    endpoint = getattr(settings.ALLY_CORE, "ENDPOINT", None)
    api_key = getattr(settings.ALLY_CORE, "API_KEY", None)
    if not endpoint or not api_key:
        return current()
    _fetching = True
    try:
        own = client is None
        http = client or httpx.AsyncClient(timeout=httpx.Timeout(5.0))
        try:
            response = await http.get(
                f"{endpoint}{KEY_PATH}",
                headers={"x-api-key": api_key, "Accept": "application/json"},
            )
        finally:
            if own:
                await http.aclose()
        if response.status_code == 200:
            value = (response.json() or {}).get("apiKey")
            _cached = value if isinstance(value, str) and value else None
        else:
            # The status only: never the body, which could carry the key.
            logger.warning(
                "OpenRouter key fetch from ally-be answered %s", response.status_code
            )
        _fetched_at = time.monotonic()
    except Exception as e:  # noqa: BLE001 — keep the last key on any failure
        logger.warning("OpenRouter key fetch from ally-be failed: %s", type(e).__name__)
        _fetched_at = time.monotonic()
    finally:
        _fetching = False
    return current()


def reset() -> None:
    """Tests only."""
    global _cached, _fetched_at, _fetching
    _cached, _fetched_at, _fetching = None, None, False

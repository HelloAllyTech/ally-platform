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
from typing import Dict, Optional, Tuple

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


# ── MESH2: a builder's own key, per billing account ───────────────────────
#
# The route ticket names the paying account (``keyRef``), never a key. Its key is
# fetched from the same endpoint with ``?ref=`` and kept here 5 minutes. ally-be
# answers null when the account doesn't pay with its own key or OpenRouter
# refused it: then there is no key, and the call is refused (never Ally's key in
# its place). A failed fetch keeps the last answer for that account.

_OWN_MAX = 256
_own: Dict[str, Tuple[Optional[str], float]] = {}


def own_current(ref: Optional[str]) -> Optional[str]:
    """The account's own key as last fetched, or None."""
    if not ref:
        return None
    entry = _own.get(ref)
    return entry[0] if entry else None


async def refresh_own(
    ref: Optional[str], client: Optional[httpx.AsyncClient] = None
) -> Optional[str]:
    """Fetch an account's own key when its cached answer is stale. Never raises."""
    if not ref:
        return None
    now = time.monotonic()
    entry = _own.get(ref)
    if entry is not None and now - entry[1] < CACHE_SECONDS:
        return entry[0]
    endpoint = getattr(settings.ALLY_CORE, "ENDPOINT", None)
    api_key = getattr(settings.ALLY_CORE, "API_KEY", None)
    if not endpoint or not api_key:
        return own_current(ref)
    value = own_current(ref)
    try:
        own = client is None
        http = client or httpx.AsyncClient(timeout=httpx.Timeout(5.0))
        try:
            response = await http.get(
                f"{endpoint}{KEY_PATH}",
                params={"ref": ref},
                headers={"x-api-key": api_key, "Accept": "application/json"},
            )
        finally:
            if own:
                await http.aclose()
        if response.status_code == 200:
            got = (response.json() or {}).get("apiKey")
            value = got if isinstance(got, str) and got else None
        else:
            # The status only: never the body, which could carry the key.
            logger.warning(
                "Own key fetch from ally-be answered %s", response.status_code
            )
    except Exception as e:  # noqa: BLE001 — keep the last answer on any failure
        logger.warning("Own key fetch from ally-be failed: %s", type(e).__name__)
    if len(_own) >= _OWN_MAX and ref not in _own:
        _own.pop(next(iter(_own)))
    _own[ref] = (value, now)
    return value


def reset() -> None:
    """Tests only."""
    global _cached, _fetched_at, _fetching
    _cached, _fetched_at, _fetching = None, None, False
    _own.clear()

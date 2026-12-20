"""The caller of ally-be's agent endpoint for Decisions cards.

Product Hub -> Decisions is the one place the owner decides what an agent
needs (`POST {be}/v1/internal/agent/decision-cards`, the platform `x-api-key`).
An agent posts a card, carries on, and reads the answer later (`get`); a card
that no longer matters is taken back (`withdraw`). Posting the same
`external_ref` twice is safe, so a retried run never asks twice.

A recipient without the Hub is not given a card: `post` answers
`posted: False` and the agent carries on without asking (it never waits on a
card that was not stored). A refusal of the card itself (4xx) raises
`DecisionCardRefused` with ally-be's reason; the network and 5xx raise `httpx`
errors for the caller's retry policy.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Sequence
from urllib.parse import quote

import httpx

TIMEOUT_S = 10.0

#: What ally-be accepts from a machine (never `strategy`: its own bridge owns those).
SOURCES = ("agents_v2", "pm_agent", "bug_hunter", "hub_agent", "other")


class DecisionCardRefused(Exception):
    """ally-be refused the card (a rule of the card), with its reason."""


def decision_card(
    *,
    external_ref: str,
    recipient_user_id: int,
    title: str,
    options: Sequence[Dict[str, Any]],
    sources: Sequence[Dict[str, str]],
    context: Optional[str] = None,
    fmt: Optional[str] = None,
    format_config: Optional[Dict[str, Any]] = None,
    recommended_reason: Optional[str] = None,
    allow_free_text: bool = False,
    allow_not_sure: bool = False,
    priority: str = "normal",
    source: str = "agents_v2",
) -> Dict[str, Any]:
    """The request body for one card; ally-be checks every rule."""
    if source not in SOURCES:
        raise ValueError(f"source must be one of {', '.join(SOURCES)}")
    body: Dict[str, Any] = {
        "source": source,
        "externalRef": external_ref,
        "recipientUserId": recipient_user_id,
        "title": title,
        "options": list(options),
        "sources": list(sources),
        "allowFreeText": allow_free_text,
        "allowNotSure": allow_not_sure,
        "priority": priority,
    }
    if context:
        body["context"] = context
    if fmt:
        body["format"] = fmt
    if format_config:
        body["formatConfig"] = format_config
    if recommended_reason:
        body["recommendedReason"] = recommended_reason
    return body


class DecisionCardsClient:
    def __init__(
        self,
        base_url: str,
        *,
        api_key: Optional[str] = None,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ) -> None:
        if api_key is None:
            from app.core.config import settings

            api_key = settings.API.X_API_KEY
        self._root = base_url.rstrip("/") + "/v1/internal/agent/decision-cards"
        self._client = httpx.AsyncClient(
            headers={"x-api-key": api_key},
            timeout=TIMEOUT_S,
            transport=transport,
        )

    def __repr__(self) -> str:  # never the headers
        return "DecisionCardsClient()"

    async def aclose(self) -> None:
        await self._client.aclose()

    @staticmethod
    def _ok(res: httpx.Response) -> Any:
        if 400 <= res.status_code < 500:
            try:
                reason = res.json().get("message")
            except ValueError:
                reason = None
            if isinstance(reason, list):
                reason = "; ".join(str(r) for r in reason)
            raise DecisionCardRefused(str(reason or f"refused ({res.status_code})"))
        res.raise_for_status()
        return res.json()

    async def post(self, card: Dict[str, Any]) -> Dict[str, Any]:
        """`{posted, id?, created?}`; `posted` is False without a Hub."""
        return self._ok(await self._client.post(self._root, json=card))

    async def get(self, external_ref: str, source: str = "agents_v2") -> Dict[str, Any]:
        """`{id, status, answer, answeredAt}`; `status` is open until decided."""
        return self._ok(
            await self._client.get(
                f"{self._root}/{source}/{quote(external_ref, safe='')}"
            )
        )

    async def withdraw(self, external_ref: str, source: str = "agents_v2") -> bool:
        """Takes back a card; False when it was already decided."""
        out = self._ok(
            await self._client.delete(
                f"{self._root}/{source}/{quote(external_ref, safe='')}"
            )
        )
        return bool(out.get("withdrawn"))


def options_from_labels(labels: List[str]) -> List[Dict[str, str]]:
    """Plain option dicts from labels: keys `a`, `b`, `c`… in order."""
    return [{"key": chr(97 + i), "label": label} for i, label in enumerate(labels)]

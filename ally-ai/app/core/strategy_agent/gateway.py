"""ally-be's shared agent gateway, as the Strategy Agent's graphs call it.

`POST {gateway_url}/tools/:name`, Bearer run token (ally-be
`src/agent-gateway/`). Refusals (`{refused}`) and failures (`{ok: false}`) are
answers; only a bad token (401) or unknown agent (403) is an HTTP error.

Write calls carry `x-agent-call-id`. ally-be stores each finished write by
(agent, run, call id) under a unique key and answers a repeat with the stored
answer, so a RetryPolicy retry, or a resumed run redoing a node that died
mid-way, never writes twice.

Results are bounded here (`MAX_RESULT_CHARS`): the gateway returns the whole
fenced object, where the in-process engine cut it before the model saw it.
"""

from __future__ import annotations

import json
from typing import Any, Dict, Optional, Protocol

import httpx
from langgraph.types import RetryPolicy

from app.core.debrief_graph.gateway import GatewayError, is_transient

#: In-process: STRATEGY_RUNTIME.TOOL_RESULT_MAX_CHARS.
MAX_RESULT_CHARS = 12_000
TOOL_TIMEOUT_S = 60.0

#: Gateway tools that did not answer (network, 5xx, 429) are retried.
GATEWAY_RETRY = RetryPolicy(max_attempts=3, initial_interval=0.5, retry_on=is_transient)

__all__ = [
    "GATEWAY_RETRY",
    "GatewayError",
    "HttpStrategyGateway",
    "StrategyGateway",
    "bound_result",
]


class StrategyGateway(Protocol):
    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]: ...

    async def aclose(self) -> None: ...


def bound_result(result: Dict[str, Any], limit: int = MAX_RESULT_CHARS) -> Any:
    """The result as a model may see it: whole when small, else cut text with a note."""
    text = json.dumps(result, ensure_ascii=False, default=str)
    if len(text) <= limit:
        return result
    return {"truncated": True, "text": text[:limit]}


class HttpStrategyGateway:
    def __init__(self, base_url: str, token: str, timeout_s: float = TOOL_TIMEOUT_S):
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout_s,
        )

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]:
        headers = {"x-agent-call-id": call_id} if call_id else None
        try:
            res = await self._client.post(f"/tools/{tool}", json=body, headers=headers)
        except httpx.HTTPError as e:
            raise GatewayError(tool, None, type(e).__name__) from e
        if res.status_code >= 400:
            raise GatewayError(tool, res.status_code, res.text[:200])
        return res.json()

    async def aclose(self) -> None:
        await self._client.aclose()

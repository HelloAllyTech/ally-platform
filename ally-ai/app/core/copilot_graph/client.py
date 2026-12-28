"""ally-be's Copilot core gateway, as the graph calls it (AF1-LOOP-DESIGN.md §5a).

`POST {gateway_url}/context`, `/tools/:name` and `/propose/:name`, with the run's
`copilot_run` token. Refusals (`{refused, code}`) and failures (`{ok: false}`) are
answers; a write carries `x-agent-call-id` so a retry or a resumed node never
writes twice. The client rides in the runtime context, so its token is never
checkpointed.
"""

from __future__ import annotations

from typing import Any, Dict, Optional

import httpx

from app.core.copilot_graph.gateway import Refused, StaleCard
from app.core.debrief_graph.gateway import GatewayError

TOOL_TIMEOUT_S = 30.0


def _refusal(answer: Dict[str, Any]) -> Refused:
    return Refused(
        str(answer.get("refused") or answer.get("error") or "refused"),
        code=str(answer.get("code") or "refused"),
        who=str(answer.get("who") or ""),
        action=str(answer.get("action") or ""),
    )


class HttpCopilotGateway:
    def __init__(self, base_url: str, token: str, timeout_s: float = TOOL_TIMEOUT_S):
        self._client = httpx.AsyncClient(
            base_url=base_url.rstrip("/"),
            headers={"Authorization": f"Bearer {token}"},
            timeout=timeout_s,
        )

    async def _post(
        self, path: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]:
        headers = {"x-agent-call-id": call_id} if call_id else None
        try:
            res = await self._client.post(path, json=body, headers=headers)
        except httpx.HTTPError as e:
            raise GatewayError(path, None, type(e).__name__) from e
        if res.status_code >= 400:
            raise GatewayError(path, res.status_code, res.text[:200])
        return res.json()

    async def context(self) -> Dict[str, Any]:
        return await self._post("/context", {})

    async def look(self, tool: str, args: Dict[str, Any]) -> Dict[str, Any]:
        return await self._post(f"/tools/{tool}", args)

    async def propose(
        self, tool: str, args: Dict[str, Any], *, step_id: str
    ) -> Dict[str, Any]:
        answer = await self._post(f"/propose/{tool}", {**args, "step_id": step_id})
        if answer.get("refused") or answer.get("ok") is False:
            raise _refusal(answer)
        return answer

    async def act(
        self,
        tool: str,
        args: Dict[str, Any],
        *,
        call_id: str,
        before_hash: str,
        confirmation_id: str,
    ) -> Dict[str, Any]:
        body = {
            **args,
            "confirmation_id": confirmation_id,
            "before_hash": before_hash,
        }
        answer = await self._post(f"/tools/{tool}", body, call_id)
        if answer.get("code") == "stale":
            raise StaleCard()
        if answer.get("refused") or answer.get("ok") is False:
            raise _refusal(answer)
        return answer

    async def aclose(self) -> None:
        await self._client.aclose()

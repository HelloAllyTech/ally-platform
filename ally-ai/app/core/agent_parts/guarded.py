"""Run-guard middleware for `create_agent` loops (the researcher).

Each model call of the loop reserves its worst case against the run's cap
before it starts and is booked (spend, circuit breaker, `llm_usage`) after,
exactly as `RunGuard.structured` does for single calls. On the loop's last
allowed call the submit tool is forced, so a capped loop still ends with a
structured submission rather than nothing.
"""

from __future__ import annotations

import json
import time
from typing import Any, Dict, List, Optional

from langchain.agents.middleware import AgentMiddleware

from app.core.strategy_agent.guard import RunGuard
from app.core.strategy_agent.schemas import RoleSpec


class BudgetSpent(Exception):
    """The next call could pass the run's cap: it never started."""


def _chars(request: Any) -> int:
    system = getattr(request, "system_message", None)
    total = len(str(getattr(system, "content", "") or ""))
    total += sum(len(str(m.content)) for m in request.messages or [])
    for t in request.tools or []:
        spec = t if isinstance(t, dict) else getattr(t, "args", {})
        total += len(json.dumps(spec, default=str)) + len(
            str(getattr(t, "description", ""))
        )
    return total


class GuardMiddleware(AgentMiddleware):
    def __init__(
        self,
        guard: RunGuard,
        role_name: str,
        role: RoleSpec,
        names: List[str],
        force_tool: Optional[str] = None,
        force_from_call: Optional[int] = None,
        require_tool: bool = False,
    ) -> None:
        super().__init__()
        self.guard = guard
        self.role_name = role_name
        self.role = role
        self.names = names
        self.force_tool = force_tool
        self.force_from_call = force_from_call
        #: Every call must be a tool call ("any"), so a loop can only end by submitting.
        self.require_tool = require_tool
        self.count = 0
        self.calls: List[Dict[str, Any]] = []

    async def awrap_model_call(self, request, handler):  # type: ignore[override]
        self.count += 1
        if (
            self.force_tool
            and self.force_from_call
            and self.count >= self.force_from_call
        ):
            request = request.override(tool_choice=self.force_tool)
        elif self.require_tool:
            request = request.override(tool_choice="any")
        if not self.guard.can_start(self.names, _chars(request), self.role.max_tokens):
            raise BudgetSpent()
        started = time.monotonic()
        response = await handler(request)
        raw = response.result[-1] if response.result else None
        self.calls.append(
            self.guard.book(
                self.role_name,
                self.role,
                raw,
                self.names,
                int((time.monotonic() - started) * 1000),
            )
        )
        return response

"""What the harness drives: an agent that does runs through the gateway.

The shape follows the run contract in ``docs/strategy-agent/port-langgraph.md`` §2:
ally-be claims a run, calls ally-ai with the run's kind and inputs, the graph acts only
through gateway tools, and returns a result. From chunk 15 the LangGraph graphs plug in
here with a thin adapter; in chunk 13 the stub agent does.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Literal, Optional, Protocol

RunKind = Literal["discovery", "fast", "deep"]


@dataclass
class RunRequest:
    kind: RunKind
    run_id: str
    #: For a fast pass: the answer just given, as ally-be stores it.
    answer: Optional[Dict[str, Any]] = None
    #: For a fast pass: the card it answers.
    card: Optional[Dict[str, Any]] = None


@dataclass
class RunResult:
    status: Literal["succeeded", "failed"] = "succeeded"
    #: The agent's own model spend in USD (the harness's own spend is counted apart).
    spend_usd: float = 0.0
    steps: List[str] = field(default_factory=list)
    error: Optional[str] = None


class Gateway(Protocol):
    async def call(
        self, name: str, tool_input: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]: ...


class EvalAgent(Protocol):
    #: Stamped on every report, so reports of different agents are never compared.
    name: str
    version: str

    async def run(self, request: RunRequest, gateway: Gateway) -> RunResult: ...

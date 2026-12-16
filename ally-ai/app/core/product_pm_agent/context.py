"""What every node of a shadow run reads besides its state (LangGraph runtime
context)."""

from __future__ import annotations

from dataclasses import dataclass

from app.core.product_pm_agent.llm import ShadowLlm
from app.core.product_pm_agent.schemas import ShadowRunRequest
from app.core.strategy_agent.gateway import StrategyGateway


@dataclass
class ShadowContext:
    request: ShadowRunRequest
    llm: ShadowLlm
    #: ally-be's shared agent gateway, with this run's token (agent `pm_agent_shadow`).
    gateway: StrategyGateway
    #: Wall-clock deadline of the whole run (time.time() seconds).
    run_deadline: float

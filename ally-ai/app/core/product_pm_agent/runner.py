"""Start one shadow run in the background and report its end to ally-be.

ally-be posts the packed inputs and gets 202 at once (a run takes up to ~20 minutes,
longer than ally-be should hold a request open, and ally-be redeploys often). The graph
reports through the gateway's `submit_shadow_result`; if the run fails before that, this
reports the failure the same way, so ally-be's row never waits for its stale timeout
when it need not.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any, Callable, Dict, Optional, Set

from langsmith.run_helpers import tracing_context

from app.core.product_pm_agent.context import ShadowContext
from app.core.product_pm_agent.graph import build_shadow_graph
from app.core.product_pm_agent.ledger import RunLedger
from app.core.product_pm_agent.llm import ShadowLlm
from app.core.product_pm_agent.schemas import ShadowRunRequest
from app.core.strategy_agent.gateway import HttpStrategyGateway, StrategyGateway
from app.core.strategy_agent.guard import default_models_factory
from app.utils.logger import get_logger

logger = get_logger(__name__)

_GRAPH = None
_RUNNING: Set[str] = set()
_TASKS: Set[asyncio.Task] = set()


def graph():
    global _GRAPH
    if _GRAPH is None:
        _GRAPH = build_shadow_graph()
    return _GRAPH


async def run_shadow(
    req: ShadowRunRequest,
    *,
    gateway: Optional[StrategyGateway] = None,
    models_factory: Callable[..., Any] = default_models_factory,
) -> Dict[str, Any]:
    """Run the graph to its end. Returns the final state (tests read it)."""
    own = gateway is None
    gw = gateway or HttpStrategyGateway(req.gateway_url, req.token)
    ledger = RunLedger(req.cap_usd, req.limits.critic_share, req.limits.lane_max_share)
    ctx = ShadowContext(
        request=req,
        llm=ShadowLlm(req.run_id, ledger, req.prices, models_factory),
        gateway=gw,
        run_deadline=time.time() + req.limits.run_timeout_s,
    )
    try:
        with tracing_context(enabled=False):
            return await graph().ainvoke(
                {},
                {"run_name": "pm_agent_shadow", "metadata": {"run_id": req.run_id}},
                context=ctx,
            )
    except (
        Exception
    ) as e:  # noqa: BLE001 - reported to ally-be, never raised to the client
        error = f"{type(e).__name__}: {e}"[:500]
        logger.error("pm agent shadow %s failed: %s", req.run_id, type(e).__name__)
        try:
            await gw.call(
                "submit_shadow_result",
                {
                    "spentUsd": ledger.spent,
                    "status": "failed",
                    "findings": [],
                    "log": {},
                    "error": error,
                },
                call_id=f"{req.run_id}:submit",
            )
        except Exception:  # noqa: BLE001 - ally-be's stale timeout will close it
            pass
        return {"status": "failed", "error": error, "spent_usd": ledger.spent}
    finally:
        if own:
            try:
                await gw.aclose()
            except Exception:  # noqa: BLE001
                pass


def start_in_background(req: ShadowRunRequest) -> bool:
    """False when this run id is already running in this process."""
    if req.run_id in _RUNNING:
        return False
    _RUNNING.add(req.run_id)

    async def _go() -> None:
        try:
            await run_shadow(req)
        finally:
            _RUNNING.discard(req.run_id)

    task = asyncio.create_task(_go())
    _TASKS.add(task)
    task.add_done_callback(_TASKS.discard)
    return True

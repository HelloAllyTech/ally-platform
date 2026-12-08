"""Start, resume or read back one strategy run (thread id = the `strategy_runs` id).

- A new run id starts the graph.
- A run id whose thread stopped part-way (ally-ai or ally-be died, a timeout)
  continues from its last checkpoint: finished nodes don't run again, so the
  interpreter is not paid twice, and write nodes replay through call ids.
- A finished run id answers the result stored in its checkpoint.

Spend is the sum of the steps' cost in the checkpoint, so a resumed run reports
what the earlier attempt spent too (ally-be books it only from a result).
Never traced to LangSmith (P7).
"""

from __future__ import annotations

from typing import Any, Callable, Dict, Optional

from langgraph.graph.state import CompiledStateGraph
from langsmith.run_helpers import tracing_context

from app.core.strategy_agent.deep_pass import DeepContext
from app.core.strategy_agent.fast_pass import FastContext
from app.core.strategy_agent.gateway import HttpStrategyGateway, StrategyGateway
from app.core.strategy_agent.guard import RunGuard, default_models_factory
from app.core.strategy_agent.schemas import StrategyRunRequest
from app.utils.logger import get_logger

logger = get_logger(__name__)


def _result(state: Dict[str, Any], resumed: bool, error: Optional[str] = None):
    steps = state.get("steps") or []
    status = state.get("status") or "failed"
    if error:
        status = "failed"
    return {
        "status": status,
        "steps": steps,
        "estimated_cost_usd": round(
            sum(float(s.get("cost_usd") or 0) for s in steps), 4
        ),
        "refusals": state.get("refusals") or [],
        "error": error or state.get("error"),
        "resumed": resumed,
    }


async def run_strategy(
    graph: CompiledStateGraph,
    req: StrategyRunRequest,
    *,
    gateway: Optional[StrategyGateway] = None,
    models_factory: Callable = default_models_factory,
    context_cls: Optional[type] = None,
    recursion_limit: int = 40,
) -> Dict[str, Any]:
    config = {
        "configurable": {"thread_id": req.run_id},
        "recursion_limit": recursion_limit,
        "run_name": f"strategy_{req.kind}",
        "metadata": {"run_id": req.run_id},
    }
    snapshot = await graph.aget_state(config)
    if snapshot.values.get("status") and not snapshot.next:
        return _result(snapshot.values, resumed=True)
    started = bool(snapshot.values)
    spent_before = sum(
        float(s.get("cost_usd") or 0) for s in snapshot.values.get("steps") or []
    )
    own_gateway = gateway is None
    gw = gateway or HttpStrategyGateway(req.gateway_url, req.token)
    if context_cls is None:
        context_cls = FastContext if req.kind == "fast" else DeepContext
    ctx = context_cls(
        request=req,
        # The cap ally-be sends is what is left of the run; an earlier attempt's
        # spend was not booked by ally-be yet, so it still counts here.
        guard=RunGuard(
            req.run_id,
            req.cap_usd,
            req.prices,
            models_factory=models_factory,
            spent_usd=spent_before,
        ),
        gateway=gw,
    )
    state: Dict[str, Any] = {}
    try:
        with tracing_context(enabled=False):
            state = await graph.ainvoke(
                None if started else {"steps": [], "refusals": []},
                config,
                context=ctx,
                durability="sync",
            )
    except Exception as e:  # noqa: BLE001 - a failed run answers 200, resumable
        logger.error(
            "strategy %s run %s failed: %s", req.kind, req.run_id, type(e).__name__
        )
        stopped = await graph.aget_state(config)
        return _result(stopped.values, started, error=f"{type(e).__name__}: {e}"[:500])
    finally:
        if own_gateway:
            try:
                await gw.aclose()
            except Exception:  # noqa: BLE001
                pass
    return _result(state, started)

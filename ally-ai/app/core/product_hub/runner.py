"""Start, resume or read back one interview run (thread id = the
`product_hub_interview_runs` id), as the Strategy Agent's runner does.

A run id whose thread stopped part-way continues from its last checkpoint (finished
nodes don't run again; writes replay through call ids). A finished run id answers the
result stored in its checkpoint. Never traced to LangSmith.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, Optional

from langgraph.graph.state import CompiledStateGraph
from langsmith.run_helpers import tracing_context

from app.core.llm_usage.tasks import LLMTask
from app.core.product_hub.interview import InterviewContext, outcome_of
from app.core.product_hub.schemas import InterviewRunRequest
from app.core.strategy_agent.gateway import HttpStrategyGateway, StrategyGateway
from app.core.strategy_agent.guard import (
    RunGuard,
    default_models_factory,
    models_in,
    warm_openrouter_key,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)

#: The labels a run may ask for (`settings.usage_task`, chunk 09); anything else is the
#: Opportunity case's label, so a request can't book its calls under another feature.
USAGE_TASKS = {
    LLMTask.PRODUCT_HUB_INTERVIEW.value,
    LLMTask.PRODUCT_HUB_STRATEGY_FIT.value,
    LLMTask.PRODUCT_HUB_PRD.value,
}


def usage_task_of(req: InterviewRunRequest) -> str:
    task = str((req.settings or {}).get("usage_task") or "")
    return task if task in USAGE_TASKS else LLMTask.PRODUCT_HUB_INTERVIEW.value


def _result(state: Dict[str, Any], resumed: bool, error: Optional[str] = None):
    steps = state.get("steps") or []
    status = "failed" if error else (state.get("status") or "failed")
    return {
        "status": status,
        "steps": steps,
        "estimated_cost_usd": round(
            sum(float(s.get("cost_usd") or 0) for s in steps), 4
        ),
        "outcome": outcome_of(state),
        "error": error or state.get("error"),
        "resumed": resumed,
    }


async def run_interview(
    graph: CompiledStateGraph,
    req: InterviewRunRequest,
    *,
    gateway: Optional[StrategyGateway] = None,
    models_factory: Callable = default_models_factory,
) -> Dict[str, Any]:
    # 12-17: an OpenRouter model's key is fetched before the run (its model builder
    # cannot wait).
    await warm_openrouter_key(models_in(req.model_dump()))
    config = {
        "configurable": {"thread_id": req.run_id},
        "recursion_limit": 30,
        "run_name": f"product_hub_interview_{req.pass_}",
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
    # A run is well inside the 15-minute token: no renewal (the Hub has no renew tool).
    gw = gateway or HttpStrategyGateway(req.gateway_url, req.token, renew_after_s=None)
    ctx = InterviewContext(
        request=req,
        guard=RunGuard(
            req.run_id,
            req.cap_usd,
            req.prices,
            models_factory=models_factory,
            spent_usd=spent_before,
            usage_task=usage_task_of(req),
            feature="product-hub",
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
    except Exception as e:  # noqa: BLE001 - a failed run answers 200
        logger.error(
            "product hub interview %s failed: %s", req.run_id, type(e).__name__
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

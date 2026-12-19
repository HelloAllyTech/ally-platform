"""Run one Hub agent run from Home (chunk 10c): the shared answer graph, called
directly with Home's job. Never traced to LangSmith."""

from __future__ import annotations

from typing import Any, Callable, Dict, Optional

from langgraph.graph.state import CompiledStateGraph
from langsmith.run_helpers import tracing_context

from app.core.llm_usage.tasks import LLMTask
from app.core.product_hub.hub_agent import home_input, home_job
from app.core.product_hub.schemas import HubAgentRunRequest
from app.core.strategy_agent.gateway import HttpStrategyGateway, StrategyGateway
from app.core.strategy_agent.guard import (
    RunGuard,
    default_models_factory,
    models_in,
    warm_openrouter_key,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)


def _result(state: Dict[str, Any], error: Optional[str] = None) -> Dict[str, Any]:
    steps = state.get("steps") or []
    return {
        "status": "failed" if error else (state.get("status") or "failed"),
        "answer": None if error else state.get("answer"),
        "steps": steps,
        "estimated_cost_usd": round(
            sum(float(s.get("cost_usd") or 0) for s in steps), 4
        ),
        "error": error or state.get("error"),
    }


async def run_hub_agent(
    graph: CompiledStateGraph,
    req: HubAgentRunRequest,
    *,
    gateway: Optional[StrategyGateway] = None,
    models_factory: Callable = default_models_factory,
) -> Dict[str, Any]:
    # 12-17: an OpenRouter model's key is fetched before the run (its model builder
    # cannot wait).
    await warm_openrouter_key(models_in(req.model_dump()))
    own_gateway = gateway is None
    gw = gateway or HttpStrategyGateway(req.gateway_url, req.token, renew_after_s=None)
    ctx = home_job(
        req,
        RunGuard(
            req.run_id,
            req.cap_usd,
            req.prices,
            models_factory=models_factory,
            usage_task=LLMTask.PRODUCT_HUB_AGENT.value,
            feature="product-hub",
        ),
        gw,
    )
    try:
        with tracing_context(enabled=False):
            state = await graph.ainvoke(
                home_input(req),
                {
                    "recursion_limit": 12,
                    "run_name": f"product_hub_agent_{req.mode}",
                    "metadata": {"run_id": req.run_id},
                },
                context=ctx,
            )
    except Exception as e:  # noqa: BLE001 - a failed run answers 200
        logger.error("product hub agent %s failed: %s", req.run_id, type(e).__name__)
        return _result({}, error=f"{type(e).__name__}: {e}"[:500])
    finally:
        if own_gateway:
            try:
                await gw.aclose()
            except Exception:  # noqa: BLE001
                pass
    return _result(state)

"""The Strategy Agent's runs on LangGraph (docs/strategy-agent/api.md).

ally-be claims a run, packs its inputs, signs the gateway token and applies the
result; every write goes back through ally-be's agent gateway. Auth: the service
X-API-Key, like every ally-be → ally-ai call. Synchronous: one call per run
(a deep pass renews its token as it goes).
"""

from typing import Dict

from fastapi import APIRouter, HTTPException, status
from langgraph.graph.state import CompiledStateGraph

from app.core.agent_runtime import checkpointer as runtime_checkpointer
from app.core.strategy_agent.background import BUILDERS as BACKGROUND_BUILDERS
from app.core.strategy_agent.background import (
    RECURSION_LIMIT as BACKGROUND_RECURSION_LIMIT,
)
from app.core.strategy_agent.background import BackgroundContext, BackgroundRunRequest
from app.core.strategy_agent.deep_pass import build_deep_pass_graph
from app.core.strategy_agent.fast_pass import build_fast_pass_graph
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import StrategyRunRequest, StrategyRunResponse

router = APIRouter()

_graphs: Dict[str, CompiledStateGraph] = {}
_graph_saver = None


def _graph(kind: str) -> CompiledStateGraph:
    """One graph per kind (deep and discovery share one), compiled once per
    checkpointer (the one opened at startup)."""
    global _graph_saver
    saver = runtime_checkpointer.get_checkpointer()
    if saver is not _graph_saver:
        _graphs.clear()
        _graph_saver = saver
    if kind in BACKGROUND_BUILDERS:
        key = kind
        build = BACKGROUND_BUILDERS[kind]
    else:
        key = "fast" if kind == "fast" else "deep"
        build = build_fast_pass_graph if key == "fast" else build_deep_pass_graph
    if key not in _graphs:
        _graphs[key] = build(saver)
    return _graphs[key]


@router.post("/runs", response_model=StrategyRunResponse)
async def strategy_run(req: StrategyRunRequest) -> StrategyRunResponse:
    if not runtime_checkpointer.checkpointer_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="agent checkpoints are unavailable",
        )
    result = await run_strategy(_graph(req.kind), req)
    return StrategyRunResponse(**result)


@router.post("/background-runs", response_model=StrategyRunResponse)
async def strategy_background_run(req: BackgroundRunRequest) -> StrategyRunResponse:
    """Drift and target runs (port chunk 17): the same contract as `/runs`, with
    their own kinds and inputs (`background.py`)."""
    if not runtime_checkpointer.checkpointer_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="agent checkpoints are unavailable",
        )
    result = await run_strategy(
        _graph(req.kind),
        req,
        context_cls=BackgroundContext,
        recursion_limit=BACKGROUND_RECURSION_LIMIT,
    )
    return StrategyRunResponse(**result)
